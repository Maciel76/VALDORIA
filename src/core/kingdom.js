import {
  buildingEconomy,constructionCost,economyRules,MAX_STOCK,maxBuildingLevel,objectLevel,validatedResources,
  ORDER_BALANCE_BASE
} from './economy-rules.js';
import { catalogue } from './catalog.js';
import { hasTraining, validatedArmy } from './army.js';
import { adjustPopulationForFood,foodCycle,foodStorage,storeFood } from './food-storage.js';
import { buildingUpgrade, canLevel } from './building-levels.js';
import { castleTypes, checkPlacement, collidersOverlap, containsPoint, buildingImprovementObstructed, fixedRotation, footprint,
  foundationSlopeError, gates, getQuickRoadLine, hasFoundation, INITIAL_HOME_LIMIT, ownsPlot, plotDimensions, residentialCount, worldBoxes } from './geometry.js';
import {
  fortificationRole, fortificationLevel, fortificationUpgrade, isFixedFortification,maxFortificationLevel,
  isPerimeterPiece, isVillageGate, isVillageWall, villageWallId
} from './fortifications.js';
import { BAND,BASE,bounds,directions,expansionOptions,LIMIT,MAX_NATURAL_OBSTACLES,naturalObstacle,ownedLandscapeCell } from '../world/terrain-data.js';
import { usesLots,validLots } from '../world/lots.js';
import { onVillagePerimeter, validWaterGateId, villageGatePositions, villagePalisadeCount, villageWallSections, waterGates } from '../world/perimeter.js';

export const harvestInterval = () => economyRules().harvestSeconds*1000;
export const MAX_OBJECTS = 4200;
export const NATURAL_ORDER_POINTS = 5;
export const times = ['morning','noon','sunset','night'];
const clampGold = value => Math.max(0,Math.min(1e9,value));
export const createId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)),value=>value.toString(16).padStart(2,'0')).join('');

export function emptyKingdom(now=Date.now()) {
  return { version:1, seed:5174, name:'Vale de Valdória', gold:economyRules().emptyGold, nextTaxAt:now+harvestInterval(),
    territory: Object.fromEntries(directions.map(direction=>[direction,0])),
    time:'morning', sound:false, quality:'standard', objects:[], removedLandscape:[] };
}

export function starterKingdom(now=Date.now()){
  const state={...emptyKingdom(now),gold:economyRules().starterGold,territory:{lots:[]}};
  state.objects=[{id:'v-0',type:'stockade',x:0,z:-5,rotation:0,wallLevel:1,open:true},
    ...(economyRules().starterWall?makeVillageFortifications(state.territory):[])];
  return state;
}

export function upgradeStarter(state) {
  const original=state.objects.find(object=>object.id==='v-0'&&castleTypes.has(object.type));
  if(original){
    original.type='stockade';
    original.wallLevel??=(original.level ?? 1)>1?2:1;
  }
  if(!state.objects.some(isVillageWall)){
    const legacy=state.objects.filter(isPerimeterPiece);
    if(legacy.length){
      const preserved=state.objects.filter(object=>!isPerimeterPiece(object));
      const perimeter=makeVillageFortifications(state.territory,legacy);
      if(preserved.length+perimeter.length<=MAX_OBJECTS)state.objects=[...preserved,...perimeter];
    }
  }
  return state;
}

function makeVillageFortifications(territory,legacy=[]){
  const level=Math.max(1,...legacy.filter(object=>!gates.has(object.type)).map(fortificationLevel));
  const wall={id:villageWallId,type:'villageWall',x:0,z:0,rotation:0,wallLevel:level};
  const entrances=Object.entries(villageGatePositions(territory)).map(([id,position])=>{
    const gate=legacy.find(object=>isVillageGate(object)&&object.id===id);
    return {id,type:'cityGate',...position,open:gate?.open??true,wallLevel:gate?fortificationLevel(gate):1};
  });
  return [wall,...entrances];
}

const landscapeOrders=new WeakMap();
function landscapeOrder(state){
  // Plots and expansion strips are delivered clear of natural obstacles.
  if(usesLots(state.territory))return 0;
  const {seed,territory,removedLandscape}=state;
  const perimeter=state.objects.some(isVillageWall)?directions.map(side=>territory[side]).join(','):null;
  const cached=landscapeOrders.get(state);
  if(cached&&cached.seed===seed&&cached.removedLandscape===removedLandscape&&cached.perimeter===perimeter)return cached.points;
  const edge=bounds(territory),removed=new Set(removedLandscape),radius=BASE/BAND;
  let standing=0;
  for(let cz=-radius;cz<radius;cz++){
    for(let cx=-radius;cx<radius;cx++){
      for(const {id,x,z,collider} of ownedLandscapeCell(cx,cz,seed,edge)){
        if(!removed.has(id)&&(perimeter===null||!onVillagePerimeter(x,z,territory,collider+2.4)))standing++;
      }
    }
  }
  const points=standing*NATURAL_ORDER_POINTS;
  landscapeOrders.set(state,{seed,removedLandscape,perimeter,points});
  return points;
}

export function economy(state,rules=economyRules()) {
  let homes=0,jobs=0,directGold=0,positiveOrder=0n,negativeOrder=0n;
  const production={};
  const naturalOrder=landscapeOrder(state);
  const slopeOrder=buildingEconomy('terrainSlope',1,rules).publicOrder;
  const waterGateOrder=buildingEconomy('waterGate',1,rules).publicOrder;
  const addOrder=points=>{
    if(points>0)positiveOrder+=BigInt(points);
    if(points<0)negativeOrder-=BigInt(points);
  };
  addOrder(naturalOrder);
  for(const object of state.objects){
    const rule=buildingEconomy(object.type,objectLevel(object),rules);
    homes+=rule.homes;
    jobs+=rule.jobs;
    directGold+=rule.gold;
    addOrder(rule.publicOrder);
    if(object.landscaped)addOrder(slopeOrder);
    if(rule.resource&&rule.quantity)production[rule.resource]=(production[rule.resource]??0)+rule.quantity;
  }
  if(waterGateOrder)addOrder(BigInt(waterGates(state).length)*BigInt(waterGateOrder));
  const publicOrder=positiveOrder-negativeOrder;
  const housingCapacity=homes;
  homes=Math.max(0,housingCapacity-(state.residentVacancies??0));
  const filled=Math.min(homes,jobs);
  const {residentGold,jobGold,publicOrderBonus}=rules;
  const baseIncome=BigInt(homes*residentGold+filled*jobGold+directGold);
  const bonusHundredths=(publicOrder>0n?publicOrder/100n:0n)*BigInt(Math.round(publicOrderBonus*100));
  const bonusGold=baseIncome*bonusHundredths/10000n;
  const orderScale=BigInt(ORDER_BALANCE_BASE)+(positiveOrder<negativeOrder?positiveOrder:negativeOrder);
  const orderMagnitude=publicOrder<0n?-publicOrder:publicOrder;
  const productionMagnitude=(orderMagnitude*1000n+orderScale/2n)/orderScale;
  const productionTenths=publicOrder<0n?-productionMagnitude:productionMagnitude;
  const orderFactor=productionTenths>-1000n?1000n+productionTenths:0n;
  const applyOrder=amount=>(BigInt(amount)*orderFactor+500n)/1000n;
  const adjustedIncome=applyOrder(baseIncome);
  for(const resource of Object.keys(production)){
    production[resource]=Number(applyOrder(production[resource]));
  }
  const displayPoints=points=>points<=Number.MAX_SAFE_INTEGER&&points>=Number.MIN_SAFE_INTEGER?Number(points):points;
  return {homes,housingCapacity,jobs,filled,income:Number(adjustedIncome+bonusGold),orderGold:Number(adjustedIncome-baseIncome),
    publicOrder:displayPoints(publicOrder),positiveOrder:displayPoints(positiveOrder),negativeOrder:displayPoints(negativeOrder),naturalOrder,
    productionPercent:Number(productionTenths)/10,bonusPercent:Number(bonusHundredths)/100,bonusGold:Number(bonusGold),
    ...(Object.keys(production).length?{production}:{})};
}

export function collectTax(state,now=Date.now()) {
  if(now<state.nextTaxAt)return false;
  const interval=harvestInterval();
  state.nextTaxAt+=(Math.floor((now-state.nextTaxAt)/interval)+1)*interval;
  const rules=economyRules();
  const {income,production,homes,housingCapacity}=economy(state,rules);
  state.gold=clampGold(state.gold+income);
  if(production){
    for(const [id,amount] of Object.entries(production)){
      if(id==='food'||!amount)continue;
      state.resources??={};
      state.resources[id]=Math.min(MAX_STOCK,(state.resources[id]??0)+amount);
    }
  }
  const potential=production?.food??0;
  const storage=foodStorage(state);
  const food=foodCycle(state,homes,potential,rules,storage);
  storeFood(state,food.produced-food.demand);
  adjustPopulationForFood(state,housingCapacity,homes,food,potential,rules,storage.capacity);
  return true;
}

function palisadePrice(count,level){
  const unitCost=buildingEconomy('palisade',level).cost;
  return {count,level,unitCost,cost:count*unitCost};
}

export function villageWallPrice(state,level=1){
  return palisadePrice(villagePalisadeCount(state,true),level);
}

export function kingdomFortificationUpgrade(state,object){
  if(!object)return null;
  if(!isVillageWall(object))return fortificationUpgrade(object);
  const level=fortificationLevel(object)+1;
  if(level>maxFortificationLevel(object))return null;
  const price=villageWallPrice(state,level);
  return {...price,object:{...object,wallLevel:level}};
}

export function expansionPrice(state,direction){
  const rules=economyRules();
  const {territory}=state;
  const lots=usesLots(territory);
  const base=lots?rules.lotCost+territory.lots.length*rules.lotIncrease:
    rules.stripCost+territory[direction]*rules.stripIncrease;
  const wall=state.objects.find(isVillageWall);
  if(!wall||!expansionOptions(territory).includes(direction))return {base,wall:null,total:base};
  const expanded=lots?{lots:[...territory.lots,direction]}:{...territory,[direction]:territory[direction]+1};
  const count=Math.max(0,villagePalisadeCount({...state,territory:expanded})-villagePalisadeCount(state));
  const addition=palisadePrice(count,fortificationLevel(wall));
  return {base,wall:addition,total:base+addition.cost};
}

export const expansionCost=(state,direction)=>expansionPrice(state,direction).total;

export function edit(state, action, player) {
  const fail = error => ({error});
  const find = () => state.objects.find(object=>object.id===action.id);
  const apply = ({remove=[],add=[],gold=0,direction,lot,change=0}) => {
    const removed = new Set(remove.map(object=>object.id));
    const replacements = new Map(add.map(object=>[object.id,object]));
    state.objects = state.objects.flatMap(object => removed.has(object.id) ?
      replacements.has(object.id) ? [replacements.get(object.id)] : [] : [object]);
    state.objects.push(...add.filter(object=>!removed.has(object.id)));
    if(remove.some(object=>object.type==='barn')||add.some(object=>object.type==='barn'))storeFood(state);
    state.gold = clampGold(state.gold+gold);
    if (direction||lot) {
      if(lot)state.territory={lots:change>0?[...state.territory.lots,lot]:state.territory.lots.filter(id=>id!==lot)};
      else state.territory[direction] += change;
      if (state.objects.some(isVillageWall)){
        const positions=villageGatePositions(state.territory);
        state.objects=state.objects.map(object=>isVillageGate(object)?{...object,...positions[object.id]}:object);
      }
    }
    return {undo:{remove:add,add:remove,gold:-gold,direction,lot,change:-change},objects:add};
  };
  switch (action.kind) {
    case 'buy-village-wall': {
      if (state.objects.some(isVillageWall)) return fail('A vila já tem uma muralha.');
      const {cost}=villageWallPrice(state);
      if (state.gold<cost) return fail('Moedas insuficientes.');
      const perimeter=makeVillageFortifications(state.territory);
      if (state.objects.some(isPerimeterPiece)) return fail('O perímetro existente precisa ser atualizado.');
      if (state.objects.length+perimeter.length>MAX_OBJECTS) return fail('Limite de construções atingido.');
      const atPerimeter=[...perimeter.filter(isVillageGate),...villageWallSections(state,true)];
      if (player&&atPerimeter.some(object=>containsPoint(object,player.x,player.z,.47))) {
        return fail('Afaste-se do limite do território para construir a muralha.');
      }
      if (collidersOverlap(atPerimeter.flatMap(object=>worldBoxes(object)),state.objects.flatMap(object=>worldBoxes(object)))) {
        return fail('Há uma construção no traçado da muralha. Mova-a para liberar o perímetro.');
      }
      return apply({add:perimeter,gold:-cost});
    }
    case 'place':
    case 'buy-road-line': {
      const road=action.kind==='buy-road-line'?getQuickRoadLine(state,action.type,action.from,action.to):null;
      if(road?.reason)return fail(road.reason);
      const points=road?.points??action.points;
      if(road&&!points.length)return fail('O traçado já tem estrada.');
      if (!points.length || state.objects.length+points.length>MAX_OBJECTS) return fail('Limite de construções atingido.');
      if (points.some(point=>!Object.hasOwn(catalogue,point.type)||!catalogue[point.type].purchasable)) {
        return fail('Peça indisponível na loja.');
      }
      if (points.some(point=>point.type==='villageWall')) return fail('Compre a muralha inteira na loja.');
      if (points.some(point=>point.type==='terrainSlope')) return fail('Escolha a base que vai receber o talude.');
      const items = [], cost = road?.total??points.reduce((sum,p)=>sum+constructionCost(p.type),0);
      if (state.gold<cost) return fail('Moedas insuficientes.');
      for (const point of points) {
        const object = {type:point.type,x:point.x,z:point.z,id:createId(),rotation:fixedRotation(point.rotation)};
        if (fortificationRole(object)) object.wallLevel = 1;
        if (gates.has(object.type)) object.open = true;
        const reason = road?'':checkPlacement(state,object,{player,staged:items});
        if (reason) return fail(reason);
        items.push(object);
      }
      return apply({add:items,gold:-cost});
    }
    case 'landscape-foundation': {
      const object=find(), cost=constructionCost('terrainSlope');
      const reason=foundationSlopeError(object,state.seed,state.territory);
      if(reason)return fail(reason);
      if(state.gold<cost)return fail('Moedas insuficientes.');
      return apply({remove:[object],add:[{...object,landscaped:true}],gold:-cost});
    }
    case 'move': {
      const object = find();
      if (!object) return fail('Construção indisponível.');
      if (isFixedFortification(object)) return fail('A posição acompanha os limites do território.');
      const moved = {...object,x:action.x,z:action.z,rotation:fixedRotation(action.rotation)};
      const reason = checkPlacement(state,moved,{ignore:object.id,player});
      return reason ? fail(reason) : apply({remove:[object],add:[moved]});
    }
    case 'remove': {
      const object = find();
      if (isFixedFortification(object)) return fail('Esta estrutura faz parte do perímetro da vila.');
      if(object?.type==='barracks'&&hasTraining(state,object.id))return fail('Aguarde o treinamento terminar para remover o quartel.');
      return object ? apply({remove:[object]}) : fail('Construção indisponível.');
    }
    case 'clear-landscape': {
      if(usesLots(state.territory))return fail('Os lotes adquiridos já estão limpos.');
      const {ids}=action;
      if (!Array.isArray(ids) || !ids.length) return fail('Essa área já está limpa.');
      if (ids.length>MAX_NATURAL_OBSTACLES || new Set(ids).size!==ids.length) return fail('Seleção de terreno inválida.');
      const removed=state.removedLandscape??[];
      const previous=new Set(removed);
      const enclosed=state.objects.some(isVillageWall);
      const obstacles=ids.map(id=>naturalObstacle(id,state.seed));
      if (obstacles.some(point=>!point || previous.has(point.id) ||
          (enclosed&&onVillagePerimeter(point.x,point.z,state.territory,point.collider+2.4)))) {
        return fail('A seleção inclui obstáculos indisponíveis.');
      }
      state.removedLandscape=[...removed,...ids];
      return {undo:{restoreLandscape:obstacles},objects:[]};
    }
    case 'gate': {
      if(validWaterGateId(action.id)){
        const gate=waterGates(state).find(candidate=>candidate.id===action.id);
        if(!gate)return fail('Comporta indisponível.');
        const before=state.closedWaterGates??[];
        if(gate.open&&before.length>=1024)return fail('Limite de comportas fechadas atingido.');
        state.closedWaterGates=gate.open?[...before,gate.id]:before.filter(id=>id!==gate.id);
        return {undo:{restoreWaterGates:before},objects:[]};
      }
      const object = find();
      if (!object || !gates.has(object.type)) return fail('Selecione um portão.');
      return apply({remove:[object],add:[{...object,open:!object.open}]});
    }
    case 'upgrade-building': {
      const object=find();
      const upgrade=buildingUpgrade(object);
      if(!upgrade)return fail('Esta construção já atingiu o nível máximo ou não tem melhorias.');
      if(state.gold<upgrade.cost)return fail('Moedas insuficientes.');
      const castleSpread=object.type==='stockade'&&upgrade.level>=3;
      const layoutChange={farm:'da fazenda',market:'do mercado',chapel:'da capela',church:'da igreja',
        bakery:'da padaria',stable:'do estábulo',council:'do conselho',barn:'do celeiro'}[object.type];
      if(layoutChange){
        const before=plotDimensions(object),after=plotDimensions(upgrade.object);
        if(before.w!==after.w||before.d!==after.d){
          const reason=checkPlacement(state,upgrade.object,{ignore:object.id});
          if(reason)return fail(`A ampliação precisa de ${after.w} × ${after.d} m. ${reason}`);
        }
      }
      if(player&&(castleSpread||layoutChange)){
        const reach=[player.x,player.z,.47,player.y,state.seed,state.territory];
        if(containsPoint(upgrade.object,...reach)&&!containsPoint(object,...reach)){
          return fail(`Afaste-se para liberar espaço para a melhoria ${layoutChange??'do castelo'}.`);
        }
      }
      if(layoutChange&&buildingImprovementObstructed(state,object,upgrade.object)){
        return fail(`Mova os objetos que ocupam o espaço da nova estrutura ${layoutChange}.`);
      }
      return apply({remove:[object],add:[upgrade.object],gold:-upgrade.cost});
    }
    case 'upgrade-walls':
    case 'upgrade-gate': {
      const object = find();
      const upgrade = kingdomFortificationUpgrade(state,object);
      const gateUpgrade=action.kind==='upgrade-gate';
      if (!upgrade||gateUpgrade!==isVillageGate(object)) {
        return fail(gateUpgrade?'Melhoria de portão indisponível.':'Melhoria de muralha indisponível.');
      }
      if (state.gold<upgrade.cost) return fail('Moedas insuficientes.');
      return apply({remove:[object],add:[upgrade.object],gold:-upgrade.cost});
    }
    case 'expand': {
      if(usesLots(state.territory)){
        const lot=action.direction;
        if(!expansionOptions(state.territory).includes(lot))return fail('Selecione um lote vizinho disponível.');
        const cost=expansionCost(state,lot);
        return state.gold<cost?fail('Moedas insuficientes.'):apply({lot,gold:-cost,change:1});
      }
      if (!directions.includes(action.direction)) return fail('Direção indisponível.');
      if (state.territory[action.direction] >= LIMIT) return fail('Limite de expansão atingido.');
      const cost = expansionCost(state,action.direction);
      return state.gold < cost ? fail('Moedas insuficientes.') : apply({gold:-cost,direction:action.direction,change:1});
    }
    case 'undo': {
      if(action.change.remove?.some(object=>hasTraining(state,object.id)&&
        !action.change.add?.some(replacement=>replacement.id===object.id))){
        return fail('Aguarde o treinamento terminar para remover o quartel.');
      }
      if(action.change.restoreWaterGates){
        state.closedWaterGates=action.change.restoreWaterGates;
        return {objects:[]};
      }
      if(action.change.lot&&player&&ownsPlot(state.territory,{x:player.x,z:player.z,w:0,d:0})){
        const previous={lots:state.territory.lots.filter(id=>id!==action.change.lot)};
        if(!ownsPlot(previous,{x:player.x,z:player.z,w:.5,d:.5}))return fail('Volte para o território anterior antes de desfazer.');
      }
      const obstacles=action.change.restoreLandscape;
      if (!obstacles) return apply(action.change);
      if (player && obstacles.some(point=>Math.hypot(point.x-player.x,point.z-player.z)<point.collider+.43)) {
        return fail('Afaste-se para restaurar os obstáculos.');
      }
      const restoring=new Set(obstacles.map(point=>point.id));
      state.removedLandscape=state.removedLandscape.filter(id=>!restoring.has(id));
      return {objects:[]};
    }
    default: return fail('Ação desconhecida.');
  }
}

export function validatedKingdom(value) {
  const lots=usesLots(value?.territory);
  const validTerritory=lots?validLots(value.territory.lots):value?.territory?.lots===undefined&&
    directions.every(key=>Number.isInteger(value?.territory?.[key])&&value.territory[key]>=0&&value.territory[key]<=LIMIT);
  const validName = value && typeof value.name === 'string' && value.name.trim().length>0 && value.name.length<=38;
  if (!validName || value.version!==1 || !Number.isInteger(value.seed) || value.seed<0 || value.seed>2147483647 ||
      !Number.isInteger(value.gold) || value.gold<0 || value.gold>1e9 || !Number.isSafeInteger(value.nextTaxAt) ||
      !times.includes(value.time) || !['standard','low','high'].includes(value.quality) || typeof value.sound!=='boolean' ||
      !validTerritory ||
      !Array.isArray(value.objects) || value.objects.length>MAX_OBJECTS) return null;
  const ids = new Set();
  const objects = [];
  const edge=bounds(value.territory);
  for (const candidate of value.objects) {
    const {id,type,x,z,rotation,open,wallLevel,level,landscaped} = candidate || {};
    if (typeof id!=='string' || !/^[a-z0-9-]{1,48}$/.test(id) || ids.has(id) || validWaterGateId(id) || !Object.hasOwn(catalogue,type) || type==='waterGate' || type==='terrainSlope' ||
        (landscaped!==undefined&&(landscaped!==true||!hasFoundation(candidate))) ||
        ((id===villageWallId)!==(type==='villageWall')) ||
        !Number.isFinite(x) || !Number.isFinite(z) || x<edge.minX || x>edge.maxX || z<edge.minZ || z>edge.maxZ ||
        !Number.isInteger(rotation) || rotation<0 || rotation>3 ||
        (gates.has(type) && typeof open!=='boolean') ||
        (wallLevel!==undefined && (!Number.isInteger(wallLevel)||wallLevel<1||
          wallLevel>maxFortificationLevel({id,type})||!fortificationRole({id,type}))) ||
        (level!==undefined && ((!canLevel(type)&&!catalogue[type].purchasable)||!Number.isInteger(level)||
          level<1||level>maxBuildingLevel(type)||(type==='stockade'?level>1&&wallLevel!==2:Boolean(fortificationRole({id,type})))))) return null;
    ids.add(id);
    const object={id,type,x,z,rotation,...(gates.has(type)?{open}:{}),
      ...(wallLevel===undefined?{}:{wallLevel}),...(level===undefined?{}:{level}),...(landscaped?{landscaped}:{})};
    const expandedSanctuary=(type==='chapel'||type==='church')&&level>=6;
    if((expandedSanctuary||lots&&!isFixedFortification(object))&&!ownsPlot(value.territory,footprint(object))){
      // Earlier economy settings could unlock these buildings on their original plots.
      if(!['bakery','stable','council','barn'].includes(type)||level<6||!ownsPlot(value.territory,footprint({...object,level:1})))return null;
    }
    objects.push(object);
  }
  if(lots&&!value.territory.lots.length&&residentialCount(objects)>INITIAL_HOME_LIMIT)return null;
  if (ids.has(villageWallId)){
    const positions=villageGatePositions(value.territory);
    const byId=new Map(objects.map(object=>[object.id,object]));
    for(const [id,position] of Object.entries(positions)){
      const gate=byId.get(id);
      if(!isVillageGate(gate)||gate.x!==position.x||gate.z!==position.z||gate.rotation!==position.rotation)return null;
    }
    if(objects.some(object=>isPerimeterPiece(object)&&(!isVillageGate(object)||!Object.hasOwn(positions,object.id))))return null;
  }
  const legacyLandscape=value.removedLandscape===undefined;
  const removedLandscape=legacyLandscape?(value.removedTrees===undefined?[]:value.removedTrees):value.removedLandscape;
  if (!Array.isArray(removedLandscape) || removedLandscape.length>MAX_NATURAL_OBSTACLES ||
      new Set(removedLandscape).size!==removedLandscape.length || removedLandscape.some(id=>{
        const point=naturalObstacle(id,value.seed);
        return !point || (legacyLandscape&&point.type==='rock');
      })) return null;
  const closed=value.closedWaterGates;
  if(closed!==undefined&&(!Array.isArray(closed)||closed.length>1024||
    new Set(closed).size!==closed.length||!closed.every(validWaterGateId)))return null;
  const army=value.army===undefined?undefined:validatedArmy(value.army,objects);
  if(army===null)return null;
  const resources=value.resources===undefined?undefined:validatedResources(value.resources);
  const pending=value.foodPending===undefined?0:value.foodPending;
  if(resources===null||!Number.isSafeInteger(pending)||pending<0)return null;
  const vacancies=value.residentVacancies===undefined?0:value.residentVacancies;
  if(!Number.isSafeInteger(vacancies)||vacancies<0||vacancies>MAX_OBJECTS*10000||
    (value.foodShortage!==undefined&&typeof value.foodShortage!=='boolean'))return null;
  const kingdom={
    version:1, seed:value.seed, name:value.name.trim(), gold:value.gold, nextTaxAt:value.nextTaxAt,
    time:value.time, sound:value.sound, quality:value.quality,
    territory:lots?{lots:[...value.territory.lots]}:Object.fromEntries(directions.map(direction=>[direction,value.territory[direction]])),
    objects, removedLandscape:[...removedLandscape],
    ...(army?{army}:{}),
    ...(closed?.length?{closedWaterGates:[...closed]}:{}),
    ...(resources===undefined?{}:{resources}),
    ...(pending?{foodPending:pending}:{}),
    ...(vacancies?{residentVacancies:vacancies}:{}),
    ...(value.foodShortage?{foodShortage:true}:{}),
    ...(value.starterPerimeter===true?{starterPerimeter:true}:{})
  };
  storeFood(kingdom);
  return kingdom;
}


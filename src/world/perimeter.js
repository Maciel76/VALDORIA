import { bounds,directions,terrainHeight } from './terrain-data.js';
import { lakeIntake,waterDistance } from './hydrology.js';
import { LOT_SIZE,lotCenter,lotEdges,ownsLot,usesLots } from './lots.js';
import { fortificationLevel, isVillageWall } from '../core/fortifications.js';
import { catalogue } from '../core/catalog.js';

const inset=4;
const cache=new WeakMap();
const lakeside=new WeakMap();
const towerSpacing=5*LOT_SIZE;
const towerWidth=catalogue.squareTower.w;
const towerRotation={north:2,east:1,south:0,west:3};
export const lakeGateId='comporta-lago';
const coord=value=>String(Math.round(value*4)).replace('-','n');
export const validWaterGateId=id=>typeof id==='string'&&
  (id===lakeGateId||/^comporta-[hv]-n?[0-9]{1,4}-n?[0-9]{1,4}$/.test(id));

function waterRuns(start,end,at,rotation,seed){
  const distance=along=>rotation ? waterDistance(at,along,seed) : waterDistance(along,at,seed);
  const runs=[];
  let a=start,from=distance(a),wet=from<0?start:null;
  while(a<end){
    const b=Math.min(end,a+.75),to=distance(b);
    if((from<0)!==(to<0)){
      const cross=a+(b-a)*from/(from-to);
      if(to<0)wet=cross;
      else{runs.push([wet,cross]);wet=null;}
    }
    a=b;from=to;
  }
  if(wet!==null)runs.push([wet,end]);
  return runs;
}

function waterGate(id,from,to,at,rotation){
  const center=(from+to)/2;
  return {id,type:'waterGate',span:to-from,x:rotation?at:center,z:rotation?center:at,rotation};
}

function lakeGate(state){
  let gate=lakeside.get(state);
  if(gate)return gate;
  const {x,z}=lakeIntake;
  const [[start,end]]=waterRuns(z-18,z+20,x,1,state.seed);
  gate=waterGate(lakeGateId,start-2,end+2,x,1);
  lakeside.set(state,gate);
  return gate;
}

export { isPerimeterPiece } from '../core/fortifications.js';

export function villagePerimeterBounds(territory) {
  const {minX,maxX,minZ,maxZ}=bounds(territory);
  const margin=usesLots(territory)?0:inset;
  return {west:minX+margin,east:maxX-margin,north:minZ+margin,south:maxZ-margin};
}

export function onVillagePerimeter(x,z,territory,margin){
  const {west,east,north,south}=villagePerimeterBounds(territory);
  return (x>=west-margin&&x<=east+margin&&(Math.abs(z-north)<margin||Math.abs(z-south)<margin)) ||
    (z>=north-margin&&z<=south+margin&&(Math.abs(x-west)<margin||Math.abs(x-east)<margin));
}

export function villageGatePositions(territory) {
  if(usesLots(territory)){
    let row=1;
    while(ownsLot(territory,`0,${row+1}`))row++;
    return {'per-4':{x:lotCenter(0),z:(row+1)*LOT_SIZE,rotation:0}};
  }
  const {west,east,south}=villagePerimeterBounds(territory);
  return {
    'per-4':{x:1,z:south,rotation:0},
    'per-5':{x:east,z:6,rotation:1},
    'per-6':{x:west,z:26,rotation:3}
  };
}

export function villageWallSections(state,planned=false) {
  const wall=state.objects.find(isVillageWall);
  if(!wall&&!planned)return [];
  const territory=state.territory,lots=usesLots(territory);
  const key=lots?territory.lots:directions.map(direction=>territory[direction]).join(',');
  const level=wall?fortificationLevel(wall):1;
  const previous=cache.get(state);
  if(previous?.key===key&&previous.level===level&&previous.seed===state.seed)return previous.sections;

  const {west,east,north,south}=villagePerimeterBounds(state.territory);
  const gates=villageGatePositions(state.territory);
  const sections=[];
  const bankTowers=[];
  const nearBankTower=(x,z)=>bankTowers.some(tower=>Math.abs(x-tower.x)<towerWidth&&Math.abs(z-tower.z)<towerWidth);
  const add=(id,type,x,z,rotation,span)=>sections.push({
    id:'per-wall-'+id,type,x,z,rotation,span,wallLevel:level
  });
  const side=(id,start,end,at,rotation,gate,facing=rotation)=>{
    const landGate=gate===undefined?[]:[[gate-4,gate+4]];
    const wet=waterRuns(start,end,at,rotation,state.seed).map(([from,to])=>
      [Math.max(start,from-1.85),Math.min(end,to+1.85)]);
    const gaps=[...landGate,...wet].sort((a,b)=>a[0]-b[0]);
    const runs=[];
    let cursor=start;
    for(const [from,to] of gaps){
      if(from>cursor)runs.push([cursor,from]);
      cursor=Math.max(cursor,to);
    }
    if(cursor<end)runs.push([cursor,end]);
    for(const [from,to] of wet){
      const banks=runs.filter(([a,b])=>b===from||a===to).map(([a,b])=>{
        const half=(b-a)/Math.ceil((b-a)/4)/2;
        const along=b===from?b-half:a+half;
        return terrainHeight(rotation?at:along,rotation?along:at,state.seed,territory)+.04;
      });
      const wallBase=banks.length?Math.max(...banks):undefined;
      // A broad crossing uses several narrower openings with stone piers between them.
      const count=Math.ceil((to-from)/22);
      for(let i=0;i<count;i++){
        const a=from+(to-from)*i/count,b=from+(to-from)*(i+1)/count;
        if(b-a<3.8||landGate.some(([left,right])=>a<right&&b>left))continue;
        sections.push({...waterGate('comporta-'+(rotation?'v':'h')+'-'+coord(at)+'-'+coord((a+b)/2),a,b,at,rotation),wallLevel:level,wallBase});
      }
    }
    const addBankTower=along=>{
      const x=rotation?at:along,z=rotation?along:at;
      if(nearBankTower(x,z)||waterDistance(x,z,state.seed)<0||
        (gate!==undefined&&Math.abs(along-gate)<(catalogue.cityGate.w+towerWidth)/2))return;
      bankTowers.push({x,z});
      add(`river-tower-${coord(x)}-${coord(z)}`,'squareTower',x,z,facing,towerWidth);
    };
    runs.forEach(([from,to],run)=>{
      const leftBank=wet.some(([,waterEnd])=>waterEnd===from);
      const rightBank=wet.some(([waterStart])=>waterStart===to);
      const length=to-from,half=towerWidth/2;
      // A narrow strip of land between two openings can serve both with one tower.
      if(leftBank&&rightBank&&length<towerWidth*2){
        if(length>=towerWidth)addBankTower((from+to)/2);
      }else if(length>=half){
        if(leftBank)addBankTower(from+half);
        if(rightBank)addBankTower(to-half);
      }
      const count=Math.ceil((to-from)/4);
      const span=(to-from)/count;
      for(let i=0;i<count;i++){
        const along=from+(i+.5)*span;
        add(id+'-'+run+'-'+i,'wall',rotation===0?along:at,rotation===0?at:along,rotation,span);
      }
    });
  };

  if(lots){
    const gate=gates['per-4'];
    const gateReplacesTower=(x,z)=>
      Math.abs(x-gate.x)<(catalogue.cityGate.w+towerWidth)/2+.5 &&
      Math.abs(z-gate.z)<(catalogue.cityGate.d+towerWidth)/2+.5;
    const borders=new Map();
    const towerSlots=new Map();
    const registerTower=(edge,at,vertical,along,start,end)=>{
      const x=vertical?at:along,z=vertical?along:at,id=`${coord(x)}-${coord(z)}`;
      if(!towerSlots.has(id))towerSlots.set(id,{x,z,edges:[]});
      towerSlots.get(id).edges.push({edge,vertical,along,start,end});
    };
    for(const {side:edge,x,z} of lotEdges(territory)){
      const vertical=edge==='east'||edge==='west';
      const at=(vertical?x+Number(edge==='east'):z+Number(edge==='south'))*LOT_SIZE;
      const id=`${edge}-${at}`;
      if(!borders.has(id))borders.set(id,{edge,at,vertical,cells:[]});
      borders.get(id).cells.push(vertical?z:x);
    }
    for(const [id,{edge,at,vertical,cells}] of borders){
      cells.sort((a,b)=>a-b);
      for(let i=0;i<cells.length;){
        const first=cells[i++];
        let last=first;
        while(cells[i]===last+1)last=cells[i++];
        const start=first*LOT_SIZE,end=(last+1)*LOT_SIZE;
        const entrance=edge==='south'&&at===gate.z&&gate.x>start&&gate.x<end?gate.x:undefined;
        side(`${id}-${first}`,start,end,at,vertical?1:0,entrance,towerRotation[edge]);
        registerTower(edge,at,vertical,start,start,end);
        registerTower(edge,at,vertical,end,start,end);
        // The gate's towers provide the spacing anchor on both sides of the entrance.
        const anchor=entrance??start;
        for(let along=anchor-towerSpacing;along>start;along-=towerSpacing)registerTower(edge,at,vertical,along,start,end);
        for(let along=anchor+towerSpacing;along<end;along+=towerSpacing)registerTower(edge,at,vertical,along,start,end);
      }
    }
    const occupied=new Set();
    for(const [id,{x,z,edges}] of towerSlots){
      if(gateReplacesTower(x,z)||nearBankTower(x,z))continue;
      let placed=false;
      // Shift water-side towers along an adjoining wall to keep the channel clear.
      for(const offset of [0,-3,3,-6,6,-9,9,-12,12]){
        for(const {edge,vertical,along,start,end} of edges){
          if(along+offset<start||along+offset>end)continue;
          const px=x+(vertical?0:offset),pz=z+(vertical?offset:0);
          const site=`${coord(px)}-${coord(pz)}`;
          if(occupied.has(site)||waterDistance(px,pz,state.seed)<3.2||gateReplacesTower(px,pz)||nearBankTower(px,pz))continue;
          add('lot-tower-'+id,'squareTower',px,pz,towerRotation[edge],towerWidth);
          occupied.add(site);
          placed=true;
          break;
        }
        if(placed)break;
      }
    }
    cache.set(state,{key,level,seed:state.seed,sections});
    return sections;
  }

  side('north',west+3,east-3,north,0,undefined,towerRotation.north);
  side('south',west+3,east-3,south,0,gates['per-4'].x,towerRotation.south);
  side('east',north+3,south-3,east,1,gates['per-5'].z,towerRotation.east);
  side('west',north+3,south-3,west,1,gates['per-6'].z,towerRotation.west);
  for(const [id,x,z,rotation] of [['nw',west,north,2],['ne',east,north,1],['sw',west,south,3],['se',east,south,0]]){
    if(!nearBankTower(x,z))add(id,'squareTower',x,z,rotation,towerWidth);
  }
  cache.set(state,{key,level,seed:state.seed,sections});
  return sections;
}

export function villagePalisadeCount(state,planned=false){
  return villageWallSections(state,planned).filter(piece=>piece.type==='wall').length;
}

export function waterGates(state) {
  const closed=new Set(state.closedWaterGates);
  const crossings=villageWallSections(state).filter(object=>object.type==='waterGate');
  const intake=lakeGate(state);
  const overlap=crossings.findIndex(gate=>Math.hypot(gate.x-intake.x,gate.z-intake.z)<4);
  const wall=state.objects.find(isVillageWall);
  if(overlap<0)crossings.push({...intake,wallLevel:wall?fortificationLevel(wall):undefined});
  else crossings[overlap]={...crossings[overlap],id:lakeGateId};
  return crossings.map(gate=>({...gate,open:!closed.has(gate.id)}));
}

export function worldObjects(state) {
  return [...state.objects.filter(object=>!isVillageWall(object)),
    ...villageWallSections(state).filter(object=>object.type!=='waterGate'),...waterGates(state)];
}

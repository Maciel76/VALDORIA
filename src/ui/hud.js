import { catalogue,quickRoadTypes } from '../core/catalog.js';
import { economy, expansionPrice, harvestInterval, kingdomFortificationUpgrade, NATURAL_ORDER_POINTS, times, villageWallPrice } from '../core/kingdom.js';
import { buildingLevel, buildingStyle, buildingUpgrade, canLevel, isHousing } from '../core/building-levels.js';
import { gates, plotDimensions } from '../core/geometry.js';
import { buildingEconomy,buildingLevels,constructionCost,economyRules,isDecoration,objectLevel,resources } from '../core/economy-rules.js';
import { barnCapacity, foodCycle, foodStorage } from '../core/food-storage.js';
import {
  fortificationRole,fortificationLevel,
  isFixedFortification,isVillageGate,isVillageWall,villageGateNames
} from '../core/fortifications.js';
import { BAND, bounds, directions, expansionOptions, LIMIT } from '../world/terrain-data.js';
import { LOT_SIZE,usesLots } from '../world/lots.js';
import { villageGatePositions } from '../world/perimeter.js';
import { icon } from './icons.js';
import { drawMinimap } from './atlas-art.js';
import { fillThumbnails } from './previews.js';
import { escapeHTML } from './html.js';
import { missionBook } from './mission-book.js';
import { armyPower, countTroops, troopTypes, troopRanges } from '../core/army.js';
import { armyPanel, duration, troopImage } from './army-panel.js';
import { shopGroups,shopPosition,shopPreview } from './catalogue-layout.js';

const fmt = new Intl.NumberFormat('pt-BR');
const signedPoints = new Intl.NumberFormat('pt-BR',{signDisplay:'exceptZero'});
const compact = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const numberScales=[[1e9,'bi'],[1e6,'mi'],[1e3,'k']];
function compactNumber(value) {
  // Promote values that would round to 1,000 in the previous scale.
  const scale=numberScales.find(([unit])=>Math.abs(value)>=unit*.999995);
  return scale?compact.format(value/scale[0])+scale[1]:compact.format(value);
}
const residentLabel = count => `${fmt.format(count)} ${count===1?'morador':'moradores'}`;
const resourceIcons={wood:'wood',stone:'stone',food:'food',grain:'wheat',iron:'iron',coal:'coal',cloth:'cloth',tools:'tools',ale:'ale'};
const mainResources=['wood','stone','food'];
const resourceSources={wood:'Serraria',stone:'Pedreira',food:'Fazenda com pomar e Padaria'};

const percent = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const signedPercent = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1,signDisplay:'exceptZero'});
const orderTotals = ({positiveOrder,negativeOrder}) =>
  `${fmt.format(positiveOrder)} pontos positivos e ${fmt.format(negativeOrder)} negativos`;
const orderImpact = (modifier,number=signedPercent.format(modifier)) =>
  `${number}% ${modifier<=-100?'· ciclo sem produção ou ouro':'na produção e no ouro'}`;
function economyEffects(type,rule){
  const effects=[];
  if(rule.homes)effects.push(['users-round',`${fmt.format(rule.homes)} moradores`]);
  if(rule.jobs)effects.push(['hammer',`${fmt.format(rule.jobs)} empregos`]);
  if(rule.gold)effects.push(['coins',`+${fmt.format(rule.gold)} ouro por ciclo`]);
  if(rule.resource&&rule.quantity)effects.push([resourceIcons[rule.resource]??'store',`+${fmt.format(rule.quantity)} ${resources[rule.resource]} por ciclo`]);
  if(rule.publicOrder||isDecoration(type))effects.push(['shield',`${signedPoints.format(rule.publicOrder)} ordem pública`]);
  return effects.map(([symbol,label])=>`<span>${icon(symbol)}${label}</span>`).join('');
}
const clamp = (value,min,max)=>Math.max(min,Math.min(max,value));
const timeOptions = [['morning','Manhã','cloud-sun'],['noon','Meio-dia','sun'],['sunset','Entardecer','sunset'],['night','Noite','moon']];
const names={north:'Norte',east:'Leste',south:'Sul',west:'Oeste'};
const button = (action, name, symbol, options='')=>`<button type="button" data-action="${action}" ${options}>${icon(symbol)}<span>${name}</span></button>`;
const tool = (action,name,symbol,options='')=>button(action,name,symbol,`class="tool" aria-label="${name}" title="${name}" ${options}`);
const stat = (symbol,id,label)=>`<div class="stat">${icon(symbol)}<div><strong id="${id}">—</strong><small>${label}</small></div></div>`;
const palisadePricing = ({count,unitCost,level}) =>
  `${fmt.format(count)} ${count===1?'trecho':'trechos'} de nível ${level} × ${fmt.format(unitCost)} ouro`;

function foodDetails({capacity,stored,waiting},meals,potential,hadShortage){
  const limited=meals.produced<potential;
  return `<div class="production-capacity" data-full="${capacity>0&&stored>=capacity}">
    <div class="production-capacity-label"><span>${icon('store')} Capacidade dos celeiros</span>
      <span>${capacity?`<b>${fmt.format(stored)}</b> / ${fmt.format(capacity)}`:'Sem celeiro construído'}</span></div>
    ${capacity?`<meter aria-label="Capacidade utilizada nos celeiros" min="0" max="${capacity}" value="${stored}"></meter>`:''}
    ${waiting?`<small><b>${fmt.format(waiting)}</b> aguardando espaço</small>`:''}
    ${limited?`<small>${meals.produced?'Produção limitada pelo espaço disponível.':capacity?'Produção de alimentos pausada por falta de espaço.':'Construa um celeiro para produzir alimentos.'}</small>`:''}
    <div class="production-rations">
      <strong>${fmt.format(meals.demand)} de consumo por ciclo</strong>
      <span>${fmt.format(meals.residents)} para moradores · ${fmt.format(meals.soldiers)} para soldados</span>
      ${meals.shortage?`<small>Faltam ${fmt.format(meals.shortage)} no próximo ciclo. ${hadShortage?
        'Moradores podem partir e soldados podem desertar.':'O primeiro ciclo de escassez serve de aviso.'}</small>`:''}
    </div>
  </div>`;
}

export class HUD {
  constructor(root) {
    this.root=root;
    this.category='housing';
    this.subcategory='all';
    this.item=null;
    this.itemLevel=1;
    this.hasVillageWall=false;
    this.saveStatus='Abrindo reino…';
    root.innerHTML=`
      <main id="game" aria-label="Reino de Valdória">
        <div id="world" class="world"></div>
        <div class="world-vignette"></div>
        <header class="realm-header" aria-label="Cabeçalho do reino">
          <section class="military-stats dark" aria-label="Exército">
            ${stat('helmet','soldier-count','Soldados')}${stat('swords','army-power','Força total')}
          </section>
          <div class="realm-economy">
            <section class="stats dark" aria-label="Economia do reino">
              <div class="realm-stats">
                ${stat('coins','gold','Ouro')}${stat('users-round','people','Moradores')}${stat('hammer','jobs','Empregos')}
              </div>
              <div class="resource-stats" role="group" aria-label="Recursos">
                ${mainResources.map(id=>`<button type="button" class="stat resource-stat" data-action="resource" data-value="${id}"
                  aria-haspopup="dialog" aria-controls="panel" title="Ver detalhes de ${resources[id]}">${icon(resourceIcons[id])}
                  <span><small>${resources[id]}</small><strong id="stock-${id}">—</strong><small class="resource-rate" id="rate-${id}">—</small></span>
                </button>`).join('')}
              </div>
            </section>
            <div class="order dark" id="order">
              <div class="order-caption"><span>${icon('shield')} Ordem pública <b id="public-order">—</b></span>
                <strong id="order-effect">—</strong></div>
              <div class="order-track" id="order-track" role="meter" aria-label="Efeito da ordem pública na produção e no ouro"
                aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">
                <i class="order-fill"></i><i class="order-needle"></i>
              </div>
            </div>
          </div>
          <section class="administration dark" aria-label="Administração">
            <div class="stat tax">${icon('tribute')}<div><strong id="income">—</strong><small id="tax-time">Arrecadação</small><div class="tax-track"><i id="tax-progress"></i></div></div></div>
            <div class="game-tools" aria-label="Ajustes do jogo">
              ${tool('time','Alterar horário','cloud-sun')}
              ${tool('account','Conta do jogador','account')}
              <button type="button" class="tool save-state" data-action="settings" aria-label="Configurações" title="Configurações">${icon('settings-2')}<i class="status-dot" aria-hidden="true"></i></button>
            </div>
          </section>
        </header>
        <dialog class="paper catalogue" id="catalogue" aria-labelledby="catalogue-title">
          <header class="catalogue-heading">
            <div class="catalogue-crest" aria-hidden="true">${icon('castle')}</div>
            <h2 id="catalogue-title">Catálogo do Reino</h2>${tool('catalogue','Fechar catálogo','x')}
          </header>
          <div class="catalogue-body">
            <nav class="category-tabs" aria-label="Categorias do catálogo">
              ${shopGroups.map(group=>`<button type="button" data-category="${group.id}" aria-pressed="false" aria-controls="catalogue-section">${icon(group.icon)}<span>${group.name}</span></button>`).join('')}
            </nav>
            <section class="catalogue-section" id="catalogue-section" aria-labelledby="category-name">
              <header class="category-header">
                <div class="category-heading"><h3 id="category-name"></h3><span id="category-total"></span></div>
                <nav class="subcategory-tabs" aria-label="Subcategorias" id="shop-subcategories"></nav>
              </header>
              <div id="shop-items" class="shop-items"></div>
              <div id="item-detail" class="item-detail"></div>
            </section>
          </div>
        </dialog>
        <div id="selection" class="selection" role="group" hidden></div>
        <div class="map-inset" aria-label="Navegação do território">
          <div class="compass-rose" aria-hidden="true"><span>N</span>${icon('compass-rose')}</div>
          <div class="map-mini"><canvas id="minimap" width="192" height="138" aria-label="Minimapa do território"></canvas>
            <button type="button" data-action="map" title="Abrir mapa-múndi">${icon('map')}<span>Mapa-múndi</span>${icon('chevron-right')}</button>
          </div>
        </div>
        <div class="camera-tools" aria-label="Zoom da câmera">
          ${tool('zoom-in','Aproximar','plus')}${tool('zoom-out','Afastar','minus')}${tool('overview','Visão geral','crosshair')}${tool('focus-castle','Enquadrar castelo','castle')}${tool('focus-lake','Enquadrar lago','waves')}
          ${button('fortifications','Fortificações da vila','brick-wall','class="tool" aria-label="Fortificações da vila" title="Fortificações da vila" hidden')}
        </div>
        <div class="crosshair" id="crosshair" hidden></div>
        <div id="touch-walk" class="touch-walk" aria-label="Controle de caminhada" hidden>
          ${button('walk-up','Frente','arrow-up','aria-label="Frente"')}${button('walk-left','Esquerda','arrow-left','aria-label="Esquerda"')}
          ${button('walk-down','Trás','arrow-down','aria-label="Trás"')}${button('walk-right','Direita','arrow-right','aria-label="Direita"')}
        </div>
        <section class="placement dark" id="placement" hidden aria-label="Posicionamento"></section>
        <footer class="dock" aria-label="Ferramentas do reino">
          ${button('catalogue','Catálogo','catalogue','class="dock-button" aria-haspopup="dialog" aria-controls="catalogue" aria-expanded="false"')}
          ${button('map','Mapa-múndi','map','class="dock-button world-button"')}
          ${button('walk','Explorar','person-standing','class="dock-button" aria-pressed="false"')}
          ${button('territory','Território','expand','class="dock-button"')}
          ${button('missions','Missões','book-open','class="dock-button mission-button" aria-label="Livro de missões" aria-haspopup="dialog"')}
          <i class="dock-divider"></i>
          ${button('undo','Desfazer','rotate-ccw','class="dock-button undo-button" disabled')}
        </footer>
        <button type="button" data-action="help" class="help-button" aria-label="Controles do jogo" title="Controles do jogo">${icon('circle-help')}<span>Controles</span></button>
        <div id="visit" class="visit dark" hidden></div>
        <div id="toast" class="toast dark" role="status" aria-live="polite" hidden></div>
        <dialog id="panel" class="paper modal" aria-labelledby="panel-title"></dialog>
      </main>`;
    this.shop=root.querySelector('#shop-items');
    this.subcategories=root.querySelector('#shop-subcategories');
    this.catalogue=root.querySelector('#catalogue');
    this.catalogueButton=root.querySelector('.dock [data-action="catalogue"]');
    this.catalogue.addEventListener('close',()=>{
      this.catalogueButton.setAttribute('aria-expanded',String(this.catalogue.open));
    });
    this.items=root.querySelector('#item-detail');
    this.popup=root.querySelector('#panel');
    this.placement=root.querySelector('#placement');
    this.selection=root.querySelector('#selection');
    this.toastView=root.querySelector('#toast');
    this.visit=root.querySelector('#visit');
    this.renderCategory();
  }
  bind(handle) {
    this.popup.addEventListener('input',event=>{
      if(event.target.id==='army-amount')this.updateArmyPrice();
    });
    this.items.addEventListener('change',event=>{
      if(event.target.id!=='item-level')return;
      this.itemLevel=Number(event.target.value);
      this.renderDetail();
      this.items.querySelector('#item-level')?.focus();
    });
    this.popup.addEventListener('change',event=>{
      if(event.target.id==='expansion-lot')handle('preview-expansion',event.target.value,event);
    });
    this.root.addEventListener('click',event=>{
      const target=event.target.closest('button[data-action],button[data-category],button[data-subcategory],button[data-item],button[data-item-info]');
      if(!target || target.disabled)return;
      if(target.dataset.category){
        if(this.category===target.dataset.category)return;
        this.category=target.dataset.category;
        this.subcategory='all';
        this.renderCategory();
        return;
      }
      if(target.dataset.subcategory){
        if(this.subcategory===target.dataset.subcategory)return;
        this.subcategory=target.dataset.subcategory;
        this.renderCategory();
        return;
      }
      if(target.dataset.itemInfo){
        this.item=this.item===target.dataset.itemInfo?null:target.dataset.itemInfo;
        this.itemLevel=1;
        this.markItem();
        return;
      }
      if(target.dataset.item){
        this.item=target.dataset.item;
        this.itemLevel=1;
        this.markItem();
        handle('item',this.item,event);
        return;
      }
      handle(target.dataset.action,target.dataset.value,event);
    });
  }
  inShopSection(item) {
    const position=shopPosition(item);
    return position?.group===this.category&&(this.subcategory==='all'||position.section===this.subcategory);
  }
  renderCategory() {
    const {name,icon:symbol,sections}=shopGroups.find(group=>group.id===this.category);
    const matches=Object.values(catalogue).filter(item=>item.purchasable&&this.inShopSection(item));
    this.root.querySelector('#category-name').textContent=name;
    this.root.querySelector('#category-total').textContent=`${matches.length} ${matches.length===1?'peça':'peças'}`;
    this.catalogue.querySelectorAll('[data-category]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.category===this.category));
    if(this.subcategories.dataset.group!==this.category){
      this.subcategories.dataset.group=this.category;
      this.subcategories.setAttribute('aria-label',`Subcategorias de ${name}`);
      this.subcategories.innerHTML=[{id:'all',name:'Todas'},...sections].map(({id,name})=>
        `<button type="button" data-subcategory="${id}" aria-controls="shop-items">${name}</button>`).join('');
      this.subcategories.scrollLeft=0;
    }
    this.subcategories.querySelectorAll('[data-subcategory]').forEach(button=>
      button.setAttribute('aria-pressed',button.dataset.subcategory===this.subcategory));
    this.shop.innerHTML=matches.map(item=>{
      const perimeter=item.id==='villageWall';
      const owned=perimeter&&this.hasVillageWall;
      const price=perimeter&&this.kingdom?villageWallPrice(this.kingdom).cost:constructionCost(item.id);
      const effects=economyEffects(item.id,buildingEconomy(item.id));
      return `<article class="item-entry"><button class="item-card" type="button" data-item="${item.id}" aria-pressed="false" title="${item.description}" ${owned?'disabled':''}>
        <span class="item-figure">${icon(symbol)}<img data-model="${shopPreview(item.id)}" alt=""></span>
        <span class="item-copy"><strong>${item.name}</strong><small>${owned?'Já construída':icon('coins')+fmt.format(price)}</small>
          <span class="item-effects">${effects||'<span>Sem produção ou bônus</span>'}</span></span>
        </button><button class="item-info" type="button" data-item-info="${item.id}" aria-label="Detalhes de ${item.name}" aria-controls="item-detail" aria-expanded="false">${icon('circle-help')} Detalhes</button></article>`;
    }).join('');
    this.shop.scrollTop=0;
    this.markItem();
    if(this.catalogue.open)fillThumbnails(this.shop);
  }
  markItem() {
    this.shop.querySelectorAll('[data-item]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.item===this.item));
    this.shop.querySelectorAll('[data-item-info]').forEach(button=>button.setAttribute('aria-expanded',button.dataset.itemInfo===this.item));
    this.renderDetail();
  }
  renderDetail() {
    const item=catalogue[this.item];
    if(!item || !this.inShopSection(item)){
      this.items.hidden=true;
      return;
    }
    this.items.hidden=false;
    const levels=buildingLevels(item.id);
    const level=Math.min(this.itemLevel,levels.length);
    const rule=levels[level-1];
    const effects=economyEffects(item.id,rule);
    const wallPrice=item.id==='villageWall'&&this.kingdom?villageWallPrice(this.kingdom,level):null;
    const size=item.id==='villageWall'?'Todo o território':item.id==='terrainSlope'?'Largura ajustável':`${fmt.format(item.w)} × ${fmt.format(item.d)} m`;
    this.items.innerHTML=`<header><strong>${item.name}</strong>${levels.length>1?`<label>Nível <select id="item-level">
      ${levels.map((_,index)=>`<option value="${index+1}" ${index+1===level?'selected':''}>${index+1}</option>`).join('')}</select></label>`:''}</header>
      <p>${item.description}</p><div><span>${icon('expand')}${size}</span><span>${icon('coins')}${fmt.format(wallPrice?.cost??rule.cost)} ouro ${level===1?'para construir':'para melhorar'}</span>
      ${wallPrice?`<span>${palisadePricing(wallPrice)}</span>`:''}
      ${effects}${!isDecoration(item.id)&&!rule.quantity?'<span>Sem recurso produzido</span>':''}</div>`;
  }
  toggleCatalogue(open=!this.catalogue.open) {
    if(open===this.catalogue.open)return;
    if(open){
      this.catalogue.showModal();
      if(this.category==='walls')this.renderCategory();
      else fillThumbnails(this.shop);
    }
    else this.catalogue.close();
    this.catalogueButton.setAttribute('aria-expanded',String(open));
  }
  saved(status) {
    this.saveStatus=status;
    const button=this.root.querySelector('.save-state');
    button.title=`Configurações · ${status}`;
    button.dataset.status=status==='Sincronizado'?'online':status.includes('Conflito')||status.includes('Falha')?'problem':'local';
    const statusLine=this.popup.querySelector('#save-status');
    if(statusLine)statusLine.textContent=status;
  }
  account(account) {
    const button=this.root.querySelector('[data-action="account"]');
    const label=account ? 'Conta de '+account.alias : 'Entrar ou criar conta';
    button.title=label;
    button.setAttribute('aria-label',label);
  }
  state(state,undo,position,guest) {
    this.kingdom=state;
    const report=economy(state);
    const food=foodStorage(state);
    const output=report.production??{};
    const meals=foodCycle(state,report.homes,output.food??0,economyRules(),food);
    const headerNumber=(id,value,{prefix='',suffix='',details=''}={})=>{
      const element=this.root.querySelector(`#${id}`);
      element.textContent=`${prefix}${compactNumber(value)}${suffix}`;
      element.title=`${prefix}${fmt.format(value)}${suffix}${details}`;
    };
    for(const id of mainResources){
      const stock=id==='food'?food.stored:state.resources?.[id]??0;
      headerNumber(`stock-${id}`,stock);
      headerNumber(`rate-${id}`,id==='food'?meals.produced:output[id]??0,{prefix:'+',suffix:'/ciclo'});
    }
    if(this.popup.open&&this.popup.classList.contains('production-panel'))this.updateProduction(state,report,food,meals);
    if(this.popup.open&&this.popup.classList.contains('resource-panel'))this.updateResource(state,report,food,meals);
    headerNumber('gold',state.gold);
    headerNumber('people',report.homes,{details:` moradores de ${fmt.format(report.housingCapacity)} vagas`});
    headerNumber('jobs',report.jobs,{details:` · ${fmt.format(report.filled)} postos ocupados`});
    headerNumber('soldier-count',countTroops(state));
    headerNumber('army-power',armyPower(state),{details:' · Soma da força de ataque dos soldados treinados'});
    headerNumber('public-order',report.publicOrder);
    const modifier=report.productionPercent;
    const impact=orderImpact(modifier);
    const order=this.root.querySelector('#order');
    const meterLimit=100+Math.abs(modifier);
    const indicatorPosition=50+50*modifier/meterLimit;
    order.dataset.status=modifier<0?'low':modifier>0?'high':'balanced';
    order.style.setProperty('--order-position',`${indicatorPosition}%`);
    order.style.setProperty('--order-start',`${Math.min(indicatorPosition,50)}%`);
    order.style.setProperty('--order-length',`${Math.abs(indicatorPosition-50)}%`);
    const orderEffect=this.root.querySelector('#order-effect');
    const headerPercent=Math.abs(modifier)>=1000?(modifier>0?'+':'')+compactNumber(modifier):signedPercent.format(modifier);
    orderEffect.textContent=orderImpact(modifier,headerPercent);
    orderEffect.title=impact;
    const orderTrack=this.root.querySelector('#order-track');
    const breakdown=orderTotals(report);
    order.title=breakdown;
    orderTrack.setAttribute('aria-valuemin',-meterLimit);
    orderTrack.setAttribute('aria-valuemax',meterLimit);
    orderTrack.setAttribute('aria-valuenow',modifier);
    orderTrack.setAttribute('aria-valuetext',`${impact}. ${breakdown}.`);
    const orderGold=`${signedPoints.format(report.orderGold)} ouro por ciclo pela ordem pública`;
    const bonus=report.bonusGold?`. Bônus adicional de +${fmt.format(report.bonusGold)} ouro.`:'';
    headerNumber('income',report.income,{prefix:'+',details:` ouro por ciclo · ${orderGold}${bonus}`});
    this.root.querySelector('.undo-button').disabled=!undo||Boolean(guest);
    this.root.querySelectorAll('[data-action="catalogue"],[data-action="territory"]').forEach(x=>x.disabled=Boolean(guest));
    this.root.querySelector('#game').classList.toggle('visiting',Boolean(guest));
    const hasVillageWall=state.objects.some(isVillageWall);
    this.root.querySelector('[data-action="fortifications"]').hidden=Boolean(guest)||!hasVillageWall;
    if(this.hasVillageWall!==hasVillageWall){
      this.hasVillageWall=hasVillageWall;
      if(this.category==='walls')this.renderCategory();
    }
    const period=timeOptions.find(([id])=>id===state.time);
    const byTime=this.root.querySelector('.game-tools [data-action="time"]');
    if(byTime.dataset.period!==state.time){
      byTime.dataset.period=state.time;
      byTime.innerHTML=icon(period[2])+`<span>${period[1]}</span>`;
      byTime.setAttribute('title',period[1]);
    }
    if(!this.territoryOpen)drawMinimap(this.root.querySelector('#minimap'),state,position);
  }
  tax(state) {
    const seconds=Math.max(0,Math.ceil((state.nextTaxAt-Date.now())/1000));
    this.root.querySelector('#tax-time').textContent=`Ciclo em ${seconds}s`;
    this.root.querySelector('#tax-progress').style.width=(1-Math.min(1,seconds*1000/harvestInterval()))*100+'%';
  }
  camera(mode) {
    const walk=mode==='walk';
    this.root.querySelector('.dock [data-action=walk]').setAttribute('aria-pressed',String(walk));
    this.root.querySelector('#crosshair').hidden=!walk;
    this.root.querySelector('#touch-walk').hidden=!walk;
    this.root.querySelector('#game').classList.toggle('walking',walk);
  }
  showPlacement(entry,details) {
    this.placement.hidden=!entry;
    if(!entry)return;
    const item=catalogue[entry.type];
    const grading=entry.type==='terrainSlope';
    const quickRoad=quickRoadTypes.has(entry.type)&&!entry.move;
    const hasReason=Boolean(details.reason);
    const instruction=entry.line
      ? (entry.anchor?`Clique ou toque no fim ${quickRoad?'da estrada para comprar':'da linha'}`:
        `Clique ou toque no início ${quickRoad?'da estrada':'da linha'}`)
      : grading?'Clique ou toque para aplicar o talude'
      : entry.repeat?'Clique ou toque em cada local para construir'
      : `Clique ou toque no terreno para ${entry.move?'mover':'construir'}`;
    this.placement.innerHTML=`<div class="placement-title">${icon(grading?'pickaxe':'hammer')}<div><strong>${grading?'':entry.move?'Mover ':'Construir '}${item.name}</strong>
      <small class="${hasReason?'problem':''}">${details.reason || instruction}</small></div></div>
      <span class="price">${icon('coins')}${fmt.format(entry.move?0:details.cost)}</span>
      <div class="placement-tools">
      ${entry.hold&&details.clearRocks?.length?button('clear-landscape','Remover pedras','pickaxe','class="gate-button compact clear-option"'):
        entry.hold&&details.clearPlots.length?button('clear-landscape','Limpar terreno','pickaxe','class="gate-button compact clear-option"'):''}
      ${grading||quickRoad&&entry.line?'':tool('rotate','Girar prévia','rotate-cw')}
      ${item.line&&!entry.move?button('line','Linha','route',`class="tool" aria-label="${quickRoad?'Compra rápida de estrada':'Modo linha'}" aria-pressed="${entry.line}" title="${quickRoad?'Compra rápida de estrada':'Traçar linha'}"`):''}
      ${!entry.move?button('repeat','Repetir','layers',`class="tool" aria-label="Repetir construção" aria-pressed="${entry.repeat}" title="Manter peça selecionada"`):''}
      ${tool('cancel',entry.repeat?'Sair da construção':'Cancelar colocação','x')}
      </div>`;
  }
  showClearing(entry,count=0) {
    this.placement.hidden=false;
    const instruction=entry.plot?(count===0?'Área já limpa. Marque outro canto.':
      `${fmt.format(count)} ${count===1?'árvore ou rocha será removida':'árvores e rochas serão removidas'}.`):
      `Clique ou toque no ${entry.first?'canto oposto':'primeiro canto'}.`;
    this.placement.innerHTML=`<div class="placement-title">${icon('pickaxe')}<div><strong>Limpar área</strong><small>${instruction}</small></div></div>
      <div class="placement-tools">
        ${entry.plot&&count?button('clear-landscape','Confirmar limpeza','pickaxe','class="gate-button compact clear-option"'):''}
        ${tool('cancel','Cancelar limpeza','x')}
      </div>`;
  }
  showSelection(state,object,natural=false,readOnly=false) {
    if(!object){this.selection.hidden=true;return;}
    const focused=this.selection.contains(document.activeElement)?document.activeElement.dataset.action:null;
    const role=fortificationRole(object);
    const item=catalogue[object.type];
    const upgradable=canLevel(object.type);
    const level=objectLevel(object);
    const rule=item?buildingEconomy(object.type,level):null;
    const occupancy=rule?.homes ? residentLabel(rule.homes) : '';
    const upgrade=buildingUpgrade(object);
    const levelLabel=upgradable&&role!=='castle'?`Nível ${level}`:'';
    const style=level>1?buildingStyle(object):null;
    const order=rule?.publicOrder?`${signedPoints.format(rule.publicOrder)} ordem pública`:'';
    const details=[levelLabel,occupancy,order].filter(Boolean).join(' · ');
    const summary=details?`<span class="selection-residents">${details}</span>`:'';
    this.selection.style.cssText='';
    if(natural){
      this.selection.className='paper obstacle-selection';
      this.selection.hidden=false;
      const rock=object.type==='rock',name=rock?'Pedra':item.name;
      this.selection.innerHTML=`<div class="obstacle-selection-heading"><h3>${name}</h3>${tool('clear-selection','Fechar ações','x')}</div>
        <small class="selection-residents">${icon('shield')}+${NATURAL_ORDER_POINTS} ordem pública</small>
        <div class="obstacle-selection-actions">
          ${button('delete',rock?'Remover pedra':'Remover árvore','trash-2','class="primary compact"')}
          ${button('mark-clearing','Limpar área','pickaxe','class="outlined compact" data-value="obstacle"')}
        </div>`;
      this.selection.setAttribute('aria-label',`Ações para ${name}`);
    }else if(readOnly || role || object.type==='waterGate'){
      this.selection.className='paper selection-panel';
      this.selection.hidden=false;
      const gate=isVillageGate(object);
      const names={castle:`Castelo Nível ${level}`,wall:'Paliçada',tower:'Torre da muralha',
        gate:villageGateNames[object.id]??'Portão da muralha','village-wall':'Muralha da vila'};
      const name=names[role]??style??item.name;
      const caption=role&&!upgradable?`<small>Nível ${level}</small>`:'';
      const improvement=role==='castle'?null:kingdomFortificationUpgrade(state,object);
      const upgradeAction=gate?'upgrade-gate':'upgrade-walls';
      const upgradeLabel=gate?'Melhorar portão':'Melhorar muralha';
      const upgradeTitle=improvement&&isVillageWall(object)?palisadePricing(improvement):upgradeLabel;
      const gateLabel=object.type==='waterGate'
        ? (object.open?'Fechar comporta':'Abrir comporta')
        : (object.open?'Fechar portão':'Abrir portão');
      this.selection.innerHTML=`<div>${caption}<h3>${name}</h3>${summary}</div><div class="selection-tools">
        ${readOnly||!improvement?'':button(upgradeAction,`Nível ${improvement.level} · ${fmt.format(improvement.cost)}`,'coins',`class="gate-button" aria-label="${upgradeLabel} para o nível ${improvement.level} por ${fmt.format(improvement.cost)} de ouro" title="${upgradeTitle}"`)}
        ${!readOnly&&!improvement&&upgrade?(role==='castle'
          ?button('show-building-upgrade',`Melhorar para o nível ${upgrade.level}`,'arrow-up-circle','class="gate-button"')
          :tool('show-building-upgrade',`Melhorar para o nível ${upgrade.level}`,'arrow-up-circle')):''}
        ${!readOnly&&gates.has(object.type)?button('gate',gateLabel,object.open?'door-closed':'door-open','class="gate-button"'):''}
        ${object.type==='barn'?button('food-storage','Estoque de alimentos','food','class="gate-button"'):''}
        ${readOnly||isFixedFortification(object)?'':tool('move','Mover construção','move')+tool('rotate-object','Girar construção','rotate-cw')+tool('delete','Excluir construção','trash-2')}
        ${tool('clear-selection','Limpar seleção','x')}</div>`;
      this.selection.setAttribute('aria-label',`${readOnly?'Construção':'Ações para'} ${name}`);
    }else{
      this.selection.className='selection';
      const name=style??item.name;
      const gold=rule.gold+rule.homes*economyRules().residentGold;
      const effects=economyEffects(object.type,{...rule,gold});
      this.selection.setAttribute('aria-label',`Ações para ${name}`);
      const actions=[
        ['move','Mover construção','move'],
        ['rotate-object','Girar construção','rotate-cw'],
        ['delete','Excluir construção','trash-2'],
        ['clear-selection','Limpar seleção','x'],
      ];
      if(gates.has(object.type))actions.unshift(['gate',object.open?'Fechar portão':'Abrir portão',object.open?'door-closed':'door-open']);
      if(upgrade)actions.unshift(['show-building-upgrade',`Melhorar para o nível ${upgrade.level}`,'arrow-up-circle']);
      if(object.type==='barracks')actions.unshift(['train','Treinar tropas','swords']);
      if(object.type==='barn')actions.unshift(['food-storage','Estoque de alimentos','food']);
      this.selection.innerHTML=`<div class="selection-card">
        <h3>${name}</h3><small>Nível ${level}</small>
        <div class="selection-effects">${effects||'<span>Sem produção ativa</span>'}</div>
      </div>${actions.map(([action,label,symbol],index)=>
        tool(action,label,symbol,`style="--angle:${index*360/actions.length}deg"`)).join('')}`;
    }
    if(focused)this.selection.querySelector(`[data-action="${focused}"]`)?.focus({preventScroll:true});
  }
  positionSelection(projected) {
    const obstacle=this.selection.classList.contains('obstacle-selection');
    if(!obstacle&&!this.selection.classList.contains('selection'))return;
    if(!projected){this.selection.hidden=true;return;}
    const {width,height}=projected;
    if(obstacle){
      this.selection.hidden=false;
      const menuWidth=this.selection.offsetWidth,menuHeight=this.selection.offsetHeight;
      const x=clamp(projected.x-menuWidth/2,10,width-menuWidth-10);
      const above=projected.top-menuHeight-10;
      const y=clamp(above>=70?above:projected.bottom+10,10,Math.max(10,height-menuHeight-72));
      this.selection.style.transform=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
      return;
    }
    const padding=28;
    const left=padding,right=width-padding-Math.min(42,width*.1);
    const top=padding+Math.min(58,height*.16),bottom=height-padding-Math.min(82,height*.22);
    const maxRadius=Math.min((right-left)/2,(bottom-top)/2,178);
    const minRadius=Math.min(width<=570?102:118,maxRadius);
    const x=clamp(projected.x,left+minRadius,right-minRadius);
    const y=clamp(projected.y,top+minRadius,bottom-minRadius);
    const available=Math.min(maxRadius,x-left,right-x,y-top,bottom-y);
    const radius=clamp(projected.radius+padding,minRadius,available);
    this.selection.style.left=`${Math.round(x)}px`;
    this.selection.style.top=`${Math.round(y)}px`;
    this.selection.style.setProperty('--radius',`${Math.round(radius)}px`);
    this.selection.hidden=false;
  }
  notify(message) {
    this.toastView.textContent=message;
    this.toastView.hidden=false;
    clearTimeout(this.toastTimer);
    this.toastTimer=setTimeout(()=>{this.toastView.hidden=true;},3300);
  }
  modal(title,content,dialogClass='',modal=true) {
    this.popup.className='paper modal '+dialogClass;
    this.popup.innerHTML=`<div class="modal-heading"><h2 id="panel-title">${title}</h2>${tool('close','Fechar painel','x')}</div>${content}`;
    if(!this.popup.open){
      if(modal)this.popup.showModal();
      else this.popup.show();
    }
  }
  showBuildingUpgrade(object, gold) {
    const upgrade=buildingUpgrade(object);
    if(!upgrade)return;
    const item=catalogue[object.type];
    const style=buildingStyle(upgrade.object);
    const name=item.id==='stockade'?'Castelo':buildingStyle(object)??item.name;
    const before=buildingEconomy(object.type,objectLevel(object));
    const after=buildingEconomy(object.type,objectLevel(upgrade.object));
    const changes=[];
    if(before.homes!==after.homes)changes.push(`<div>${icon('users-round')}<span>Moradores</span><strong>${before.homes} → ${after.homes}</strong></div>`);
    if(before.jobs!==after.jobs)changes.push(`<div>${icon('hammer')}<span>Empregos</span><strong>${before.jobs} → ${after.jobs}</strong></div>`);
    if(before.gold!==after.gold)changes.push(`<div>${icon('coins')}<span>Ouro por ciclo</span><strong>${before.gold} → ${after.gold}</strong></div>`);
    if(before.publicOrder!==after.publicOrder)changes.push(`<div>${icon('shield')}<span>Ordem pública</span><strong>${signedPoints.format(before.publicOrder)} → ${signedPoints.format(after.publicOrder)}</strong></div>`);
    if(item.id==='barn')changes.push(`<div>${icon('food')}<span>Capacidade de alimentos</span><strong>${fmt.format(barnCapacity(object))} → ${fmt.format(barnCapacity(upgrade.object))}</strong></div>`);
    if(before.resource!==after.resource||before.quantity!==after.quantity){
      const output=rule=>rule.resource?`${fmt.format(rule.quantity)} ${resources[rule.resource]}`:'—';
      changes.push(`<div>${icon(resourceIcons[after.resource||before.resource]??'store')}<span>Recurso por ciclo</span><strong>${output(before)} → ${output(after)}</strong></div>`);
    }
    const lot=plotDimensions(object),nextLot=plotDimensions(upgrade.object);
    if(lot.w!==nextLot.w||lot.d!==nextLot.d){
      changes.push(`<div>${icon('expand')}<span>Espaço livre necessário</span><strong>${nextLot.w} × ${nextLot.d} m</strong></div>`);
    }
    const title={stockade:'Melhorar castelo',watch:'Melhorar torre de vigia',farm:'Melhorar fazenda',
      market:'Melhorar mercado',watermill:'Melhorar moinho d’água',windmill:'Melhorar moinho de vento',
      chapel:'Melhorar capela',church:'Melhorar igreja',barracks:'Melhorar quartel',bakery:'Melhorar padaria',
      stable:'Melhorar estábulo',council:'Melhorar conselho',barn:'Melhorar celeiro'}[item.id] ??
      (isHousing(item.id)?'Melhorar moradia':'Melhorar construção');
    const unit=item.id==='barracks'?troopTypes[upgrade.level-1]:null;
    this.modal(title,`<div class="building-upgrade">
      <h3>${name}</h3><p>Nível ${buildingLevel(object)} → ${upgrade.level}</p>
      ${style?`<p><strong>${style}</strong></p>`:''}
      ${changes.length?`<div class="upgrade-effects">${changes.join('')}</div>`:''}
      ${unit?`<div class="army-unlock"><img src="${troopImage(unit)}" width="52" height="60" alt=""><div>
        <small>Unidade desbloqueada</small><strong>${unit.name}</strong><small>${troopRanges[unit.range]}</small></div></div>`:''}
      ${gold<upgrade.cost?'<p class="upgrade-warning">Moedas insuficientes.</p>':''}
      ${button('upgrade-building',`Melhorar por ${fmt.format(upgrade.cost)} de ouro`,'coins',
        `class="primary" data-value="${object.id}" ${gold<upgrade.cost?'disabled':''}`)}
    </div>`);
  }
  get armyOpen() {
    return this.popup.open&&this.popup.classList.contains('army-panel');
  }
  showArmy(state,barracks,unit,filter,amount=1) {
    const focused=this.armyOpen?document.activeElement:null;
    const scroll=this.armyOpen?this.popup.scrollTop:0;
    this.modal('Treinar tropas',armyPanel(state,barracks,unit,filter,amount),'army-panel');
    this.updateArmy(state);
    if(focused?.id==='army-amount'){
      this.popup.querySelector('#army-amount')?.focus({preventScroll:true});
    }else if(focused?.dataset.action){
      const same=[...this.popup.querySelectorAll('button[data-action]')].find(button=>
        button.dataset.action===focused.dataset.action&&button.dataset.value===focused.dataset.value);
      (same??this.popup.querySelector('[data-action="army-unit"][aria-pressed="true"]'))?.focus({preventScroll:true});
    }
    this.popup.scrollTop=scroll;
  }
  updateArmy(state) {
    const now=Date.now();
    this.armyGold=state.gold;
    for(const counter of this.popup.querySelectorAll('[data-ready-at]')){
      counter.textContent=duration(Math.max(0,Math.ceil((Number(counter.dataset.readyAt)-now)/1000)));
    }
    this.updateArmyPrice();
  }
  updateArmyPrice() {
    const ration=this.popup.querySelector('#army-ration');
    const food=economyRules().troopFood[ration.dataset.unit];
    ration.textContent=fmt.format(food);
    const field=this.popup.querySelector('#army-amount');
    if(!field)return;
    const button=this.popup.querySelector('[data-action="train-unit"]');
    const count=field.valueAsNumber;
    const cost=count*Number(button.dataset.cost);
    const price=this.popup.querySelector('#army-cost'),time=this.popup.querySelector('#army-time');
    this.popup.querySelector('#army-ration-total').textContent=field.validity.valid?fmt.format(count*food):'—';
    price.textContent=field.validity.valid?fmt.format(cost):'—';
    button.disabled=!field.validity.valid||cost>this.armyGold;
    time.textContent=!field.validity.valid?'Escolha entre 1 e 20 soldados.':
      cost>this.armyGold?'Moedas insuficientes.':`${duration(count*Number(button.dataset.seconds))} de treinamento`;
  }
  get missionsOpen() {
    return this.popup.open&&this.popup.classList.contains('mission-book');
  }
  showMissions(state, progress, selected, notice) {
    const scrolled=this.missionsOpen?this.popup.querySelector('.mission-index').scrollTop:0;
    const focused=this.missionsOpen&&document.activeElement.dataset.action==='mission-select'?
      document.activeElement.dataset.value:null;
    this.modal('Livro de missões',missionBook(state,progress,selected,notice),'mission-book');
    const index=this.popup.querySelector('.mission-index');
    index.scrollTop=scrolled;
    if(focused)index.querySelector(`[data-value="${CSS.escape(focused)}"]`)?.focus({preventScroll:true});
  }
  showTime(active) {
    this.modal('Horário do reino',`<div class="option-grid">${timeOptions.filter(([id])=>times.includes(id)).map(([id,name,ico])=>
      button('set-time',name,ico,`data-value="${id}" class="${id===active?'current':''}"`)).join('')}</div>`);
  }
  showFortifications(state) {
    const options=state.objects.filter(isFixedFortification).map(object=>{
      const wall=isVillageWall(object);
      const title=wall?'Muralha da vila':villageGateNames[object.id];
      const detail=`Nível ${fortificationLevel(object)}${wall?'':object.open?' · Aberto':' · Fechado'}`;
      return `<button type="button" data-action="focus-fortification" data-value="${object.id}">
        ${icon(wall?'brick-wall':'door-open')}<span>${title}<small>${detail}</small></span></button>`;
    });
    this.modal('Fortificações da vila',`<div class="option-grid">${options.join('')}</div>`);
  }
  showVillageWallPurchase(state) {
    const price=villageWallPrice(state);
    const {cost}=price;
    const edge=bounds(state.territory);
    const gates=Object.keys(villageGatePositions(state.territory)).length;
    this.modal('Construir muralha da vila',`<p class="modal-intro">A muralha de nível 1, com ${gates===1?'um portão':`${gates} portões`}, cercará sua área disponível de <strong>${edge.maxX-edge.minX} × ${edge.maxZ-edge.minZ} m</strong>. Ela se ajusta quando você amplia o reino.</p>
      <p class="modal-intro">${palisadePricing(price)}</p>
      ${state.gold<cost?'<p class="modal-intro">Ouro insuficiente.</p>':''}
      <div class="modal-actions">${button('buy-village-wall',`Construir por ${fmt.format(cost)} de ouro`,'hammer',`class="primary" ${state.gold<cost?'disabled':''}`)}</div>`);
  }
  get territoryOpen() {
    return this.popup.open&&this.popup.classList.contains('territory-panel');
  }
  showTerritory(state,selected) {
    if(usesLots(state.territory)){
      this.modal('Expandir território',`<p class="modal-intro">Escolha no mapa um lote vizinho de ${LOT_SIZE} × ${LOT_SIZE} m. A muralha acompanha o novo limite.</p>
        <label class="lot-picker">Lote <select id="expansion-lot"></select></label>
        <div class="modal-actions"><span class="territory-balance" role="status"></span>
          ${button('expand','Comprar lote','coins','class="primary" disabled')}</div>
        <p class="modal-intro territory-price" hidden></p>`,'territory-panel',false);
      this.updateTerritory(state,selected);
      return;
    }
    this.modal('Expandir território',`<p class="modal-intro">Escolha onde adicionar uma faixa de terreno plano de ${BAND} m.</p>
      <div class="option-grid" role="group" aria-label="Direção da expansão">${directions.map(direction=>
        `<button type="button" data-action="preview-expansion" data-value="${direction}" aria-pressed="false">
          ${icon('arrow-'+{north:'up',east:'right',south:'down',west:'left'}[direction])}
          <span>${names[direction]}<small></small></span></button>`
      ).join('')}</div>
      <div class="modal-actions"><span class="territory-balance" role="status"></span>
        ${button('expand','Comprar faixa','coins','class="primary" disabled')}</div>
      <p class="modal-intro territory-price" hidden></p>`,'territory-panel');
    this.updateTerritory(state,selected);
  }
  updateTerritory(state,selected) {
    const lots=usesLots(state.territory);
    const options=expansionOptions(state.territory);
    if(lots){
      const picker=this.popup.querySelector('#expansion-lot');
      if(this.lotChoices!==options||picker.options.length!==options.length+1){
        const prompt=new Option('Selecione um lote','');
        prompt.disabled=true;
        picker.replaceChildren(prompt,...options.map(id=>new Option(`Lote (${id.replace(',',', ')})`,id)));
        this.lotChoices=options;
      }
      picker.disabled=!options.length;
      if(picker.value!==(selected??''))picker.value=selected??'';
    }
    const price=selected&&expansionPrice(state,selected);
    for(const option of this.popup.querySelectorAll('[data-action="preview-expansion"]')){
      const {value}=option.dataset;
      option.disabled=state.territory[value]>=LIMIT;
      option.setAttribute('aria-pressed',String(value===selected));
      option.querySelector('small').textContent=option.disabled?'Limite atingido':
        fmt.format(value===selected?price.total:expansionPrice(state,value).total)+' ouro';
    }
    const purchase=this.popup.querySelector('[data-action="expand"]');
    const cost=price?price.total:Infinity;
    purchase.disabled=!selected||state.gold<cost||(!lots&&state.territory[selected]>=LIMIT);
    purchase.dataset.value=selected||'';
    purchase.querySelector('span').textContent=lots?(selected?`Comprar lote · ${fmt.format(cost)} ouro`:'Comprar lote'):
      selected?'Comprar ao '+names[selected].toLowerCase():'Comprar faixa';
    const status=this.popup.querySelector('.territory-balance');
    const balance=fmt.format(state.gold)+' ouro disponível';
    const message=!options.length?'Limite de expansão atingido.':!selected?`${balance} · Escolha outro lote`:
      state.gold<cost?balance+' · Saldo insuficiente':balance;
    if(status.textContent!==message)status.textContent=message;
    const detail=this.popup.querySelector('.territory-price');
    detail.hidden=!price?.wall?.count;
    if(!detail.hidden)detail.textContent=`Terreno: ${fmt.format(price.base)} ouro · Muralha: ${palisadePricing(price.wall)}`;
  }
  focusLotPicker(){
    const picker=this.popup.querySelector('#expansion-lot');
    (picker?.disabled?this.popup.querySelector('[data-action="close"]'):picker)?.focus({preventScroll:true});
  }
  showProduction(state) {
    const replacing=this.popup.open;
    this.modal('Produção do reino',`<div class="production-body">
      <section class="production-order" id="production-order" aria-labelledby="production-order-title"></section>
      <table class="production-ledger" aria-label="Estoque e produção dos recursos">
        <thead><tr><th scope="col">Recurso</th><th scope="col">Em estoque</th><th scope="col">Por ciclo</th></tr></thead>
        <tbody id="production-list"></tbody>
      </table>
    </div>`,'production-panel');
    const report=economy(state),food=foodStorage(state);
    this.updateProduction(state,report,food,foodCycle(state,report.homes,report.production?.food??0,economyRules(),food));
    if(replacing)this.popup.querySelector('[data-action="close"]').focus();
  }
  updateProduction(state,report,storage,meals) {
    const {production:output={},publicOrder,positiveOrder,negativeOrder,productionPercent,orderGold,bonusGold,bonusPercent,naturalOrder}=report;
    const stock=state.resources??{};
    const otherResources=Object.keys(resources).filter(id=>!mainResources.includes(id)&&(stock[id]||output[id]));
    const order=this.popup.querySelector('#production-order');
    const total=Number(positiveOrder)+Number(negativeOrder);
    const positiveShare=total?100*Number(positiveOrder)/total:50;
    order.dataset.effect=productionPercent<0?'low':productionPercent>0?'high':'balanced';
    order.innerHTML=`<div class="production-order-summary">
        <div><h3 id="production-order-title">${icon('shield')} Ordem pública</h3>
          <strong>${fmt.format(publicOrder)}</strong> <span>pontos</span></div>
        <div class="production-impact"><strong>${signedPercent.format(productionPercent)}%</strong>
          <span>Na produção e no ouro</span></div>
      </div>
      <div class="production-order-bar" style="--positive-share:${positiveShare}%" data-empty="${!total}" aria-hidden="true"></div>
      <div class="production-order-points"><span><b>+${fmt.format(positiveOrder)}</b> positivos</span>
        <span><b>−${fmt.format(negativeOrder)}</b> negativos</span></div>
      <div class="production-order-effects">
        <span>${icon('coins')} <b>${signedPoints.format(orderGold)}</b> ouro por ciclo</span>
        ${naturalOrder?`<span>${icon('tree-pine')} <b>+${fmt.format(naturalOrder)}</b> pontos da natureza</span>`:''}
        ${bonusPercent?`<span>${icon('tribute')} Bônus de <b>+${percent.format(bonusPercent)}%</b> na arrecadação
          (+${fmt.format(bonusGold)} ouro por ciclo)</span>`:''}
        ${productionPercent<=-100?'<span>Ciclo sem produção ou ouro.</span>':''}
      </div>`;
    this.popup.querySelector('#production-list').innerHTML=[...mainResources,...otherResources].map(id=>{
      const food=id==='food';
      const rate=food?meals.produced:output[id]??0;
      return `<tr class="production-resource" ${food?'data-food':''}>
        <th scope="row"><div class="production-resource-label">${icon(resourceIcons[id])}
          <div><strong>${resources[id]}</strong>${resourceSources[id]?`<small>${resourceSources[id]}</small>`:''}</div>
        </div></th>
        <td>${fmt.format(food?storage.stored:stock[id]??0)}</td>
        <td class="production-rate" data-active="${Boolean(rate)}">+${fmt.format(rate)}</td>
      </tr>
      ${food?`<tr class="production-storage"><td colspan="3">${foodDetails(storage,meals,output.food??0,state.foodShortage)}</td></tr>`:''}`;
    }).join('');
  }
  showResource(state,id) {
    if(!mainResources.includes(id))return;
    this.modal(`${icon(resourceIcons[id])} ${resources[id]}`,`<div class="production-body">
      <div class="resource-details" data-resource="${id}"></div>
      <div class="resource-panel-actions">${button('production','Ver produção do reino','catalogue','class="outlined"')}</div>
    </div>`,'resource-panel');
    const report=economy(state),storage=foodStorage(state);
    this.updateResource(state,report,storage,foodCycle(state,report.homes,report.production?.food??0,economyRules(),storage));
  }
  updateResource(state,report,storage,meals) {
    const target=this.popup.querySelector('.resource-details');
    const id=target.dataset.resource;
    const food=id==='food';
    const potential=report.production?.[id]??0;
    const stock=food?storage.stored:state.resources?.[id]??0;
    const producers=new Map();
    for(const object of state.objects){
      const rule=buildingEconomy(object.type,objectLevel(object));
      if(rule.resource===id&&rule.quantity)producers.set(object.type,(producers.get(object.type)??0)+1);
    }
    target.innerHTML=`<dl class="resource-summary">
      <div><dt>Em estoque</dt><dd>${fmt.format(stock)}</dd></div>
      <div><dt>Produção por ciclo</dt><dd>+${fmt.format(food?meals.produced:potential)}</dd></div>
    </dl>
    ${food?foodDetails(storage,meals,potential,state.foodShortage):''}
    <section class="resource-producers"><h3>Construções produtoras</h3>
      ${producers.size?`<ul>${[...producers].map(([type,count])=>
        `<li><span>${catalogue[type].name}</span><b>×${fmt.format(count)}</b></li>`).join('')}</ul>`
        :`<p>Nenhuma em funcionamento. Fontes disponíveis incluem ${resourceSources[id]}.</p>`}
    </section>`;
  }
  get foodStorageOpen() {
    return this.popup.open&&this.popup.classList.contains('food-storage');
  }
  showFoodStorage(state,barn) {
    this.modal('Estoque de alimentos',`<div class="building-upgrade">
      <h3>${buildingStyle(barn)}</h3>
      <p>Nível ${buildingLevel(barn)} · Capacidade deste celeiro de <strong>${fmt.format(barnCapacity(barn))}</strong></p>
      <div class="upgrade-effects">
        <div>${icon('food')}<span>Estoque do reino</span><strong id="food-stock"></strong></div>
        <div>${icon('store')}<span>Aguardando espaço</span><strong id="food-pending"></strong></div>
        <div>${icon('rotate-cw')}<span>Produção por ciclo</span><strong id="food-output"></strong></div>
      </div>
      <meter id="food-meter" aria-label="Capacidade utilizada" min="0"></meter>
    </div>`,'food-storage');
    this.updateFoodStorage(state);
  }
  updateFoodStorage(state) {
    const food=foodStorage(state);
    const {capacity,stored,waiting}=food;
    const report=economy(state);
    const {produced}=foodCycle(state,report.homes,report.production?.food??0,economyRules(),food);
    this.popup.querySelector('#food-stock').textContent=`${fmt.format(stored)} / ${fmt.format(capacity)}`;
    this.popup.querySelector('#food-pending').textContent=fmt.format(waiting);
    this.popup.querySelector('#food-output').textContent=`+${fmt.format(produced)}`;
    const gauge=this.popup.querySelector('#food-meter');
    gauge.max=Math.max(1,capacity);
    gauge.value=stored;
  }
  showSettings(state,slot,localProfile,online,conflicted) {
    this.modal('Configurações',`<form id="settings-form" class="settings-form"><label>Nome do reino<input name="realm" required maxlength="38" value="${escapeHTML(state.name)}"></label>
      <label>Qualidade gráfica<select name="quality"><option value="low" ${state.quality==='low'?'selected':''}>Leve</option><option value="standard" ${state.quality==='standard'?'selected':''}>Padrão</option><option value="high" ${state.quality==='high'?'selected':''}>Alta</option></select></label>
      <label class="toggle"><input name="sound" type="checkbox" ${state.sound?'checked':''}> Som ambiente</label>
      <button class="primary" type="submit">Aplicar</button></form>
      <div class="settings-section"><h3>Salvamento</h3><p id="save-status">${escapeHTML(this.saveStatus)}</p><p>${localProfile?(online?'O Reino principal é sincronizado com o servidor.':'O servidor está indisponível. O progresso está neste navegador.'):'O progresso fica neste navegador. Entre com sua conta para sincronizar o Reino principal.'}</p>
      ${button('account',localProfile?'Minha conta':'Entrar ou criar conta','account','class="outlined"')}
      ${conflicted?button('resolve','Resolver conflito','lock-keyhole','class="outlined"'):''}
      ${button('save','Salvar agora','save','class="outlined"')}
      ${button('saves','Trocar reino','layers','class="outlined"')}
      ${button('production','Ver produção','store','class="outlined"')}
      </div>`);
  }
  showSlots(current) {
    this.modal('Seus reinos',`<div class="save-list">${[['own','Reino principal','Seu reino para publicar no mapa-múndi.'],
      ['starter','Reino iniciante','Um salvamento separado para começar com o castelo e ampliar por lotes.'],
      ['empty','Terreno vazio',`Um salvamento independente para começar com ${fmt.format(economyRules().emptyGold)} moedas.`],
      ['demo','Cidade demonstrativa','Explore o Domínio do Alvorecer em um salvamento separado.'],
      ['backup','Cópia de conflito','Recupere a cópia local de uma versão substituída.']].map(([slot,name,detail])=>
      `<button type="button" data-action="slot" data-value="${slot}" class="${current===slot?'current':''}">${icon(slot==='own'||slot==='starter'?'castle':slot==='demo'?'landmark':slot==='backup'?'save':'tree-pine')}<span><strong>${name}</strong><small>${detail}</small></span>${icon('chevron-right')}</button>`).join('')}</div>`);
  }
  showHelp() {
    this.modal('Controles do jogo',`<dl class="help-content">
      <dt>Vista aérea</dt><dd>Use WASD ou as setas para deslocar a câmera. Arraste para girar e use a roda para aproximar.</dd>
      <dt>Exploração</dt><dd>Use WASD ou as setas e segure Shift para correr. Arraste para olhar ou pressione J para capturar o mouse. Use E próximo a um portão.</dd>
      <dt>Construção</dt><dd>Escolha uma peça em Construir e clique ou toque em cada local livre para comprar e colocar uma cópia. Use Esc ou o botão X para sair. R gira a prévia, Shift + R gira no sentido contrário, as setas movem e Enter coloca.</dd>
      <dt>Edição</dt><dd>Selecione uma peça para ver as ações ao redor dela. Use Mover e clique ou toque em uma área livre. Delete exclui e Ctrl + Z desfaz. Mover e girar são gratuitos.</dd>
      <dt>Limpeza</dt><dd>Clique ou toque numa árvore natural ou pedra para removê-la. Para limpar um trecho, escolha Limpar área nas ações do obstáculo, marque o canto oposto e confirme. Se uma construção estiver bloqueada, use Limpar terreno na prévia.</dd>
      <dt>Compra rápida de estrada</dt><dd>Escolha terra batida, pedra, cascalho ou lajes e marque o início e o fim. O traçado preserva casas e árvores, reaproveita pisos existentes e só é comprado após remover pedras ou escolher um caminho sem água.</dd>
      <dt>Modo linha</dt><dd>Nas calçadas e muralhas, ative Linha e marque o início e o fim. A linha inteira é desfeita em uma ação.</dd>
      <dt>Celular</dt><dd>Arraste o cenário com um dedo. Use dois dedos para deslocar ou aproximar.</dd>
      </dl><div class="modal-actions">${button('free','Câmera livre','compass','class="outlined"')}${button('overview','Visão geral','crosshair','class="outlined"')}</div>`);
  }
  showVisit(guest,count=0) {
    this.visit.hidden=!guest;
    if(!guest)return;
    this.visit.innerHTML=`<div><strong>${escapeHTML(guest.name)}</strong><small>${guest.kind==='npc'?'NPC · ':''}Reino de ${escapeHTML(guest.alias)}${count?` · ${count} ${count===1?'visitante':'visitantes'}`:''}</small></div>${button('leave','Voltar ao meu reino','log-out','class="compact"')}`;
  }
}


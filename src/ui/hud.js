import { catalogue } from '../core/catalog.js';
import { economy, expansionCost, harvestInterval, times } from '../core/kingdom.js';
import { buildingLevel, buildingStyle, buildingUpgrade, canLevel, isHousing } from '../core/building-levels.js';
import { gates, plotDimensions } from '../core/geometry.js';
import { buildingEconomy,buildingLevels,constructionCost,economyRules,isDecoration,objectLevel,resources } from '../core/economy-rules.js';
import { barnCapacity, foodStorage } from '../core/food-storage.js';
import {
  fortificationRole,fortificationLevel,fortificationUpgradeCost,
  isFixedFortification,isVillageGate,isVillageWall,villageGateNames
} from '../core/fortifications.js';
import { BAND, bounds, directions, expansionOptions, LIMIT } from '../world/terrain-data.js';
import { LOT_SIZE,usesLots } from '../world/lots.js';
import { villageGatePositions } from '../world/perimeter.js';
import { icon,refreshIcons } from './icons.js';
import { drawMinimap } from './atlas-art.js';
import { fillThumbnails } from './previews.js';
import { escapeHTML } from './html.js';
import { missionBook } from './mission-book.js';
import { troopTypes, troopRanges } from '../core/army.js';
import { armyPanel, duration, troopImage } from './army-panel.js';
import { shopGroups,shopPosition } from './catalogue-layout.js';

const fmt = new Intl.NumberFormat('pt-BR');
const residentLabel = count => `${fmt.format(count)} ${count===1?'morador':'moradores'}`;

const percent = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
function economyEffects(type,rule){
  const effects=[];
  if(rule.homes)effects.push(['users-round',`${fmt.format(rule.homes)} moradores`]);
  if(rule.jobs)effects.push(['hammer',`${fmt.format(rule.jobs)} empregos`]);
  if(rule.gold)effects.push(['coins',`+${fmt.format(rule.gold)} ouro por ciclo`]);
  if(rule.resource&&rule.quantity)effects.push(['wheat',`+${fmt.format(rule.quantity)} ${resources[rule.resource]} por ciclo`]);
  if(rule.publicOrder||isDecoration(type))effects.push(['shield',`+${fmt.format(rule.publicOrder)} ordem pública`]);
  return effects.map(([symbol,label])=>`<span>${icon(symbol)}${label}</span>`).join('');
}
const clamp = (value,min,max)=>Math.max(min,Math.min(max,value));
const timeOptions = [['morning','Manhã','cloud-sun'],['noon','Meio-dia','sun'],['sunset','Entardecer','sunset'],['night','Noite','moon']];
const names={north:'Norte',east:'Leste',south:'Sul',west:'Oeste'};
const button = (action, name, symbol, options='')=>`<button type="button" data-action="${action}" ${options}>${icon(symbol)}<span>${name}</span></button>`;
const tool = (action,name,symbol,options='')=>button(action,name,symbol,`class="tool" aria-label="${name}" title="${name}" ${options}`);
const stat = (symbol,id,label)=>`<div class="stat">${icon(symbol)}<div><strong id="${id}">—</strong><small>${label}</small></div></div>`;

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
        <div class="stats dark" aria-label="Economia do reino">
          ${stat('coins','gold','Ouro')}${stat('users-round','people','Moradores')}${stat('hammer','jobs','Empregos')}${stat('shield','public-order','Ordem pública')}
          <div class="stat tax">${icon('coins')}<div><strong id="income">—</strong><small id="tax-time">Arrecadação</small><div class="tax-track"><i id="tax-progress"></i></div></div></div>
        </div>
        <div class="game-tools" aria-label="Ajustes do jogo">
          ${tool('time','Alterar horário','cloud-sun')}
          ${tool('account','Conta do jogador','lock-keyhole')}
          <button type="button" class="tool save-state" data-action="settings" aria-label="Configurações" title="Configurações">${icon('settings-2')}<i class="status-dot" aria-hidden="true"></i></button>
        </div>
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
          <div class="compass-rose" aria-hidden="true"><span>N</span><b>✦</b></div>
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
          ${button('catalogue','Catálogo','hammer','class="dock-button" aria-haspopup="dialog" aria-controls="catalogue" aria-expanded="false"')}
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
    refreshIcons();
  }
  bind(handle) {
    this.popup.addEventListener('input',event=>{
      if(event.target.id==='army-amount')this.updateArmyPrice();
    });
    this.items.addEventListener('change',event=>{
      if(event.target.id!=='item-level')return;
      this.itemLevel=Number(event.target.value);
      this.renderDetail();
      refreshIcons();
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
      const effects=economyEffects(item.id,buildingEconomy(item.id));
      return `<article class="item-entry"><button class="item-card" type="button" data-item="${item.id}" aria-pressed="false" title="${item.description}" ${owned?'disabled':''}>
        <span class="item-figure">${icon(symbol)}<img data-model="${perimeter?'palisade':item.id}" alt=""></span>
        <span class="item-copy"><strong>${item.name}</strong><small>${owned?'Já construída':icon('coins')+fmt.format(constructionCost(item.id))}</small>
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
    refreshIcons();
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
    const size=item.id==='villageWall'?'Todo o território':item.id==='terrainSlope'?'Largura ajustável':`${fmt.format(item.w)} × ${fmt.format(item.d)} m`;
    this.items.innerHTML=`<header><strong>${item.name}</strong>${levels.length>1?`<label>Nível <select id="item-level">
      ${levels.map((_,index)=>`<option value="${index+1}" ${index+1===level?'selected':''}>${index+1}</option>`).join('')}</select></label>`:''}</header>
      <p>${item.description}</p><div><span>${icon('expand')}${size}</span><span>${icon('coins')}${fmt.format(rule.cost)} ouro ${level===1?'para construir':'para melhorar'}</span>
      ${effects}${!isDecoration(item.id)&&!rule.quantity?'<span>Sem recurso produzido</span>':''}</div>`;
  }
  toggleCatalogue(open=!this.catalogue.open) {
    if(open===this.catalogue.open)return;
    if(open){
      this.catalogue.showModal();
      fillThumbnails(this.shop);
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
    const report=economy(state);
    this.root.querySelector('#gold').textContent=fmt.format(state.gold);
    this.root.querySelector('#people').textContent=fmt.format(report.homes);
    this.root.querySelector('#jobs').textContent=fmt.format(report.jobs);
    this.root.querySelector('#jobs').title=`${report.filled} postos ocupados`;
    this.root.querySelector('#public-order').textContent=fmt.format(report.publicOrder);
    const bonus=`+${percent.format(report.bonusPercent)}% de arrecadação pela ordem pública`;
    this.root.querySelector('#public-order').title=bonus;
    this.root.querySelector('#income').textContent='+'+fmt.format(report.income);
    this.root.querySelector('#income').title=`${bonus} (+${fmt.format(report.bonusGold)} ouro por ciclo)`;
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
      refreshIcons();
    }
    if(!this.territoryOpen)drawMinimap(this.root.querySelector('#minimap'),state,position);
  }
  tax(state) {
    const seconds=Math.max(0,Math.ceil((state.nextTaxAt-Date.now())/1000));
    this.root.querySelector('#tax-time').textContent=`Arrecadação em ${seconds}s`;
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
    const hasReason=Boolean(details.reason);
    const instruction=entry.line
      ? (entry.anchor?'Clique ou toque no fim da linha':'Clique ou toque no início da linha')
      : grading?'Clique ou toque para aplicar o talude'
      : entry.repeat?'Clique ou toque em cada local para construir'
      : `Clique ou toque no terreno para ${entry.move?'mover':'construir'}`;
    this.placement.innerHTML=`<div class="placement-title">${icon(grading?'pickaxe':'hammer')}<div><strong>${grading?'':entry.move?'Mover ':'Construir '}${item.name}</strong>
      <small class="${hasReason?'problem':''}">${details.reason || instruction}</small></div></div>
      <span class="price">${icon('coins')}${fmt.format(entry.move?0:details.cost)}</span>
      <div class="placement-tools">
      ${entry.hold&&details.clearPlots.length?button('clear-landscape','Limpar terreno','pickaxe','class="gate-button compact clear-option"'):''}
      ${grading?'':tool('rotate','Girar prévia','rotate-cw')}
      ${item.line&&!entry.move?button('line','Linha','route',`class="tool" aria-label="Modo linha" aria-pressed="${entry.line}" title="Traçar linha"`):''}
      ${!entry.move?button('repeat','Repetir','layers',`class="tool" aria-label="Repetir construção" aria-pressed="${entry.repeat}" title="Manter peça selecionada"`):''}
      ${tool('cancel',entry.repeat?'Sair da construção':'Cancelar colocação','x')}
      </div>`;
    refreshIcons();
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
    refreshIcons();
  }
  showSelection(object,natural=false,readOnly=false) {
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
    const details=[levelLabel,occupancy].filter(Boolean).join(' · ');
    const summary=details?`<span class="selection-residents">${details}</span>`:'';
    this.selection.style.cssText='';
    if(natural){
      this.selection.className='paper obstacle-selection';
      this.selection.hidden=false;
      const rock=object.type==='rock',name=rock?'Pedra':item.name;
      this.selection.innerHTML=`<div class="obstacle-selection-heading"><h3>${name}</h3>${tool('clear-selection','Fechar ações','x')}</div>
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
      const cost=role==='castle'?null:fortificationUpgradeCost(object);
      const upgradeAction=gate?'upgrade-gate':'upgrade-walls';
      const upgradeLabel=gate?'Melhorar portão':'Melhorar muralha';
      const gateLabel=object.type==='waterGate'
        ? (object.open?'Fechar comporta':'Abrir comporta')
        : (object.open?'Fechar portão':'Abrir portão');
      this.selection.innerHTML=`<div>${caption}<h3>${name}</h3>${summary}</div><div class="selection-tools">
        ${readOnly||cost===null?'':button(upgradeAction,`Nível ${fortificationLevel(object)+1} · ${fmt.format(cost)}`,'coins',`class="gate-button" aria-label="${upgradeLabel} para o nível ${fortificationLevel(object)+1} por ${fmt.format(cost)} de ouro" title="${upgradeLabel}"`)}
        ${!readOnly&&cost===null&&upgrade?(role==='castle'
          ?button('show-building-upgrade',`Melhorar para o nível ${upgrade.level}`,'arrow-up-circle','class="gate-button"')
          :tool('show-building-upgrade',`Melhorar para o nível ${upgrade.level}`,'arrow-up-circle')):''}
        ${!readOnly&&gates.has(object.type)?button('gate',gateLabel,object.open?'door-closed':'door-open','class="gate-button"'):''}
        ${object.type==='barn'?button('food-storage','Estoque de alimentos','wheat','class="gate-button"'):''}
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
      if(object.type==='barn')actions.unshift(['food-storage','Estoque de alimentos','wheat']);
      this.selection.innerHTML=`<div class="selection-card">
        <h3>${name}</h3><small>Nível ${level}</small>
        <div class="selection-effects">${effects||'<span>Sem produção ativa</span>'}</div>
      </div>${actions.map(([action,label,symbol],index)=>
        tool(action,label,symbol,`style="--angle:${index*360/actions.length}deg"`)).join('')}`;
    }
    refreshIcons();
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
    refreshIcons();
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
    if(before.publicOrder!==after.publicOrder)changes.push(`<div>${icon('shield')}<span>Ordem pública</span><strong>${before.publicOrder} → ${after.publicOrder}</strong></div>`);
    if(item.id==='barn')changes.push(`<div>${icon('wheat')}<span>Capacidade de alimentos</span><strong>${fmt.format(barnCapacity(object))} → ${fmt.format(barnCapacity(upgrade.object))}</strong></div>`);
    if(before.resource!==after.resource||before.quantity!==after.quantity){
      const output=rule=>rule.resource?`${fmt.format(rule.quantity)} ${resources[rule.resource]}`:'—';
      changes.push(`<div>${icon('wheat')}<span>Recurso por ciclo</span><strong>${output(before)} → ${output(after)}</strong></div>`);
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
    const field=this.popup.querySelector('#army-amount');
    if(!field)return;
    const button=this.popup.querySelector('[data-action="train-unit"]');
    const count=field.valueAsNumber;
    const cost=count*Number(button.dataset.cost);
    const price=this.popup.querySelector('#army-cost'),time=this.popup.querySelector('#army-time');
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
    const cost=constructionCost('villageWall');
    const edge=bounds(state.territory);
    const gates=Object.keys(villageGatePositions(state.territory)).length;
    this.modal('Construir muralha da vila',`<p class="modal-intro">A muralha de nível 1, com ${gates===1?'um portão':`${gates} portões`}, cercará sua área disponível de <strong>${edge.maxX-edge.minX} × ${edge.maxZ-edge.minZ} m</strong>. Ela se ajusta quando você amplia o reino.</p>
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
          ${button('expand','Comprar lote','coins','class="primary" disabled')}</div>`,'territory-panel',false);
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
        ${button('expand','Comprar faixa','coins','class="primary" disabled')}</div>`,'territory-panel');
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
    for(const option of this.popup.querySelectorAll('[data-action="preview-expansion"]')){
      const {value}=option.dataset;
      option.disabled=state.territory[value]>=LIMIT;
      option.setAttribute('aria-pressed',String(value===selected));
      option.querySelector('small').textContent=option.disabled?'Limite atingido':fmt.format(expansionCost(state,value))+' ouro';
    }
    const purchase=this.popup.querySelector('[data-action="expand"]');
    const cost=selected?expansionCost(state,selected):Infinity;
    purchase.disabled=!selected||state.gold<cost||(!lots&&state.territory[selected]>=LIMIT);
    purchase.dataset.value=selected||'';
    purchase.querySelector('span').textContent=lots?(selected?`Comprar lote · ${fmt.format(cost)} ouro`:'Comprar lote'):
      selected?'Comprar ao '+names[selected].toLowerCase():'Comprar faixa';
    const status=this.popup.querySelector('.territory-balance');
    const balance=fmt.format(state.gold)+' ouro disponível';
    const message=!options.length?'Limite de expansão atingido.':!selected?`${balance} · Escolha outro lote`:
      state.gold<cost?balance+' · Saldo insuficiente':balance;
    if(status.textContent!==message)status.textContent=message;
  }
  focusLotPicker(){
    const picker=this.popup.querySelector('#expansion-lot');
    (picker?.disabled?this.popup.querySelector('[data-action="close"]'):picker)?.focus({preventScroll:true});
  }
  showProduction(state) {
    const stock=state.resources??{};
    const {production:output={},publicOrder,bonusGold,bonusPercent}=economy(state);
    const rows=Object.entries(resources).filter(([id])=>id!=='food'&&(stock[id]||output[id])).map(([id,name])=>
      `<li><strong>${name}</strong> · ${fmt.format(stock[id]??0)} em estoque · +${fmt.format(output[id]??0)} por ciclo</li>`);
    const {capacity,stored,waiting}=foodStorage(state);
    if(capacity||stored||waiting||output.food){
      rows.unshift(`<li><strong>Alimentos</strong> · ${fmt.format(stored)} de ${fmt.format(capacity)} em estoque · +${fmt.format(output.food??0)} por ciclo
        ${waiting?`<br>${fmt.format(waiting)} aguardando espaço`:''}</li>`);
    }
    this.modal('Produção do reino',`<p class="modal-intro"><strong>${fmt.format(publicOrder)} pontos de ordem pública</strong><br>
      +${percent.format(bonusPercent)}% de arrecadação (+${fmt.format(bonusGold)} ouro por ciclo)</p>
      ${rows.length?`<ul class="help-content">${rows.join('')}</ul>`:
        '<p class="modal-intro">Nenhuma construção produz recursos neste reino.</p>'}`);
  }
  get foodStorageOpen() {
    return this.popup.open&&this.popup.classList.contains('food-storage');
  }
  showFoodStorage(state,barn) {
    this.modal('Estoque de alimentos',`<div class="building-upgrade">
      <h3>${buildingStyle(barn)}</h3>
      <p>Nível ${buildingLevel(barn)} · Capacidade deste celeiro de <strong>${fmt.format(barnCapacity(barn))}</strong></p>
      <div class="upgrade-effects">
        <div>${icon('wheat')}<span>Estoque do reino</span><strong id="food-stock"></strong></div>
        <div>${icon('store')}<span>Aguardando espaço</span><strong id="food-pending"></strong></div>
        <div>${icon('rotate-cw')}<span>Produção por ciclo</span><strong id="food-output"></strong></div>
      </div>
      <meter id="food-meter" aria-label="Capacidade utilizada" min="0"></meter>
    </div>`,'food-storage');
    this.updateFoodStorage(state);
  }
  updateFoodStorage(state) {
    const {capacity,stored,waiting}=foodStorage(state);
    this.popup.querySelector('#food-stock').textContent=`${fmt.format(stored)} / ${fmt.format(capacity)}`;
    this.popup.querySelector('#food-pending').textContent=fmt.format(waiting);
    this.popup.querySelector('#food-output').textContent=`+${fmt.format(economy(state).production?.food??0)}`;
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
      ${button('account',localProfile?'Minha conta':'Entrar ou criar conta','lock-keyhole','class="outlined"')}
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
      <dt>Exploração</dt><dd>Use WASD ou as setas. Arraste para olhar ou pressione J para capturar o mouse. Use E próximo a um portão.</dd>
      <dt>Construção</dt><dd>Escolha uma peça em Construir e clique ou toque em cada local livre para comprar e colocar uma cópia. Use Esc ou o botão X para sair. R gira a prévia, Shift + R gira no sentido contrário, as setas movem e Enter coloca.</dd>
      <dt>Edição</dt><dd>Selecione uma peça para ver as ações ao redor dela. Use Mover e clique ou toque em uma área livre. Delete exclui e Ctrl + Z desfaz. Mover e girar são gratuitos.</dd>
      <dt>Limpeza</dt><dd>Clique ou toque numa árvore natural ou pedra para removê-la. Para limpar um trecho, escolha Limpar área nas ações do obstáculo, marque o canto oposto e confirme. Se uma construção estiver bloqueada, use Limpar terreno na prévia.</dd>
      <dt>Modo linha</dt><dd>Escolha um caminho ou muralha, ative Linha e marque o início e o fim no terreno. A linha inteira é desfeita em uma ação.</dd>
      <dt>Celular</dt><dd>Arraste o cenário com um dedo. Use dois dedos para deslocar ou aproximar.</dd>
      </dl><div class="modal-actions">${button('free','Câmera livre','compass','class="outlined"')}${button('overview','Visão geral','crosshair','class="outlined"')}</div>`);
  }
  showVisit(guest,count=0) {
    this.visit.hidden=!guest;
    if(!guest)return;
    this.visit.innerHTML=`<div><strong>${escapeHTML(guest.name)}</strong><small>${guest.kind==='npc'?'NPC · ':''}Reino de ${escapeHTML(guest.alias)}${count?` · ${count} ${count===1?'visitante':'visitantes'}`:''}</small></div>${button('leave','Voltar ao meu reino','log-out','class="compact"')}`;
    refreshIcons();
  }
}


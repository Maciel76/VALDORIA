import '@fontsource-variable/crimson-pro/wght.css';
import '@fontsource-variable/dm-sans/wght.css';
import './styles.css';
import { catalogue } from '../core/catalog.js';
import { shopGroups,shopPosition,shopPreview } from '../ui/catalogue-layout.js';
import { icon } from '../ui/icons.js';
import { escapeHTML } from '../ui/html.js';
import { troopTypes } from '../core/troops.js';
import { buildingLevelCount,buildingLevels,defaultBuildingLevels,defaultEconomyRules,economyFields,isDecoration,
  MAX_FOOD_RATION,MAX_PUBLIC_ORDER,MIN_PUBLIC_ORDER,maxBuildingLevel,resources } from '../core/economy-rules.js';

const root=document.querySelector('#admin');
const api='/api/admin/valdoria/economy';
const defaults=defaultEconomyRules();
const fmt=new Intl.NumberFormat('pt-BR');
const globalGroups=[
  ['Início da partida',[['starterGold','Ouro do reino inicial'],['emptyGold','Ouro do terreno vazio']]],
  ['Arrecadação',[['harvestSeconds','Intervalo em segundos'],['residentGold','Ouro por morador'],['jobGold','Ouro por emprego ocupado']]],
  ['Ordem pública',[['publicOrderBonus','Bônus de arrecadação por 100 pontos (%)']]],
  ['Expansão territorial',[['lotCost','Preço do primeiro lote'],['lotIncrease','Acréscimo por lote'],['stripCost','Preço da primeira faixa'],['stripIncrease','Acréscimo por faixa']]]
];
const columns=[['cost','Ouro para construir ou melhorar',1e6],['homes','Moradores',10000],
  ['jobs','Empregos',10000],['gold','Ouro direto por ciclo',1e6],['quantity','Unidades por ciclo',1e6],
  ['publicOrder','Pontos de ordem pública',MAX_PUBLIC_ORDER,MIN_PUBLIC_ORDER]];
let token, data, draft;
const allPieces={id:'all',name:'Todas as peças',icon:'catalogue',sections:[]};
const groups=[...shopGroups,allPieces];
const categoryIcons=new Map(shopGroups.map(({id,icon})=>[id,icon]));
let tab='rules', type='hut', group='housing', subsection='all';
let filter='', dirty=false, busy=false;

async function request(method='GET',payload){
  const response=await fetch(api,{
    method,headers:{'Authorization':'Bearer '+token,...(payload?{'Content-Type':'application/json'}:{})},
    ...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(10000)
  });
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Economia indisponível.');
  return result;
}

function notice(message,error=false){
  const status=root.querySelector('#status');
  status.textContent=message;
  status.dataset.error=String(error);
}

function homeLink(){return `<a class="game-link" href="/">${icon('external-link')} Abrir jogo</a>`;}
function login(){
  root.innerHTML=`<main class="login"><img src="/crest.svg" alt="" width="54" height="54">
    <h1>Administração de Valdória</h1>
    <form id="login"><label for="token">Token administrativo</label>
      <input id="token" type="password" required autocomplete="off">
      <button class="primary">Entrar no painel</button>
    </form><p id="status" role="status" aria-live="polite"></p>${homeLink()}</main>`;
}
function render(){
  root.innerHTML=`<header class="header"><div class="header-identity">
    <a href="/admin/r/valdoria" class="brand"><img src="/crest.svg" alt="" width="39" height="39"><strong>Valdória</strong></a>
    <nav class="admin-nav" aria-label="Administração">
      <button type="button" data-tab="rules" ${tab==='rules'?'aria-current="page"':''}>${icon('coins')}<span>Reino e economia</span></button>
      <button type="button" data-tab="buildings" ${tab==='buildings'?'aria-current="page"':''}>${icon('catalogue')}<span>Construções e níveis</span></button>
    </nav></div>
    <div class="header-tools">${homeLink()}<button type="button" data-action="sign-out">${icon('log-out')} Sair</button></div></header>
    <main class="shell"><div class="toolbar"><div><h1>${tab==='rules'?'Reino e economia':'Construções e níveis'}</h1>
      <p class="revision">Revisão <strong id="revision">${fmt.format(data.revision)}</strong></p></div>
      <div class="actions"><button type="button" data-action="reload">${icon('rotate-cw')} Recarregar</button><button type="submit" class="primary" id="save" form="economy" ${dirty?'':'disabled'}>${icon('save')} Publicar no jogo</button></div></div>
      <p id="status" role="status" aria-live="polite">${dirty?'Alterações pendentes.':''}</p>
      <form id="economy">${tab==='rules'?globalView():buildingView()}</form>
    </main>`;
  if(tab==='buildings')refreshDirectory();
}

function foodRulesView(){
  const [,min,max]=economyFields.residentFood;
  return `<fieldset><legend>Consumo de alimentos</legend>
    <p class="hint">Unidades de alimento consumidas por pessoa a cada ciclo. Somente soldados treinados entram na conta.</p>
    <div class="form-grid">
      <label>Por morador<input name="residentFood" type="number" data-global min="${min}" max="${max}" step="1" value="${draft.residentFood}" required></label>
      ${troopTypes.map(({id,name,level})=>`<label>${name} (nível ${level})
        <input name="food-${id}" type="number" data-troop-food="${id}" min="0" max="${MAX_FOOD_RATION}" step="1" value="${draft.troopFood[id]}" required>
      </label>`).join('')}
    </div></fieldset>`;
}

function globalView(){
  return globalGroups.map(([title,fields],index)=>`<fieldset><legend>${title}</legend><div class="form-grid">
    ${fields.map(([key,label])=>{
      const [,min,max,step=1]=economyFields[key];
      return `<label>${label}<input type="number" name="${key}" data-global min="${min}" max="${max}" step="${step}" value="${draft[key]}" required></label>`;
    }).join('')}
    ${index===0?`<label class="checkbox"><input type="checkbox" name="starterWall" data-global ${draft.starterWall?'checked':''}> Incluir muralha no reino inicial</label>`:''}
    </div>${title==='Ordem pública'?'<p class="hint">O efeito da ordem pública se aplica à produção e à arrecadação de ouro. Ambas zeram a partir de −100%. Cada grupo completo de 100 pontos de saldo positivo concede o bônus adicional configurado sobre a arrecadação base.</p>':''}</fieldset>`).join('')+foodRulesView();
}

const rowsFor=()=>buildingLevels(type,draft);
const searchText=value=>value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu,'');
function buildingChoices(){
  const query=searchText(filter.trim());
  return Object.values(catalogue).filter(item=>{
    const position=shopPosition(item);
    return (group==='all'||position?.group===group&&(subsection==='all'||position.section===subsection))&&
      (searchText(item.name).includes(query)||item.id.toLowerCase().includes(query));
  });
}
function categoryView(){
  return groups.map(entry=>`<button type="button" data-category="${entry.id}" aria-pressed="${entry.id===group}" aria-controls="building-list">
    ${icon(entry.icon)}<span>${entry.name}</span></button>`).join('');
}
function subsectionView(selectedGroup){
  if(!selectedGroup.sections.length)return '';
  return [{id:'all',name:'Todas'},...selectedGroup.sections].map(entry=>
    `<button type="button" data-subcategory="${entry.id}" aria-pressed="${entry.id===subsection}" aria-controls="building-list">${entry.name}</button>`).join('');
}
function buildingList(items){
  return items.map(item=>`<button class="building-card" type="button" data-building="${item.id}" aria-pressed="${item.id===type}" aria-controls="levels">
    <span class="building-figure">${icon(categoryIcons.get(shopPosition(item)?.group)??allPieces.icon)}<img data-model="${shopPreview(item.id)}" alt=""></span>
    <span class="building-copy"><strong>${escapeHTML(item.name)}</strong><small>${levelCountLabel(item.id)}</small></span>
    </button>`).join('')||'<p class="empty">Nenhuma construção encontrada.</p>';
}
function levelCountLabel(id){
  const count=buildingLevelCount(id,draft);
  return `${count} ${count===1?'nível':'níveis'}`;
}
function buildingView(){
  return `<div class="ledger">
    <nav class="category-menu" aria-label="Categorias do catálogo">${categoryView()}</nav>
    <section class="directory" aria-labelledby="category-title">
      <div class="directory-heading"><h2 id="category-title"></h2><span id="building-total"></span></div>
      <label class="building-search">Buscar construção<input id="filter" type="search" value="${escapeHTML(filter)}" placeholder="Nome ou identificador da peça"></label>
      <nav id="subcategories" class="subcategory-menu" aria-label="Subcategorias do catálogo"></nav>
      <div id="building-list" class="building-list"></div>
    </section>
    <section id="levels" class="levels" aria-label="Edição por nível">${levelsView()}</section>
  </div>`;
}
function refreshBuildingList(){
  const items=buildingChoices();
  const list=root.querySelector('#building-list');
  root.querySelector('#building-total').textContent=`${items.length} ${items.length===1?'peça':'peças'}`;
  list.innerHTML=buildingList(items);
  list.scrollTop=0;
  if(items.length)import('../ui/previews.js').then(({fillThumbnails})=>{
    if(list.isConnected)fillThumbnails(list);
  }).catch(()=>{ /* Os ícones ficam visíveis se as miniaturas estiverem indisponíveis. */ });
}
function refreshDirectory(){
  const selectedGroup=groups.find(entry=>entry.id===group);
  root.querySelector('#category-title').textContent=selectedGroup.name;
  root.querySelectorAll('[data-category]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.category===group));
  root.querySelector('#subcategories').innerHTML=subsectionView(selectedGroup);
  refreshBuildingList();
}
function levelRemoval(){
  const count=draft.buildings[type]?.length??0;
  const enabled=count>defaultBuildingLevels(type).length;
  const label=count>buildingLevelCount(type,defaults)?'Remover último nível':
    enabled?`Restaurar nível ${count}`:'Restaurar nível';
  return {enabled,label};
}
const levelFields=()=>type==='villageWall'?columns.filter(([key])=>key!=='cost'):
  isDecoration(type)?columns.filter(([key])=>key==='cost'||key==='publicOrder'):columns;
function levelsView(){
  const levels=rowsFor();
  const decoration=isDecoration(type);
  const fields=levelFields();
  const {enabled,label}=levelRemoval();
  return `<div class="level-header"><h2 tabindex="-1">${escapeHTML(catalogue[type].name)}</h2>
    <div class="actions">${levels.length>1?`<button type="button" data-action="double-levels" title="Preenche os níveis seguintes com o dobro do nível anterior">${icon('layers')} Dobrar valores por nível</button>`:''}<button type="button" data-action="remove-level" ${enabled?'':'disabled'}>${label}</button>
    <button type="button" data-action="add-level" ${levels.length>=maxBuildingLevel(type)?'disabled':''}>Adicionar nível</button></div></div>
    <p class="hint" id="progression-status" role="status" hidden></p>
    <p class="hint" id="public-order-hint">Em cada nível, valores positivos aumentam a ordem pública, valores negativos diminuem e zero é neutro. Cada peça contribui com os pontos do nível atual.</p>
    <p class="hint">${decoration?'As decorações contribuem apenas com ordem pública.':'O ouro direto e os recursos são arrecadados a cada ciclo.'} ${type==='villageWall'?'O preço da muralha é calculado pelo número de trechos e pelo custo da Paliçada no nível correspondente.':'O custo do nível 1 é o preço da loja.'}</p>
    ${levels.map((level,index)=>`<fieldset><legend>Nível ${index+1}</legend><div class="form-grid">
      ${fields.map(([key,label,max,min=0])=>`<label>${label}<input type="number" min="${min}" max="${max}" step="1"
        data-level="${index}" data-field="${key}" value="${level[key]}" ${key==='publicOrder'?'aria-describedby="public-order-hint"':''} ${key==='quantity'&&!level.resource?'disabled':''} required>
        ${index>0&&['homes','jobs','gold','publicOrder'].includes(key)?`<small data-delta="${index}-${key}">${delta(level[key]-levels[index-1][key])}</small>`:''}</label>`).join('')}
      ${decoration?'':`<label>Recurso produzido<select data-level="${index}" data-field="resource"><option value="">Nenhum</option>
      ${Object.entries(resources).map(([id,label])=>`<option value="${id}" ${id===level.resource?'selected':''}>${label}</option>`).join('')}</select></label>`}</div>
      ${index<levels.length-1?`<div class="order-actions">
        <button type="button" data-action="double-order" data-start-level="${index}">${icon('layers')} Dobrar ordem pública daqui em diante</button>
        <small id="order-progression-${index}" role="status" hidden></small>
      </div>`:''}</fieldset>`).join('')}`;
}
function delta(value){
  return `${value>0?'+':''}${fmt.format(value)} em relação ao nível anterior`;
}
function markDirty(){
  dirty=true;
  root.querySelector('#save').disabled=false;
  notice('Alterações pendentes.');
}
function validDraft(){
  const fields=root.querySelectorAll('input[type=number]');
  return [...fields].every(field=>field.validity.valid);
}
function refreshEditor(){
  root.querySelector('#levels').innerHTML=levelsView();
  root.querySelectorAll('[data-building]').forEach(button=>{
    const selected=button.dataset.building===type;
    button.setAttribute('aria-pressed',selected);
    if(selected)button.querySelector('small').textContent=levelCountLabel(type);
  });
}
function doubleLevelValues(start=0,orderOnly=false){
  const levels=rowsFor();
  const base=levels[start];
  if(!base||start>=levels.length-1)return;
  const inputs=orderOnly?`input[data-level="${start}"][data-field="publicOrder"]`:'input[data-level="0"]';
  const invalid=root.querySelector(inputs+':invalid');
  if(invalid){
    invalid.reportValidity();
    return;
  }
  const fields=orderOnly?levelFields().filter(([key])=>key==='publicOrder'):levelFields();
  let limited=false;
  draft.buildings[type]=levels.map((current,index)=>{
    if(index<=start)return current;
    const level={...(orderOnly?current:base)};
    for(const [key,,max,min=0] of fields){
      const doubled=base[key]*2**(index-start);
      level[key]=Math.max(min,Math.min(max,doubled));
      limited||=level[key]!==doubled;
    }
    return level;
  });
  const editor=root.querySelector('#levels');
  const position=editor.scrollTop;
  refreshEditor();
  editor.scrollTop=position;
  markDirty();
  const status=root.querySelector(orderOnly?`#order-progression-${start}`:'#progression-status');
  status.hidden=false;
  status.textContent=limited
    ?'Níveis seguintes preenchidos. Alguns valores chegaram ao limite permitido pelo campo.'
    :orderOnly?`Ordem pública preenchida do nível ${start+2} ao ${levels.length}.`:'Níveis seguintes preenchidos a partir do nível 1.';
  const button=orderOnly?`[data-action="double-order"][data-start-level="${start}"]`:'[data-action="double-levels"]';
  root.querySelector(button).focus({preventScroll:true});
}
function useSnapshot(snapshot){
  data=snapshot;
  draft=structuredClone(data.rules);
  dirty=false;
}
root.addEventListener('input',event=>{
  const field=event.target;
  if(field.id==='filter'){
    filter=field.value;
    refreshBuildingList();
  }
  if(field.hasAttribute('data-global')){
    draft[field.name]=field.type==='checkbox'?field.checked:field.valueAsNumber;
    markDirty();
  }
  if(field.hasAttribute('data-troop-food')){
    draft.troopFood[field.dataset.troopFood]=field.valueAsNumber;
    markDirty();
  }
  if(field.hasAttribute('data-level')){
    const index=Number(field.dataset.level),key=field.dataset.field;
    const levels=rowsFor();
    const rows=draft.buildings[type]??=[];
    const requiredCount=Math.max(index+1,defaultBuildingLevels(type).length);
    rows.push(...levels.slice(rows.length,requiredCount));
    const row=rows[index];
    row[key]=field.type==='number'?field.valueAsNumber:field.value;
    levels[index]=row;
    if(key==='resource'){
      const quantity=root.querySelector(`[data-level="${field.dataset.level}"][data-field="quantity"]`);
      quantity.disabled=!field.value;
      if(!field.value){ row.quantity=0; quantity.value='0'; }
    }
    for(const next of [index,index+1]){
      const label=root.querySelector(`[data-delta="${next}-${key}"]`);
      if(label)label.textContent=delta(levels[next][key]-levels[next-1][key]);
    }
    const remove=root.querySelector('[data-action="remove-level"]');
    const removal=levelRemoval();
    remove.disabled=!removal.enabled;
    remove.textContent=removal.label;
    markDirty();
  }
});
root.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button||busy||!data)return;
  if(button.dataset.tab&&validDraft()){
    tab=button.dataset.tab;
    render();
  }
  if(button.dataset.category&&button.dataset.category!==group&&validDraft()){
    group=button.dataset.category;
    subsection='all';
    refreshDirectory();
  }
  if(button.dataset.subcategory&&button.dataset.subcategory!==subsection&&validDraft()){
    subsection=button.dataset.subcategory;
    root.querySelectorAll('[data-subcategory]').forEach(option=>option.setAttribute('aria-pressed',option===button));
    refreshBuildingList();
  }
  if(button.dataset.building&&validDraft()){
    const editor=root.querySelector('#levels');
    if(button.dataset.building!==type){
      type=button.dataset.building;
      refreshEditor();
      editor.scrollTop=0;
    }
    if(matchMedia('(max-width: 660px)').matches){
      editor.querySelector('h2').focus({preventScroll:true});
      editor.scrollIntoView({block:'start'});
    }
  }
  if(button.dataset.action==='double-levels')doubleLevelValues();
  if(button.dataset.action==='double-order')doubleLevelValues(Number(button.dataset.startLevel),true);
  if(button.dataset.action==='add-level'&&validDraft()){
    const levels=rowsFor();
    if(levels.length>=maxBuildingLevel(type))return;
    draft.buildings[type]=[...levels,{...levels.at(-1)}];
    refreshEditor();
    markDirty();
  }
  if(button.dataset.action==='remove-level'){
    const levels=draft.buildings[type];
    if(!levels||levels.length<=defaultBuildingLevels(type).length)return;
    levels.pop();
    refreshEditor();
    markDirty();
  }
  if(button.dataset.action==='sign-out'){
    if(dirty&&!window.confirm('Sair sem publicar as alterações?'))return;
    token=data=draft=null;
    dirty=false;
    login();
  }
  if(button.dataset.action==='reload'){
    if(dirty&&!window.confirm('Descartar as alterações pendentes e recarregar?'))return;
    busy=true;
    try{useSnapshot(await request());render();notice('Regras recarregadas.');}
    catch(error){notice(error.message,true);}
    finally{busy=false;}
  }
});
root.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy)return;
  busy=true;
  const form=event.target;
  const button=event.submitter;
  if(button)button.disabled=true;
  try{
    if(form.id==='login'){
      token=form.querySelector('#token').value;
      useSnapshot(await request());
      render();
    }else if(form.id==='economy'&&dirty){
      form.inert=true;
      useSnapshot(await request('PUT',{revision:data.revision,rules:draft}));
      render();
      notice('Regras publicadas no jogo.');
    }
  }catch(error){notice(error.message,true);}
  finally{
    form.inert=false;
    if(button&&button.isConnected)button.disabled=false;
    busy=false;
  }
});
login();

import { buildingLevel } from './building-levels.js';

import { troopTypes } from './troops.js';
export { troopRanges,troopTypes } from './troops.js';

const units=new Map(troopTypes.map(troop=>[troop.id,troop]));
const orderLimit=20;
const armyLimit=100000;
export const getTroop = id => units.get(id);
export const countTroops = state => Object.values(state.army?.reserve??{}).reduce((count,value)=>count+value,0);
export const armyPower = state => Object.entries(state.army?.reserve??{})
  .reduce((total,[id,amount])=>total+getTroop(id).power*amount,0);
export const hasTraining = (state,id) => Boolean(state.army?.orders.some(order=>order.barracks===id));

export function completeTraining(state,now=Date.now()) {
  const {army}=state;
  if(!army?.orders.some(order=>order.readyAt<=now))return false;
  const orders=[];
  for(const order of army.orders){
    if(order.readyAt>now)orders.push(order);
    else army.reserve[order.unit]=(army.reserve[order.unit]??0)+order.amount;
  }
  army.orders=orders;
  return true;
}

export function trainTroop(state,barracksId,unitId,amount,now=Date.now()) {
  const barracks=state.objects.find(object=>object.type==='barracks'&&object.id===barracksId);
  const unit=getTroop(unitId);
  if(!barracks||!unit)return 'Selecione uma unidade no quartel.';
  if(buildingLevel(barracks)<unit.level)return `Disponível no quartel de nível ${unit.level}.`;
  if(!Number.isInteger(amount)||amount<1||amount>orderLimit)return 'Escolha entre 1 e 20 soldados.';
  const army=state.army??{reserve:{},orders:[]};
  if(army.orders.length>=orderLimit)return 'A fila de treinamento está cheia.';
  const total=countTroops(state)+army.orders.reduce((n,order)=>n+order.amount,0);
  if(total+amount>armyLimit)return 'Limite de tropas atingido.';
  const cost=unit.cost*amount;
  if(state.gold<cost)return 'Moedas insuficientes.';
  const start=army.orders.filter(order=>order.barracks===barracksId).reduce((t,order)=>Math.max(t,order.readyAt),now);
  state.gold-=cost;
  army.orders.push({barracks:barracksId,unit:unit.id,amount,readyAt:start+unit.seconds*amount*1000});
  state.army=army;
  return '';
}

export function validatedArmy(value,objects) {
  if(!value||typeof value.reserve!=='object'||!value.reserve||Array.isArray(value.reserve)||
    !Array.isArray(value.orders)||value.orders.length>orderLimit)return null;
  const reserve={};
  let count=0;
  for(const [id,amount] of Object.entries(value.reserve)){
    if(!getTroop(id)||!Number.isInteger(amount)||amount<1||amount>armyLimit)return null;
    reserve[id]=amount;
    count+=amount;
  }
  const barracks=new Set(objects.filter(object=>object.type==='barracks').map(object=>object.id));
  const lastEnd=new Map();
  const orders=[];
  for(const order of value.orders){
    if(!order)return null;
    const {barracks:id,unit,amount,readyAt}=order;
    const details=getTroop(unit);
    if(!details||!barracks.has(id)||!Number.isInteger(amount)||amount<1||amount>orderLimit||
      !Number.isSafeInteger(readyAt)||readyAt<0||readyAt-amount*details.seconds*1000<(lastEnd.get(id)??0))return null;
    lastEnd.set(id,readyAt);
    count+=amount;
    orders.push({barracks:id,unit,amount,readyAt});
  }
  return count<=armyLimit?{reserve,orders}:null;
}

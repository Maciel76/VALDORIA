const BASE_CAPACITY=250;

export const barnCapacity = object => object.type==='barn' ? BASE_CAPACITY*2**((object.level??1)-1) : 0;
export const foodCapacity = objects => objects.reduce((total,object)=>total+barnCapacity(object),0);

export function foodStorage(state) {
  const capacity=foodCapacity(state.objects);
  const stock=state.resources?.food??0;
  return {capacity,stored:Math.min(capacity,stock),waiting:(state.foodPending??0)+Math.max(0,stock-capacity)};
}

export function storeFood(state,amount=0) {
  const previous=state.resources?.food??0;
  const backlog=state.foodPending??0;
  if(!previous&&!backlog&&!amount)return;
  const total=Math.min(Number.MAX_SAFE_INTEGER,previous+backlog+amount);
  const stored=Math.min(total,foodCapacity(state.objects));
  if(stored)(state.resources??={}).food=stored;
  else if(state.resources)delete state.resources.food;
  if(total>stored)state.foodPending=total-stored;
  else delete state.foodPending;
}

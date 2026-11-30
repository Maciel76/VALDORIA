const BASE_CAPACITY=250;

export const barnCapacity = object => object.type==='barn' ? BASE_CAPACITY*2**((object.level??1)-1) : 0;
export const foodCapacity = objects => objects.reduce((total,object)=>total+barnCapacity(object),0);

export function foodStorage(state) {
  const capacity=foodCapacity(state.objects);
  const stock=state.resources?.food??0;
  return {capacity,stored:Math.min(capacity,stock),waiting:(state.foodPending??0)+Math.max(0,stock-capacity)};
}

export function foodCycle(state,homes,potential,rules,storage=foodStorage(state)){
  const residents=homes*rules.residentFood;
  const soldiers=Object.entries(state.army?.reserve??{})
    .reduce((total,[unit,count])=>total+count*rules.troopFood[unit],0);
  const demand=residents+soldiers;
  const available=storage.stored+storage.waiting;
  const space=storage.capacity?Math.max(0,storage.capacity-available+demand):0;
  const produced=Math.min(potential,space);
  return {residents,soldiers,demand,produced,shortage:Math.max(0,demand-available-produced)};
}

export function adjustPopulationForFood(state,housingCapacity,homes,food,potential,rules,capacity){
  let vacancies=Math.min(housingCapacity,state.residentVacancies??0);
  if(food.shortage){
    if(state.foodShortage){
      // Residents eat first. Limit losses so one lean cycle does not empty a kingdom.
      const unfedResidents=Math.max(0,food.shortage-food.soldiers);
      if(unfedResidents){
        vacancies+=Math.min(Math.ceil(homes/10),Math.ceil(unfedResidents/rules.residentFood));
      }
      let unfedSoldiers=Math.min(food.shortage,food.soldiers);
      const reserve=state.army?.reserve??{};
      const troops=Object.entries(reserve).filter(([id])=>rules.troopFood[id]>0)
        .sort(([a],[b])=>rules.troopFood[b]-rules.troopFood[a]);
      let departures=Math.ceil(troops.reduce((count,[,amount])=>count+amount,0)/10);
      for(const [id,amount] of troops){
        if(!unfedSoldiers||!departures)break;
        const ration=rules.troopFood[id];
        const desertions=Math.min(amount,departures,Math.ceil(unfedSoldiers/ration));
        if(desertions===amount)delete reserve[id];
        else reserve[id]-=desertions;
        unfedSoldiers=Math.max(0,unfedSoldiers-desertions*ration);
        departures-=desertions;
      }
    }
    state.foodShortage=true;
  }else{
    delete state.foodShortage;
    const surplus=capacity?Math.max(0,potential-food.demand):0;
    const sustainable=rules.residentFood?Math.floor(surplus/rules.residentFood):vacancies;
    vacancies-=Math.min(vacancies,sustainable,Math.ceil(housingCapacity/10));
  }
  if(vacancies)state.residentVacancies=vacancies;
  else delete state.residentVacancies;
}

export function storeFood(state,amount=0) {
  const previous=state.resources?.food??0;
  const backlog=state.foodPending??0;
  if(!previous&&!backlog&&!amount)return;
  const total=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,previous+backlog+amount));
  const stored=Math.min(total,foodCapacity(state.objects));
  if(stored)(state.resources??={}).food=stored;
  else if(state.resources)delete state.resources.food;
  if(total>stored)state.foodPending=total-stored;
  else delete state.foodPending;
}

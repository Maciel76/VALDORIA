export const troopRanges={melee:'Corpo a corpo',medium:'Média distância',long:'Longa distância'};
export const troopTypes=[
  ['recruit','Recruta da vila','melee',12,7,32,5],
  ['slinger','Fundibulário','medium',17,9,45,6],
  ['archer','Arqueiro do vale','long',23,11,65,8],
  ['spearman','Lanceiro','melee',27,19,92,10],
  ['crossbow','Besteiro','medium',36,22,125,12],
  ['bow-guard','Arqueiro veterano','long',43,27,165,14],
  ['sword-guard','Espadachim da guarda','melee',49,39,220,16],
  ['royal-crossbow','Besteiro da coroa','medium',62,43,290,19],
  ['royal-archer','Arqueiro real','long',73,49,380,22],
  ['imperial-guard','Guardião Imperial','melee',86,70,490,25],
].map(([id,name,range,power,defense,cost,seconds],i)=>({id,name,range,power,defense,cost,seconds,level:i+1}));

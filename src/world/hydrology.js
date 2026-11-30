export const riverX = (z,seed)=>59+Math.sin(z/62+seed%11*.15)*16+Math.sin(z/22)*3.8;
export const riverWidth = z=>13.1+2*Math.cos(z/33);
export const riverSurfaceWidth = z=>riverWidth(z)*.54;
export const waterLevel=-1.05;
export const waterShoreline=.85;

const inlet=[[null,-126],[74,-120],[89,-109],[103,-96],[116,-82]];
const outlet=[[121,-37],[109,-27],[96,-12],[86,-3],[null,7]];
const channelWidth=3.6;
export const lakeCenter={x:125,z:-63};
export const lakeIntake={x:82,z:-114.13};

export const westLakeCenter={x:-76,z:128};
export const westLakeSurfaceBounds={minX:-136,maxX:-18,minZ:76,maxZ:176};

export function westLakeDistance(x,z){
  if(x<-155||x>4||z<57||z>198)return Infinity;
  const along=(z-westLakeCenter.z)/43;
  const bend=18*along-10*along*along;
  const across=(x-westLakeCenter.x-bend)/(47-4*Math.max(-1,Math.min(1,along)));
  const shore=1.25*Math.sin(x*.17+z*.12)+.7*Math.cos(z*.25-x*.08);
  return (Math.hypot(across,along)-1)*43+shore;
}
const resolveX=(x,z,seed)=>x??riverX(z,seed);
export const lakeChannels=seed=>[inlet,outlet].map(path=>path.map(([x,z])=>[resolveX(x,z,seed),z]));

function channelDistance(x,z,points,seed){
  let distance=Infinity;
  for(let i=1;i<points.length;i++){
    const [from,az]=points[i-1],[to,bz]=points[i];
    const ax=resolveX(from,az,seed), bx=resolveX(to,bz,seed);
    const dx=bx-ax,dz=bz-az;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
    distance=Math.min(distance,Math.hypot(x-ax-t*dx,z-az-t*dz));
  }
  return distance-channelWidth;
}

// Negative in the two lakes, the connecting channels or the river.
export function waterDistance(x,z,seed){
  const river=Math.abs(x-riverX(z,seed))-riverWidth(z)*.47;
  if(x<28)return Math.min(river,westLakeDistance(x,z));
  if(x>174||z<-141||z>20)return river;
  const dx=x-lakeCenter.x,dz=z-lakeCenter.z;
  const lake=(Math.hypot((dx+.19*dz)/35,(dz-.13*dx)/30)-1)*30
    +1.35*Math.sin(x*.18+z*.11)+.75*Math.sin(z*.29);
  const channel=z<-76 ? channelDistance(x,z,inlet,seed)
    : z>-43 ? channelDistance(x,z,outlet,seed) : Infinity;
  return Math.min(river,lake,channel);
}

export const inWater=(x,z,seed)=>waterDistance(x,z,seed)<0;
export const waterSurface=(x,z,seed)=>waterDistance(x,z,seed)<waterShoreline;

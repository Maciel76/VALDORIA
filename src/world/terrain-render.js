import { onVillagePerimeter } from './perimeter.js';
import * as THREE from 'three';
import { BAND,terrainBounds,inWater,insideTerritory,outsideOriginalTerritory,terrainHeight,landscapeCell,
  ownedLandscapeCell,random,waterDistance,waterSurface,waterLevel,terrainBaseLevel,terrainCellSize,
  landscapeCellKey,sceneryBands,sceneryFade,sceneryHeight,sceneryWaterDistance } from './terrain-data.js';
import { group,cyl,ball } from '../models/kit.js';
import { lotAt,lotRectangle,ownsLot,usesLots } from './lots.js';
import { lakeChannels,lakeCenter,westLakeSurfaceBounds } from './hydrology.js';

const dummy=new THREE.Object3D(), color=new THREE.Color();
export const turf=new THREE.MeshStandardMaterial({name:'grama do terreno',vertexColors:true,roughness:1});
const plain=new THREE.MeshStandardMaterial({color:'#587846',roughness:1});
const evergreen=new THREE.MeshStandardMaterial({color:'white',roughness:1});
const moss=['#6c9045','#79994e','#88a056','#5f8544','#7f9b52','#668b4a'].map(value=>new THREE.Color(value));
const leaves=['#3d6744','#47734b','#5c7e46','#698349','#36593b','#4b7042'];
const dry=new THREE.Color('#ad9b70'), riverBed = new THREE.Color('#8c8264');
const turfSamples=Array.from({length:3},()=>new THREE.Color());
const plantShape=group();
const trunk=cyl(plantShape,'timber',0,0,0,1,1,.72,7);
const conifer=cyl(plantShape,'pine',0,0,0,1,1,.035,8);
const broadleaf=ball(plantShape,'leaf',0,0,0,1,1,1,1);
const stone=ball(plantShape,'stone',0,0,0,1,1,1);

function turfVertexColor(x,z,seed,target) {
  const variation=Math.sin(x*.075+z*.082)*.49+Math.sin(x*.26-z*.35)*.24+Math.cos(z*.62+x*.55)*.23;
  target.copy(moss[Math.max(0,Math.min(5,Math.floor((variation+1)*3)))]);
  const distance=waterDistance(x,z,seed);
  if(distance<6)target.lerp(dry,Math.min(.85,(6-distance)/9));
  if(inWater(x,z,seed))target.lerp(riverBed,.78);
}

export function turfColorAt(x,z,seed,target) {
  const step=terrainCellSize;
  const x0=Math.floor(x/step)*step,z0=Math.floor(z/step)*step;
  const u=(x-x0)/step,v=(z-z0)/step;
  const [corner,east,south]=turfSamples;
  turfVertexColor(x0+step,z0,seed,east);
  turfVertexColor(x0,z0+step,seed,south);
  if(u+v<=1){
    turfVertexColor(x0,z0,seed,corner);
    return target.copy(corner).multiplyScalar(1-u-v)
      .add(east.multiplyScalar(u)).add(south.multiplyScalar(v));
  }
  turfVertexColor(x0+step,z0+step,seed,corner);
  return target.copy(corner).multiplyScalar(u+v-1)
    .add(east.multiplyScalar(1-v)).add(south.multiplyScalar(1-u));
}

function vegetationAtEdge(point,edge) {
  const x=THREE.MathUtils.clamp(point.x,edge.minX,edge.maxX);
  const z=THREE.MathUtils.clamp(point.z,edge.minZ,edge.maxZ);
  return !outsideOriginalTerritory(x,z) || Math.hypot(x-point.x,z-point.z)>3.5*point.size;
}

function markingHeight(x,z,seed,territory) {
  const ground=terrainHeight(x,z,seed,territory);
  const water=waterSurface(x,z,seed)?waterLevel:terrainBaseLevel;
  return Math.max(ground,water)+.28;
}

function outline(edge,seed,territory,color,opacity) {
  const points=[];
  const {minX,maxX,minZ,maxZ}=edge;
  const corners=[[minX,minZ],[maxX,minZ],[maxX,maxZ],[minX,maxZ],[minX,minZ]];
  for(let i=0;i<4;i++){
    const [x,z]=corners[i],[nextX,nextZ]=corners[i+1];
    const steps=Math.ceil(Math.hypot(nextX-x,nextZ-z)/terrainCellSize);
    for(let j=0;j<steps;j++){
      const px=x+(nextX-x)*j/steps,pz=z+(nextZ-z)*j/steps;
      points.push(new THREE.Vector3(px,markingHeight(px,pz,seed,territory),pz));
    }
  }
  const material=new THREE.LineBasicMaterial({color,transparent:true,opacity,depthTest:false,
    depthWrite:false,fog:false,toneMapped:false});
  const line=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),material);
  line.renderOrder=4;
  return line;
}

function patch(cx,cz,seed,territory,edge) {
  const size=BAND,n=size/terrainCellSize;
  const g=new THREE.PlaneGeometry(size,size,n,n);
  g.rotateX(-Math.PI/2);
  g.translate((cx+.5)*size,0,(cz+.5)*size);
  const positions=g.attributes.position, colors=new Float32Array(positions.count*3);
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i);
    const fade=sceneryFade(x,z,edge);
    positions.setY(i,sceneryHeight(x,z,seed,territory,edge,fade));
    turfVertexColor(x,z,seed,color);
    color.lerp(plain.color,fade);
    color.toArray(colors,i*3);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  const land=new THREE.Mesh(g,turf);
  land.receiveShadow=true;
  return land;
}
function instances(scene, prototype, placements, {shadow=true}={}) {
  if(!placements.length)return;
  const result=new THREE.InstancedMesh(prototype.geometry,evergreen,placements.length);
  placements.forEach((point,i)=>{
    dummy.position.set(point.x,point.y,point.z);
    dummy.rotation.set(point.pitch||0,point.yaw||0,point.roll||0);
    dummy.scale.set(point.sx,point.sy,point.sz);
    dummy.updateMatrix();
    result.setMatrixAt(i,dummy.matrix);
    result.setColorAt(i,color.set(point.color));
  });
  result.castShadow=shadow;result.receiveShadow=true;
  result.computeBoundingSphere();
  scene.add(result);
  return result;
}

function plantRegion(container,plants,seed,territory,detailSeed,removedLandscape,owned,distantEdge) {
  for(const mesh of container.children)mesh.dispose();
  container.clear();
  const trunks=[],pines=[],oaks=[],stones=[];
  const visible=[];
  const rng=random(detailSeed);
  for(const p of plants){
    const detail=rng();
    if(owned&&removedLandscape.has(p.id))continue;
    visible.push(p);
    const y=distantEdge?sceneryHeight(p.x,p.z,seed,territory,distantEdge):terrainHeight(p.x,p.z,seed,territory),s=p.size;
    if(p.type==='rock'){
      stones.push({...p,y:y+.22*s,sx:.93*s,sy:s*.62,sz:s*.75,color:detail>.65?'#908d77':'#777c6b'});
      continue;
    }
    const tint=leaves[Math.floor(detail*leaves.length)];
    trunks.push({...p,y:y+1.75*s,sx:.32*s,sy:3.8*s,sz:.32*s,color:'#735038'});
    if(p.type==='pine'){
      for(let j=0;j<3;j++) pines.push({...p,y:y+(2.8+j*1.23)*s,sx:(2.05-j*.45)*s,sy:3.1*s,sz:(2.05-j*.45)*s,color:j===1&&detail>.3?'#63814d':tint});
    } else {
      for(let j=0;j<5;j++){
        const a=j*Math.PI*.6;
        oaks.push({...p,x:p.x+Math.cos(a)*j*.37*s,z:p.z+Math.sin(a)*j*.38*s,y:y+(5.35-.25*j)*s,
          sx:(2.17-j*.18)*s,sy:(1.72-j*.14)*s,sz:(2.01-j*.15)*s,color:j===3?'#799251':tint});
      }
    }
  }
  const obstacleMeshes=[];
  for(const [prototype,placements] of [[trunk,trunks],[conifer,pines],[broadleaf,oaks],[stone,stones]]){
    const mesh=instances(container,prototype,placements,{shadow:!distantEdge});
    if(mesh&&owned){
      mesh.userData.obstacleIds=placements.map(p=>p.id);
      obstacleMeshes.push(mesh);
    }
  }
  container.updateMatrixWorld(true);
  return {visible,obstacleMeshes};
}
const waterMaterial = new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.29,metalness:.08,
  transparent:true,depthWrite:false,side:THREE.DoubleSide});
const streamClock={value:0};
waterMaterial.onBeforeCompile=shader=>{
  shader.uniforms.streamClock=streamClock;
  shader.uniforms.shallowWater={value:new THREE.Color('#7db69d')};
  shader.uniforms.deepWater={value:new THREE.Color('#286b75')};
  shader.uniforms.waterGlint={value:new THREE.Color('#c2e0d3')};
  const varyings='varying vec3 streamPosition; varying vec2 streamShape; uniform float streamClock;\n';
  shader.vertexShader='attribute vec2 waterShape;\n'+varyings+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    streamShape=waterShape;
    float openWater=smoothstep(.25,1.7,waterShape.y);
    transformed.y+=sin(position.z*.81+position.x*.35-streamClock*1.3)*.023*openWater;
    streamPosition=(modelMatrix*vec4(transformed,1.0)).xyz;
  `);
  shader.fragmentShader=`${varyings}uniform vec3 shallowWater, deepWater, waterGlint;\n`+shader.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 point=streamPosition.xz;
      float along=point.y*1.38-.9*streamClock+.74*sin(point.x*.69+point.y*.21);
      float crossWave=point.x*1.24-point.y*.88+streamClock*.68;
      float depthBlend=smoothstep(.07,2.35,streamShape.x);
      float fresnel=pow(1.0-clamp(normalize(cameraPosition-streamPosition).y,0.0,1.0),3.0);
      float streak=pow(max(0.0,sin(along)),7.0)*(.45+.55*sin(crossWave*.49));
      float shoreline=(1.0-smoothstep(.10,.63,streamShape.y))
        *smoothstep(.35,.95,sin(point.x*.93+point.y*.65+sin(along)*.64));
      vec3 tint=mix(shallowWater,deepWater,depthBlend);
      diffuseColor.rgb=mix(tint*(.97+.042*sin(along)+.028*sin(crossWave)),waterGlint,
        .22*fresnel+.14*streak+.29*shoreline);
      diffuseColor.a=mix(.55,.94,depthBlend)+.04*fresnel;
    `)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 ripple=vec3(.058*cos(crossWave)+.021*sin(along),0.0,.071*cos(along)-.039*cos(crossWave));
      normal=normalize(normal+mat3(viewMatrix)*ripple);
    `);
};
// Clip the water plane to the same shoreline used by terrain and movement.
function waterways(scene,edge,seed,territory) {
  const positions=[],shapes=[];
  const triangle=(a,b,c)=>{
    const corners=[a,b,c],polygon=[];
    for(let i=0;i<3;i++){
      const from=corners[i],to=corners[(i+1)%3];
      if(from.d<=0)polygon.push(from);
      if((from.d<=0)===(to.d<=0))continue;
      const t=from.d/(from.d-to.d);
      polygon.push({x:from.x+(to.x-from.x)*t,z:from.z+(to.z-from.z)*t,d:0});
    }
    for(let i=1;i+1<polygon.length;i++){
      for(const p of [polygon[0],polygon[i],polygon[i+1]]){
        positions.push(p.x,waterLevel,p.z);
        p.depth??=Math.max(0,waterLevel-sceneryHeight(p.x,p.z,seed,territory,edge));
        shapes.push(p.depth,-p.d);
      }
    }
  };
  const meshWater=({minX,maxX,minZ,maxZ})=>{
    const row=z=>Array.from({length:(maxX-minX)/2+1},(_,i)=>{
      const x=minX+i*2;
      return {x,z,d:sceneryWaterDistance(x,z,seed,edge)};
    });
    let previous=row(minZ);
    for(let z=minZ+2;z<=maxZ;z+=2){
      const current=row(z);
      for(let i=1;i<current.length;i++){
        const a=previous[i-1],b=previous[i],c=current[i-1],d=current[i];
        if(Math.min(a.d,b.d,c.d,d.d)>0)continue;
        triangle(a,c,b);
        triangle(b,c,d);
      }
      previous=current;
    }
  };
  meshWater({minX:24,maxX:178,minZ:edge.minZ-sceneryBands*BAND,maxZ:edge.maxZ+sceneryBands*BAND});
  meshWater(westLakeSurfaceBounds);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('waterShape',new THREE.Float32BufferAttribute(shapes,2));
  geometry.computeVertexNormals();
  const water=new THREE.Mesh(geometry,waterMaterial);
  water.name='Rio, canais e lago';
  water.receiveShadow=true;
  scene.add(water);
}

const currentFoam=new THREE.MeshBasicMaterial({color:'#b1e7d6',transparent:true,opacity:.26,
  depthWrite:false,side:THREE.DoubleSide});
const currentGeometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([
  0,0,-.9, -.15,0,.16, 0,0,1.15,
  0,0,-.9, 0,0,1.15,.15,0,.16,
],3));

function lakeCurrent(root,seed){
  const [entrance,exit]=lakeChannels(seed);
  const {x,z}=lakeCenter;
  const path=[...entrance,[x-2,z-9],[x+3,z+3],[x+1,z+15],...exit];
  let length=0;
  const spans=path.slice(1).map(([bx,bz],i)=>{
    const [ax,az]=path[i],dx=bx-ax,dz=bz-az;
    const size=Math.hypot(dx,dz);
    const span={ax,az,dx,dz,size,start:length};
    length+=size;
    return span;
  });
  const mesh=new THREE.InstancedMesh(currentGeometry,currentFoam,38);
  mesh.name='Corrente do lago';
  mesh.frustumCulled=false;
  mesh.renderOrder=1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(mesh);
  return {mesh,spans,length};
}

function moveCurrent(current,time){
  const {mesh,spans,length}=current;
  for(let i=0;i<mesh.count;i++){
    const distance=(i*length/mesh.count+time*1.75)%length;
    const {ax,az,dx,dz,start,size}=spans.find(part=>distance<part.start+part.size);
    const t=(distance-start)/size;
    const spread=(i%5-2)*.62;
    dummy.position.set(ax+dx*t-dz/size*spread,waterLevel+.025+i%3*.004,az+dz*t+dx/size*spread);
    dummy.rotation.set(0,Math.atan2(dx,dz),0);
    dummy.scale.set(.36+(i%3)*.18,1,.49+(i%4)*.16);
    dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate=true;
}

export class Terrain {
  constructor(scene,seed,territory,enclosed,removedLandscape) { this.scene=scene;this.update(seed,territory,enclosed,removedLandscape); }

  update(seed,territory,enclosed=false,removedLandscape) {
    const key=seed+JSON.stringify(territory)+enclosed;
    if(this.key===key){
      if(this.removedLandscape===removedLandscape)return false;
      const next=new Set(removedLandscape),previous=new Set(this.removedLandscape);
      this.removedLandscape=removedLandscape;
      const changedCells=new Set();
      for(const id of previous)if(!next.has(id))changedCells.add(landscapeCellKey(id));
      for(const id of next)if(!previous.has(id))changedCells.add(landscapeCellKey(id));
      for(const cell of changedCells){
        const region=this.vegetation.get(cell);
        if(region?.owned)Object.assign(region,plantRegion(region.container,region.plants,seed,territory,region.detailSeed,next,true));
      }
      return changedCells.size>0;
    }
    const compact=usesLots(territory);
    if(compact&&this.ownedLots&&this.waterSeed===seed){
      const next=new Set(territory.lots), changedRegions=new Set();
      for(const id of [...this.ownedLots,...next]){
        if(this.ownedLots.has(id)===next.has(id))continue;
        const {minX,minZ}=lotRectangle(id);
        changedRegions.add(`${Math.floor(minX/BAND)},${Math.floor(minZ/BAND)}`);
      }
      for(const cell of changedRegions){
        const region=this.vegetation.get(cell);
        if(!region)continue;
        const plants=region.plants.filter(point=>!ownsLot(territory,lotAt(point.x,point.z)));
        Object.assign(region,plantRegion(region.container,plants,seed,territory,region.detailSeed,null,false));
      }
      this.key=key;
      this.ownedLots=next;
      this.removedLandscape=removedLandscape;
      return changedRegions.size>0;
    }
    this.key=key;
    this.groundKey=key;
    this.ownedLots=compact?new Set(territory.lots):null;
    this.removedLandscape=removedLandscape;
    const removed=new Set(removedLandscape);
    if(this.root){
      this.showExpansion(null);
      this.showPurchasedLot(null);
      this.showClearing(null);
      this.showLots(null);
      this.root.traverse(node=>{
        if(node.isInstancedMesh) node.dispose();
        else if(node.geometry) node.geometry.dispose();
      });
      this.border.material.dispose();
      this.root.removeFromParent();
    }
    const root=this.root=group(this.scene,'terreno');
    const edge=terrainBounds(territory);
    const {minX,maxX,minZ,maxZ}=edge;
    this.vegetation=new Map();
    // Group vegetation by region for frustum culling and walking collision lookup.
    for(let cz=minZ/BAND-sceneryBands;cz<maxZ/BAND+sceneryBands;cz++){
      for(let cx=minX/BAND-sceneryBands;cx<maxX/BAND+sceneryBands;cx++){
        root.add(patch(cx,cz,seed,territory,edge));
        const distant=sceneryFade((cx+.5)*BAND,(cz+.5)*BAND,edge)>0;
        const owned=!compact&&insideTerritory((cx+.5)*BAND,(cz+.5)*BAND,edge);
        const detailSeed=seed+cx*11273+cz*41481;
        let plants=owned?ownedLandscapeCell(cx,cz,seed,edge).filter(p=>!enclosed||
          !onVillagePerimeter(p.x,p.z,territory,p.collider+2.4)):landscapeCell(cx,cz,seed).filter(p=>
          compact||vegetationAtEdge(p,edge));
        if(distant){
          const rng=random(detailSeed);
          plants=plants.filter(p=>rng()>sceneryFade(p.x,p.z,edge));
        }
        if(plants.length){
          const container=group(root);
          const standing=compact?plants.filter(p=>!ownsLot(territory,lotAt(p.x,p.z))):plants;
          const region=plantRegion(container,standing,seed,territory,detailSeed,removed,owned,distant?edge:null);
          if(owned||(compact&&!distant))this.vegetation.set(cx+','+cz,{...region,container,plants,detailSeed,owned});
        }
      }
    }
    const groundCover=new Map(),rng=random(seed+719);
    for(let i=0;i<3050;i++){
      const x=(rng()-.5)*256,z=(rng()-.5)*239;
      if(waterDistance(x,z,seed)<1)continue;
      if(Math.hypot(x,z)<60 && rng()<.55)continue;
      const scale=.15+rng()*.42,y=terrainHeight(x,z,seed,territory);
      const key=Math.floor(x/54)+','+Math.floor(z/54);
      if(!groundCover.has(key))groundCover.set(key,{grass:[],flowers:[]});
      const {grass,flowers}=groundCover.get(key);
      grass.push({x,y:y+scale*.35,z,yaw:rng()*6,sx:.11,sy:scale,sz:.092,color:rng()>.4?'#728b3c':'#534f2d'});
      if(i%6===0) flowers.push({x,y:y+scale*.9,z,yaw:i,sx:.052,sy:.075,sz:.048,color:i%4?'#dbbc6f':'#f0dfb2'});
    }
    for(const {grass,flowers} of groundCover.values()){
      instances(root,conifer,grass,{shadow:false});instances(root,broadleaf,flowers,{shadow:false});
    }
    const skirt=new THREE.Mesh(new THREE.PlaneGeometry(12000,12000),plain);
    skirt.rotation.x=-Math.PI/2;skirt.position.y=terrainBaseLevel;skirt.receiveShadow=true;
    root.add(skirt);
    waterways(root,edge,seed,territory);
    this.current=lakeCurrent(root,seed);
    moveCurrent(this.current,0);
    this.border=outline(edge,seed,territory,'#f9dc97',.76);
    this.border.visible=false;root.add(this.border);
    this.waterSeed=seed;
    root.updateMatrixWorld(true);
    root.traverse(node=>{node.matrixAutoUpdate=false;});
    return true;
  }

  showExpansion(edge,territory,purchased=false) {
    this.showArea('expansion',edge,territory,purchased?'#b7ff9b':'#ffd578',purchased?.17:.33);
  }

  showPurchasedLot(edge,territory) {
    this.showArea('purchasedLot',edge,territory,'#b7ff9b',.22);
  }

  showLots(territory,ids=[]){
    if(this.lotPreview?.territory===territory)return;
    if(!this.lotPreview){
      if(!territory)return;
      this.lotPreview={container:group(this.root),outlines:new Map()};
    }
    const {container,outlines}=this.lotPreview;
    const available=new Set(territory?ids:[]);
    for(const [id,line] of outlines){
      if(available.has(id))continue;
      line.geometry.dispose();line.material.dispose();line.removeFromParent();outlines.delete(id);
    }
    if(!territory){container.removeFromParent();this.lotPreview=null;return;}
    for(const id of ids){
      if(outlines.has(id))continue;
      const line=outline(lotRectangle(id),this.waterSeed,territory,'#fff0b8',.70);
      outlines.set(id,line);container.add(line);
    }
    this.lotPreview.territory=territory;
  }

  showClearing(edge,territory,confirmed=false) {
    this.showArea('clearing',edge,territory,'#ffcc73',confirmed?.23:0);
  }

  showArea(key,edge,territory,color,opacity) {
    if(this[key]){
      this[key].traverse(node=>{node.geometry?.dispose();node.material?.dispose();});
      this[key].removeFromParent();
      this[key]=null;
    }
    if(!edge)return;
    const area=this[key]=group(this.root);
    area.add(outline(edge,this.waterSeed,territory,color,1));
    if(!opacity)return;
    const {minX,maxX,minZ,maxZ}=edge;
    const width=maxX-minX,depth=maxZ-minZ;
    const geometry=new THREE.PlaneGeometry(width,depth,Math.ceil(width/terrainCellSize),Math.ceil(depth/terrainCellSize));
    geometry.rotateX(-Math.PI/2);
    geometry.translate((minX+maxX)/2,0,(minZ+maxZ)/2);
    const vertices=geometry.attributes.position;
    for(let i=0;i<vertices.count;i++){
      vertices.setY(i,markingHeight(vertices.getX(i),vertices.getZ(i),this.waterSeed,territory));
    }
    const fill=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,transparent:true,
      opacity,depthWrite:false,fog:false,toneMapped:false}));
    fill.renderOrder=2;
    area.add(fill);
  }

  obstacleAt(id) {
    const region=typeof id==='string'?this.vegetation.get(landscapeCellKey(id)):null;
    return region?.owned?region.visible.find(point=>point.id===id):undefined;
  }

  pickObstacle(ray,maxDistance) {
    const meshes=[...this.vegetation.values()].flatMap(region=>region.obstacleMeshes);
    const [hit]=ray.intersectObjects(meshes,false);
    if(hit&&hit.distance<=maxDistance)return hit.object.userData.obstacleIds[hit.instanceId];
    return null;
  }

  rockNear(x,z,radius) {
    let closest=null,best=radius;
    for(let cz=Math.floor((z-radius)/BAND);cz<=Math.floor((z+radius)/BAND);cz++){
      for(let cx=Math.floor((x-radius)/BAND);cx<=Math.floor((x+radius)/BAND);cx++){
        const region=this.vegetation.get(cx+','+cz);
        if(!region?.owned)continue;
        for(const point of region.visible){
          if(point.type!=='rock')continue;
          const distance=Math.hypot(point.x-x,point.z-z);
          if(distance<best){closest=point.id;best=distance;}
        }
      }
    }
    return closest;
  }

  isSolid(x,z,radius) {
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      const region=this.vegetation.get((Math.floor(x/BAND)+dx)+','+(Math.floor(z/BAND)+dz));
      if(region?.visible.some(p=>Math.hypot(x-p.x,z-p.z)<p.collider+radius))return true;
    }
    return false;
  }
  setLakeFlow(open) {
    this.current.mesh.visible=open;
  }
  animate(seconds) {
    streamClock.value=seconds;
    if(this.current.mesh.visible)moveCurrent(this.current,seconds);

  }
}


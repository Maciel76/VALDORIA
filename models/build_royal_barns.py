"""Build ten grain stores with loading bays, storage bins and royal insignia."""
import json
from math import cos, pi, sin
from pathlib import Path
import sys

import bpy

sys.path.insert(0,str(Path(__file__).resolve().parent))
from build_council import clean_mesh
from build_housing import (
    CLAY, COBALT, COPPER, CREAM, CUT, DARK, GOLD, IVORY, OAK, REED, ROOT, SLATE, stage_surface,
)
from build_noble_houses import ASHLAR, NobleArchitecture

TITLES=(
    'Celeiro Real','Celeiro com telheiro','Celeiro do sótão','Celeiro de cantaria','Armazém das duas docas',
    'Celeiro dos silos','Depósito da guarda','Armazém das colheitas','Celeiro da Coroa','Celeiro Real Imperial',
)
PLOTS=((10,8),)*5+((12,9),(14,10),(16,12),(18,14),(20,15))
SIZES=((4.7,3.68,2.52),(5.09,3.77,2.70),(5.44,4.00,3.07),(5.64,4.17,3.29),(5.89,4.30,3.70),
       (6.24,4.53,3.94),(7.14,4.82,4.39),(7.92,5.38,4.77),(8.92,6.27,5.29),(9.66,6.76,5.83))
WOOD=('#6a4732','#815a40','#92694a','#795436','#a07b53')
SACKS=('#c7ab79','#b49261','#dfc494','#a5875e')
WHEAT, IRON, NAVY, CRIMSON='#d6ad58','#4f5055','#253e63','#843c43'


class Barn(NobleArchitecture):
    def __init__(self,level):
        super().__init__(level)
        self.rng.seed(48010+level)
        self.w,self.d=PLOTS[level-1]
        self.span,self.depth,self.h=SIZES[level-1]
        self.center=self.d*.158
        self.front=self.center-self.depth/2
        self.trim=GOLD if level>=9 else OAK
        self.roofs=REED if level<=2 else CLAY if level<=5 else SLATE if level<=8 else COBALT
        self.solids=[]

    def solid(self,x,y,w,d):
        self.solids.append([round(x,3),round(-y,3),round(w,3),round(d,3)])

    def roof_barn(self,w,d,z,rise,bent=False):
        # Raised seams and overlapping courses on a longitudinal ridge.
        steps=[(0,0),(.34,.55),(.68,.83),(1,1)] if bent else [(0,0),(1,1)]
        count=max(4,round(d/.43))
        for s in (-1,1):
            def point(t,y,lift=0):
                for (a,lo),(b,hi) in zip(steps,steps[1:]):
                    if t<=b:
                        return (s*w*.5*(1-t),y,z+rise*(lo+(hi-lo)*(t-a)/(b-a))+lift)
                return (0,y,z+rise+lift)
            for (a,_),(b,_) in zip(steps,steps[1:]):
                self.mesh(self.roofs[0],[point(a,-d/2),point(a,d/2),point(b,d/2),point(b,-d/2)],
                          [(0,1,2,3)] if s>0 else [(3,2,1,0)])
            rows=max(4,round(rise/.27))
            for j in range(rows):
                a,b=j/rows,(j+1)/rows
                cuts=[0]+[(i+(.22 if j%2 else -.24))/count for i in range(1,count)]+[1]
                for u,v in zip(cuts,cuts[1:]):
                    y1=d*(u-.5)+.007
                    y2=d*(v-.5)-.007
                    p=[point(a,y1,.079),point(a,y2,.075),point(b,y2,.032),point(b,y1,.035)]
                    self.mesh(self.rng.choice(self.roofs),p,[(0,1,2,3)] if s>0 else [(3,2,1,0)])
            for y in (-d/2-.035,d/2+.035):
                for (a,_),(b,_) in zip(steps,steps[1:]):
                    self.rod(self.trim,point(a,y,.023),point(b,y,.043),.081,sides=6)
            self.rod(OAK,point(0,-d/2),point(0,d/2),.10,sides=6)
        self.rod(self.trim,(0,-d/2-.11,z+rise+.052),(0,d/2+.11,z+rise+.052),.094,sides=7)

    def siding(self,w,d,h,wood):
        base=WOOD[0] if wood else ASHLAR[1]
        self.box(base,0,d/2-.105,h*.51,w,.24,h-.06)
        for s in (-1,1):
            self.box(base,s*(w/2-.105),0,h*.51,.24,d,h-.06)
        for s in (-1,1):
            if wood:
                for i in range(max(6,round(d/.32))):
                    n=max(6,round(d/.32))
                    self.box(WOOD[i%5],s*(w/2+.012),d*((i+.5)/n-.5),h*.53,.052,d/n-.018,h-.22)
            else:
                rows=max(4,round(h/.49))
                cols=max(4,round(d/.65))
                for j in range(rows):
                    for i in range(cols):
                        u=d*((i+.5)/cols-.5)+(.068 if (j+i)%2 else -.068)
                        zz=(h-.26)*(j+.5)/rows+.18
                        pts=[(s*(w/2+.026),u+dy,zz+dz) for dy,dz in
                             ((-d/cols*.38,-h/rows*.44),(d/cols*.38,-h/rows*.44),
                              (d/cols*.38,h/rows*.43),(-d/cols*.38,h/rows*.43))]
                        self.mesh(ASHLAR[2+(i+j)%3],pts,[(0,1,2,3)] if s>0 else [(3,2,1,0)])
                self.box(IVORY,s*(w/2+.034),0,.29,.14,d+.15,.22)
            self.box(OAK,s*(w/2),0,h-.13,.20,d+.07,.22)

    def braces(self,x,y,h):
        self.box(OAK,x,y,(h+.09)/2,.23,.25,h-.09)
        if self.level>=4:
            self.box(ASHLAR[2],x,y,.29,.36,.37,.47)
            self.box(IVORY,x,y,.528,.40,.40,.085)

    def sack(self,x,y,z,size,turn=0):
        with self.at(x,y,z,turn):
            self.ball(self.rng.choice(SACKS),0,0,.19*size,.20*size,.153*size,.197*size)
            self.ring(SACKS[2],0,0,.316*size,.096*size,.047*size,.13*size,8)
            self.ring(OAK,0,0,.371*size,.068*size,.063*size,.032*size,8)
            self.rod(WHEAT,(-.051*size,-.046*size,.394*size),(-.102*size,-.069*size,.423*size),.020*size,sides=5)

    def crate(self,x,y,z,scale):
        self.box(WOOD[1],x,y,z+scale*.34,scale,scale*.81,scale*.68)
        for s in (-1,1):
            self.box(OAK,x+s*scale*.37,y-scale*.40,z+scale*.335,.095,scale*.065,scale*.635)
            self.box(CUT,x,y-scale*.416,z+scale*(.32+s*.178),scale*.94,.053,.024)
        self.rod(CUT,(x-scale*.34,y-scale*.43,z+.09),(x+scale*.33,y-scale*.43,z+scale*.57),.052,sides=5)

    def loading_dock(self,x,y,width,deep):
        top=.21 if self.level<4 else .32
        self.box(ASHLAR[1],x,y,top*.46,width,deep,top*.92)
        n=max(5,round(width/.26))
        for j in range(n):
            a=x+width*((j+.5)/n-.5)
            self.box(WOOD[j%5],a,y,top+.018,width/n-.016,deep+.076,.083)
        # A sloped cart approach instead of a residential stairway.
        yf=y-deep/2-.04
        span=width*.54
        self.mesh(CUT,[(x-span/2,yf-.61,.032),(x+span/2,yf-.61,.032),
                       (x+span/2,yf,top+.059),(x-span/2,yf,top+.059)],[(0,1,2,3)])
        for i in range(1,6):
            t=i/6
            self.rod(OAK,(x-span/2,yf-.61+.61*t,.041+top*t),
                     (x+span/2,yf-.61+.61*t,.041+top*t),.025,sides=5)
        self.crate(x-width*.30,y+.12,top+.061,.52)
        self.sack(x+width*.31,y-.19,top+.061,.80,-.18)
        self.sack(x+width*.28,y+.168,top+.061,.87,.24)

    def door_leaf(self,x,y,w,h,s):
        with self.at(x,y,.245,angle=s*.59):
            cx=-s*w*.50
            for j in range(7):
                self.box(WOOD[j%5],cx+w*((j+.5)/7-.5),0,h/2,w/7-.012,.115,h)
            for z in (.24,h-.20):self.box(DARK,cx,-.076,z,w+.029,.080,.115)
            self.rod(CUT,(cx-w*.46,-.085,.34),(cx+w*.46,-.085,h-.28),.055,sides=6)
            self.ball(IRON,cx-s*w*.32,-.137,h*.515,.050,.034,.059)

    def hall(self):
        w,d,h=self.span,self.depth,self.h
        ridge=1.03+self.level*.177
        wood=self.level<=3
        bay_count=1 if self.level<5 else 2 if self.level<9 else 3
        floor_y=self.front
        with self.at(0,self.center):
            self.box(ASHLAR[2],0,0,.111,w+.16,d+.14,.222)
            self.siding(w,d,h,wood)
            self.roof_barn(w+.49,d+.60,h+.015,ridge,3<=self.level<=5 or self.level==8)
            bay_width=w/bay_count
            gate_top=min(2.25 if self.level<7 else 2.91,h-.38)
            face=-d/2
            # Upper facade is real gable geometry with a framed loft hatch.
            profile=[(-w/2,gate_top),(w/2,gate_top),(w/2,h),(0,h+ridge-.06),(-w/2,h)]
            self.prism(WOOD[0] if wood else ASHLAR[2],profile,.213,face+.036)
            self.prism(WOOD[2] if wood else ASHLAR[1],[(-w/2,h),(w/2,h),(0,h+ridge-.06)],.22,d/2-.11)
            for i in range(1,round(w/.29)):
                x=w*(i/round(w/.29)-.5)
                zmax=h+ridge*(1-2*abs(x)/w)-.11
                if zmax<=gate_top+.13:continue
                self.box((WOOD if wood else (ASHLAR[2],ASHLAR[3],ASHLAR[4]))[i%(5 if wood else 3)],
                         x,face-.086,(zmax+gate_top)/2,.18,.032,zmax-gate_top)
            self.box(OAK,0,face-.02,gate_top+.045,w+.04,.26,.18)
            self.box(self.trim,0,face-.13,h-.10,w+.09,.086,.094)
            for i in range(bay_count+1):
                x=w*(i/bay_count-.5)
                self.braces(x,face,gate_top+.14)
                self.solid(x,self.front,.29,.29)
            for j in range(bay_count):
                x=bay_width*(j-(bay_count-1)/2)
                for s in (-1,1):
                    side=x+s*bay_width*.32
                    self.box(OAK if wood else ASHLAR[2],side,face+.055,gate_top*.50,
                             bay_width*.36,.19,gate_top-.045)
                    self.door_leaf(x+s*bay_width*.151,face-.043,bay_width*.167,gate_top-.30,s)
                self.sack(x-bay_width*.17,face+.79,.225,.76)
                self.crate(x+bay_width*.21,face+1.36,.231,.61)
            if self.level>=3:
                self.box(DARK,0,face-.122,h+.17,.79,.18,.91)
                self.box(CUT,0,face-.222,h+.17,.62,.08,.78)
                self.box(OAK,0,face-.28,h-.205,.97,.23,.107)
                for s in (-1,1):
                    self.rod(IRON,(s*.3,face-.27,h-.17),(s*.3,face-.27,h+.48),.020,sides=5)
            if self.level>=7:
                for s in (-1,1):
                    self.box(DARK,s*w*.25,face-.126,gate_top+.53,.76,.11,.43)
                    for k in range(4):self.box(ASHLAR[3],s*w*.25,face-.196,gate_top+.39+k*.094,.68,.063,.044)
            if self.level>=9:
                self.crest(0,face-.23,h+.99,.33,GOLD)
                self.rod(GOLD,(-.49,face-.13,h+.84),(.49,face-.13,h+.84),.034)
        self.solid(0,self.center+d/2-.106,w,.24)
        for s in (-1,1):self.solid(s*(w/2-.11),self.center,.23,d)
        for j in range(bay_count):
            x=w*((j+.5)/bay_count-.5)
            self.loading_dock(x,floor_y-.59,w/bay_count*.91,1.02)

    def silo(self,x,y,r,h,octagonal=False):
        with self.at(x,y):
            sides=10 if octagonal else 16
            self.ring(ASHLAR[2],0,0,.04,r*1.07,r*1.07,.32,sides)
            body=ASHLAR[2] if self.level>=8 else WOOD[2]
            self.ring(body,0,0,.37,r,r,h-.37,sides)
            for j in range(sides if self.level<8 else 4):
                a=2*pi*j/(sides if self.level<8 else 4)
                u,v=r*cos(a),r*sin(a)
                self.rod(WOOD[0] if self.level<8 else IVORY,(u,v,.36),(u,v,h-.05),.044,sides=5)
            for z in (.43,h*.46,h-.11):
                self.ring(ASHLAR[3] if self.level>=8 else IRON,0,0,z,r+.036,r+.036,.077,sides)
            self.ring(self.roofs[1],0,0,h+.014,r*1.13,.069,r*1.11,sides)
            for j in range(1,5):
                outer=r*(1.13-.211*j)
                self.ring(self.roofs[j%len(self.roofs)],0,0,h+r*.211*j,outer,outer-.026,.045,sides)
            self.ball(self.trim,0,0,h+r*1.11+.06,.077,.077,.104)
            self.opening(0,-r-.065,.38,min(.79,r*.88),1.08,'door',IVORY if self.level>=8 else OAK)
        self.solid(x,y,r*2,r*2)

    def lean_to(self,x,y,w,d,h,covered=True):
        with self.at(x,y):
            self.box(ASHLAR[2],0,0,.085,w,d,.16)
            for s in (-1,1):
                self.braces(s*(w/2-.16),-d/2+.14,h)
                self.solid(x+s*(w/2-.16),y-d/2+.14,.24,.24)
            if covered:self.roof_barn(w+.23,d+.27,h,.52+self.level*.048)
            self.crate(-w*.23,.12,.17,.65)
            self.sack(w*.18,-.22,.17,.91)
            self.sack(w*.33,.13,.17,.78)
            self.sack(w*.19,.49,.17,.70)

    def scale_station(self,x,y):
        self.box(ASHLAR[3],x,y,.17,.74,.60,.29)
        self.rod(OAK,(x,y,.28),(x,y,1.08),.077,sides=7)
        self.rod(COPPER,(x-.42,y,.94),(x+.42,y,1.05),.035,sides=6)
        for s in (-1,1):
            u=x+s*.354
            top=1.0+s*.049
            self.rod(IRON,(u,y,top),(u,y,.68),.012,sides=5)
            self.ring(COPPER,u,y,.628,.126,.181,.057,10)
        self.solid(x,y,.65,.56)

    def design(self):
        l=self.level
        self.hall()
        if l in (2,4,5):
            self.lean_to(self.w*.359,self.center-.37,self.w*.217,self.depth*.67,self.h*.56)
        if l>=6:
            for s in (-1,1) if l>=8 else (1,):
                self.silo(s*self.w*.355,self.center+.73,.71+self.w*.029,
                          self.h*(.85 if l<=7 else .96),l==6)
        if l in (7,9,10):
            for s in (-1,1) if l>=9 else (-1,):
                self.lean_to(s*self.w*.389,self.front-.79,self.w*.183,self.depth*.54,self.h*.52)
        if l==8:
            for s in (-1,1):self.crate(s*self.w*.335,self.front-1.16,.02,.83)
        if l>=9:
            self.portico(self.front-.19,self.h*.67,self.span*.46,.79,True,l==10)
            self.scale_station(-self.w*.27,self.front-self.d*.15)
            for s in (-1,1):
                self.plaque(s*self.span*.43,self.front-.171,self.h*.78,.58 if l==10 else .40)
        elif l>=4:self.scale_station(-self.w*.31,self.front-.87)
        if l==10:
            with self.at(0,self.center+.42):
                z=self.h+1.35
                self.stone_vent(z)
                self.roof_barn(2.19,2.11,z+1.03,.82)
                self.rod(GOLD,(0,.08,z+1.81),(0,.08,z+2.42),.039,.016)

    def plaque(self,x,y,z,r):
        self.prism(GOLD,[(x-r,z+r),(x+r,z+r),(x+r*.74,z-r*.33),(x,z-r),(x-r*.74,z-r*.33)],.085,y)
        self.prism(NAVY,[(x-r*.82,z+r*.82),(x+r*.82,z+r*.82),(x+r*.61,z-r*.26),(x,z-r*.78),(x-r*.61,z-r*.26)],.029,y-.057)
        self.rod(GOLD,(x,y-.09,z-r*.41),(x,y-.09,z+r*.58),.033,sides=6)
        for j in range(3):
            for s in (-1,1):
                self.ball(WHEAT,x+s*r*.14,y-.093,z+r*(-.14+j*.20),r*.102,.036,r*.133,tilt=-s*.04)

    def stone_vent(self,z):
        self.box(ASHLAR[2],0,0,z-.32,1.71,1.66,.65)
        for s in (-1,1):
            self.braced_vent(s,z)

    def braced_vent(self,s,z):
        self.box(IVORY,s*.73,-.70,z+.47,.18,.20,1.01)
        self.box(IVORY,s*.73,.70,z+.47,.18,.20,1.01)
        self.box(OAK,s*.71,0,z+.98,.21,1.62,.15)
        for j in range(4):
            self.box(WOOD[0],s*.71,0,z+.26+j*.16,.14,1.17,.061)


def build(standalone=False):
    scene=bpy.data.scenes.new('Valdória · Celeiros Reais')
    bpy.context.window.scene=scene
    rows=[]
    for level in range(1,11):
        collection=bpy.data.collections.new(f'Celeiro Nível {level:02}')
        scene.collection.children.link(collection)
        model=Barn(level)
        model.design()
        meshes=model.instantiate(collection,TITLES[level-1])
        for obj in meshes:
            clean_mesh(obj.data)
            obj.data.calc_loop_triangles()
        triangles=sum(len(obj.data.loop_triangles) for obj in meshes)
        if not 0<triangles<=26000:
            raise ValueError(f'Celeiro {level:02}: {triangles} triângulos')
        print(f'Celeiro {level:02}: {triangles} tris, {len(meshes)} malhas')
        bpy.ops.export_scene.gltf(filepath=str(ROOT/'src'/'assets'/f'barn-nivel-{level}.glb'),
                                  export_format='GLB',collection=collection.name,export_yup=True,
                                  export_animations=False,export_meshopt_compression_enable=True)
        rows.append(dict(w=model.w,d=model.d,solids=model.solids,triangles=triangles))
    (ROOT/'src'/'core'/'barn-layouts.json').write_text(
        '[\n'+',\n'.join('  '+json.dumps(row) for row in rows)+'\n]\n',encoding='utf8',newline='\n')
    stage_surface(scene,TITLES,'Celeiro',pad=(20.10,15.10),columns=22.3,rows=17.6,scale=116,
                  target_height=3.1,resolution_y=980,label_scale=1.35,label_clearance=4.3)
    scene.eevee.taa_render_samples=20
    scene.render.filepath=str(ROOT/'models'/'celeiros-reais-niveis-1-a-10.png')
    path=str(ROOT/'models'/'celeiros-reais-niveis-1-a-10.blend')
    if standalone:
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=path,compress=True)
    else:
        bpy.data.libraries.write(path,{scene},compress=True)
    return scene


if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build(standalone=True)
    bpy.ops.render.render(write_still=True)

"""Create the ten Valdória bakeries, their plots and the Blender presentation."""
import json
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_housing import (
    BOURGOGNE, CLAY, CREAM, DARK, FLAME, GOLD, IVORY, OAK, REED, ROOT, TURQUOISE, stage_surface,
)
from build_noble_houses import ASHLAR, CRIMSON, NobleArchitecture

TITLES=(
    'Padaria','Forno da vila','Padaria do toldo','Padaria de cantaria','Casa dos pães',
    'Padaria dos dois fornos','Galeria dos padeiros','Padaria da guilda','Padaria da Coroa','Padaria Imperial',
)
# Plot width/depth, shop width/depth, wall height and roof height.
TIERS=(
    (8,7,3.45,3.16,2.14,1.05), (8,7,3.85,3.42,2.39,1.11),
    (8,7,4.18,3.60,2.69,1.24), (8,7,4.45,3.74,2.91,1.32),
    (8,7,4.68,4.02,3.52,1.33), (10,8,5.45,4.36,4.13,1.46),
    (11,9,6.10,4.62,4.38,1.59), (12,10,7.08,5.18,4.95,1.67),
    (14,11,7.70,5.85,5.59,1.91), (16,13,8.43,6.49,6.34,2.13),
)
WINE, BREAD, CRUST, LINEN, EMBER='#833e46','#c58b43','#8f5735','#eadbb8','#a84e38'


class Bakery(NobleArchitecture):
    def __init__(self,level):
        super().__init__(level)
        self.w,self.d,self.shop,self.depth,self.h,self.rise=TIERS[level-1]
        self.center=self.d*.16
        self.front=self.center-self.depth/2
        self.roofs=REED if level==1 else CLAY if level<7 else BOURGOGNE if level<9 else TURQUOISE
        self.gilt=level>=9
        self.solids=[]
        self.flues=[]

    def obstacle(self,x,y,w,d):
        self.solids.append([round(x,3),round(-y,3),round(w,3),round(d,3)])

    def loaf(self,x,y,z,scale):
        self.ball(CRUST,x,y,z,.224*scale,.109*scale,.070*scale)
        self.ball(BREAD,x,y-.012*scale,z+.034*scale,.215*scale,.104*scale,.069*scale)
        for offset in (-.087,0,.085):
            self.rod(LINEN,(x+(offset-.023)*scale,y-.039*scale,z+.088*scale),
                     (x+(offset+.031)*scale,y+.041*scale,z+.097*scale),.009*scale)

    def stall(self,x,y,width):
        self.box(DARK,x,y,.44,width,.53,.78)
        self.box(OAK,x,y,.85,width+.16,.65,.11)
        self.box(WINE,x,y-.29,.47,width-.11,.037,.59)
        count=max(3,round(width/.34))
        for i in range(count):
            px=x+width*((i+.5)/count-.5)
            self.box(LINEN,px,y-.32,.47,.039,.033,.58)
            self.loaf(px,y-.135,.962,.66)
            if i%2==0:self.loaf(px,y+.116,.960,.62)
        self.obstacle(x,y,width,.59)

    def awning(self,x,y,w,d,z,pillars=False):
        n=max(5,round(w/.29))
        for i in range(n):
            a=x+w*(i/n-.5)
            b=x+w*((i+1)/n-.5)
            color=WINE if i%2==0 else LINEN
            self.mesh(color,[(a,y,z),(b,y,z),(b,y-d,z-.42),(a,y-d,z-.42),
                             (a,y-d,z-.52),(b,y-d,z-.52),((a+b)/2,y-d,z-.60)],
                      [(3,2,1,0),(2,3,4,6,5),(0,1,2,3),(5,6,4,3,2)])
        for s in (-1,1):
            u=x+s*(w/2-.07)
            self.rod(OAK,(u,y+.07,z+.005),(u,y-d,z-.42),.039)
            if pillars:
                self.column(u,y-d,.11,z-.51,.09,self.gilt)
                self.obstacle(u,y-d,.23,.23)

    def seal(self,y,z,size):
        self.rod(DARK,(0,y+.085,z),(0,y,z),size*.54,sides=20)
        self.rod(GOLD,(0,y,z),(0,y-.026,z),size*.51,sides=20)
        self.rod(WINE,(0,y-.026,z),(0,y-.051,z),size*.45,sides=20)
        for x,tilt in ((-.16,-.13),(0,0),(.16,.13)):
            x*=size
            self.rod(GOLD,(x*.62,y-.073,z-size*.27),(x+tilt*size,y-.073,z+size*.28),.014*size)
            for n in range(3):
                t=(n+1)/3
                u=x*(.62+.38*t)+tilt*t*size
                height=z+size*(.04+n*.08)
                for s in (-1,1):
                    self.ball(GOLD,u+s*.048*size,y-.078,height,.039*size,.018*size,.063*size,-s*.028*size)

    def shopfront(self):
        w,d,h=self.shop,self.depth,self.h
        with self.at(0,self.center):
            self.footings(w+.18,d+.17)
            if self.level<4:
                self.box('#cfb285',0,0,h*.51,w,d,h)
                self.timber(w,d,.16,h,1.17,OAK,True)
            else:
                self.wall(w,d,h,.17,self.level>=8)
                self.cornice(w,d,h-.083,self.gilt)
                if self.level>=6:self.courses(-d/2,w,(2.75,),self.gilt)
            self.hip(w+.44,d+.36,h+.062,self.rise,self.roofs,GOLD if self.gilt else DARK)
            front=-d/2-.034
            self.opening(0,front,.19,1.0 if self.level<6 else 1.30,1.49,'door',IVORY if self.level>=4 else OAK)
            self.windows(front,.97,(-w*.30,w*.30),.66,.59,self.gilt)
            if self.level>=5:
                self.windows(front,h-1.13,(-w*.32,-w*.13,w*.13,w*.32) if self.level>=8 else (-w*.28,w*.28),
                             .62,.80,self.gilt)
            if self.level>=8:self.side_windows(w/2+.013,.05,(-1.10,1.10),(1.36,h-1.28),self.gilt)
        self.obstacle(0,self.center,w,d)
        if self.level>=3:
            for s in (-1,1):
                x=s*w*.30
                self.awning(x,self.front-.03,w*.37,.81 if self.level<7 else 1.02,2.24,self.level>=7)
                self.stall(x,self.front-.55,w*.31)
        else:
            self.stall(-w*.30,self.front-.49,w*.31)
        self.seal(self.front-.19,2.13 if self.level<=3 else 2.40,.60 if self.level<6 else .84)
        self.entry_steps(0,self.front-.27,.02,1.11 if self.level<6 else 1.52,2)

    def oven(self,x,y,scale):
        r=.40*scale
        with self.at(x,y,.11):
            self.box(ASHLAR[1],0,0,.26*scale,1.08*scale,1.01*scale,.56*scale)
            self.ball(EMBER,0,.016,.66*scale,r*1.24,r*1.15,r*1.26)
            self.box(ASHLAR[3],0,-.47*scale,.49*scale,1.06*scale,.16*scale,.18*scale)
            self.prism(DARK,self.arch(0,.51*scale,.66*scale,.19*scale,.24*scale),.045,-.493*scale)
            self.archway(0,-.50*scale,.69*scale,.65*scale,.222*scale,.15)
            self.ball(FLAME,-.085*scale,-.59*scale,.62*scale,.097*scale,.031,.086*scale)
            self.ball(FLAME,.095*scale,-.581*scale,.601*scale,.084*scale,.031,.058*scale)
        self.obstacle(x,y,1.08*scale,1.01*scale)

    def chimneystack(self,x,y,start,height):
        self.chimney(x,y,start,height,brick=self.level<7)
        self.flues.append((x,y,start+height+.17))

    def annex(self,s):
        x=s*(self.w/2-(.68 if self.level<6 else 1.16))
        y=self.center+.35
        scale=.86 if self.level<6 else 1.13 if self.level<8 else 1.36
        self.oven(x,y-.38,scale)
        if self.level>=4:
            span=1.35*scale
            with self.at(x,y-.31):
                self.hip(span,1.58*scale,1.70*scale,.49*scale,self.roofs)
            for dx in (-.5,.5):
                self.rod(OAK,(x+dx*scale,y-.99*scale,.06),(x+dx*scale,y-.99*scale,1.73*scale),.054)

    def oven_wing(self,s):
        x=s*(self.w*.357)
        y=self.center+.35
        w=min(self.w*.26,(self.w-self.shop)*.49)
        d=self.depth*.77
        h=self.h*(.57 if self.level<10 else .66)
        with self.at(x,y):
            self.footings(w,d)
            self.wall(w,d,h,.16,self.level>=9)
            self.hip(w+.28,d+.28,h+.06,self.rise*.68,self.roofs,GOLD if self.gilt else DARK)
            self.opening(0,-d/2-.02,.18,min(1.20,w*.58),1.32,'door',IVORY)
        self.obstacle(x,y,w,d)
        self.chimneystack(x,y+.35,h+self.rise*.33,1.0 if self.level<10 else 1.48)
        self.oven(x,y-d/2-.62,.98 if self.level<10 else 1.22)
        self.lamp(x,y-d/2-.35,.46)
        self.awning(x,y-d/2-.07,w*.94,.94,2.06)

    def forecourt(self):
        front=-self.d/2+.55
        self.paving(0,front+.18,self.shop*.54,.89)
        self.paving(0,(front+self.front)*.5,self.shop*(.37 if self.level>=7 else .31),self.front-front)
        if self.level>=7:
            for s in (-1,1):
                self.planter(s*self.shop*.32,front+.15,.86)
                self.lamp(s*self.shop*.19,front+.15,.80)
        if self.level>=9:
            self.portico(self.front-.44,2.91,2.31,.77,True,self.level==10)
            for s in (-1,1):
                self.obstacle(s*1.01,self.front-.78,.34,.34)
        if self.level==10:
            self.seal(self.front-.13,4.45,1.29)
            self.courses(self.front,self.shop,(4.05,5.84),True)
            for s in (-1,1):
                x=s*1.25
                y=front+1.15
                self.column(x,y,.10,.85,.115,True)
                self.lamp(x,y,1.00)
                self.obstacle(x,y,.27,.27)
        if self.level>=8:
            with self.at(0,self.center+.21):
                self.ring(IVORY,0,0,self.h+self.rise*.62,.65,.65,.68,12)
                self.turret_roof(0,0,self.h+self.rise*.62+.68,.80,1.02 if self.level<10 else 1.58,
                                 (GOLD,'#bb8641','#e0ba68','#fbdb83') if self.level==10 else self.roofs,
                                 self.level==10)
                self.rod(GOLD,(0,0,self.h+self.rise*.62+1.45),(0,0,self.h+self.rise*.62+2.52),.05,.023)

    def build(self,collection):
        self.shopfront()
        self.chimneystack(-self.shop*.34,self.center+.35,self.h+self.rise*.65,.77+self.level*.05)
        if self.level<6:
            # The freestanding oven sits beside the old eight-metre storefront.
            self.oven(self.w/2-.67,self.center+.08,.93)
        elif self.level==6:
            for s in (-1,1):self.annex(s)
        else:
            for s in (-1,1):self.oven_wing(s)
        self.forecourt()
        self.instantiate(collection,TITLES[self.level-1])
        for x,y,z in self.flues:
            marker=bpy.data.objects.new('Chaminé ativa',None)
            marker.location=(x,y,z)
            marker['bakeryFlue']=True
            collection.objects.link(marker)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    layout=[]
    for level in range(1,11):
        collection=bpy.data.collections.new(f'Padaria Nível {level:02}')
        scene.collection.children.link(collection)
        model=Bakery(level)
        model.build(collection)
        layout.append(dict(w=model.w,d=model.d,solids=model.solids))
        bpy.ops.export_scene.gltf(filepath=str(ROOT/'src'/'assets'/f'bakery-nivel-{level}.glb'),
                                  export_format='GLB',collection=collection.name,export_yup=True,
                                  export_extras=True,export_meshopt_compression_enable=True)
    (ROOT/'src'/'core'/'bakery-layouts.json').write_text(
        '[\n'+',\n'.join('  '+json.dumps(entry) for entry in layout)+'\n]\n',encoding='utf8',newline='\n')
    stage_surface(scene,TITLES,'Padaria',pad=(16.10,13.10),columns=19.1,rows=16.7,scale=99,
                  target_height=2.05,resolution_y=970,label_scale=1.31,label_clearance=3.8)
    scene.eevee.taa_render_samples=20
    scene.render.filepath=str(ROOT/'models'/'padarias-niveis-1-a-10.png')
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'models'/'padarias-niveis-1-a-10.blend'),compress=True)
    bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    build()

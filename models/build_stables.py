"""Author Valdória's stables and their covered paddocks."""
import json
from math import pi, sin, cos
from pathlib import Path
import sys

import bpy

sys.path.insert(0,str(Path(__file__).resolve().parent))
from build_housing import (
    Architecture, CLAY, COBALT, CREAM, DARK, GOLD, IVORY, OAK, REED, ROOT, SLATE, material, stage_surface,
)
from build_noble_houses import ASHLAR, CRIMSON, NobleArchitecture

TITLES=(
    'Estábulo','Estábulo do cercado','Estábulo de enxaimel','Coudelaria de cantaria','Estábulo da guarda',
    'Coudelaria das alas','Estábulo dos cavaleiros','Coudelaria da guilda','Coudelaria da Coroa',
    'Estábulo Imperial',
)
PLOTS=((12,8),(12,8),(12,8),(12,8),(12,8),(14,10),(15,11),(17,12),(18,14),(20,15))
SIZES=((5.4,2.65,1.87),(6.06,2.81,2.04),(6.62,2.99,2.26),(7.0,3.12,2.61),(7.38,3.21,3.10),
       (7.45,3.77,3.32),(7.62,4.15,3.74),(8.17,4.27,4.15),(8.90,5.03,4.68),(9.57,5.52,5.26))
FLOOR, GRASS, HAY='#a58b5d','#77854e','#c09b54'
STEEL, PALE='#6f8290','#a5b2bc'
LINEN, WINE, BLUE, HARNESS='#d5c396','#893a46','#274976','#55372a'
LIVER, CHESTNUT, GREY, BLACK=(
    ('704535','a87558','473326'),('996344','c08b61','693e30'),
    ('b9aaa0','d7cac0','776d70'),('46414a','69616b','343039'),
)
HORSE_CLIP='AN_Cavalo_Patio'
LOOP_END=241


class Stable(NobleArchitecture):
    def __init__(self,level):
        super().__init__(level)
        self.w,self.d=PLOTS[level-1]
        self.span,self.depth,self.height=SIZES[level-1]
        self.y=self.d/2-self.depth/2-.34
        self.front=self.y-self.depth/2
        self.roofs=REED if level<3 else CLAY if level<7 else SLATE if level<9 else COBALT
        self.solids=[]

    def solid(self,x,y,w,d):
        self.solids.append([round(x,3),round(-y,3),round(w,3),round(d,3)])

    @property
    def horse_row(self):
        return (self.front-self.d/2+.28)*.5-.23

    def barn(self):
        w,d,h=self.span,self.depth,self.height
        with self.at(0,self.y):
            self.footings(w+.16,d+.14)
            if self.level<=3:
                self.box('#c1a078',0,0,h*.5,w,d,h)
                self.timber(w,d,.15,h,1.45,OAK,True)
            else:
                self.wall(w,d,h,.16,self.level>=7)
                self.cornice(w,d,h-.12,self.level>=9)
            self.hip(w+.40,d+.32,h+.04,.79+self.level*.093,self.roofs,GOLD if self.level>=9 else DARK)
            facade=-d/2-.03
            self.opening(0,facade,.14,1.49,1.38,'door',IVORY if self.level>=4 else DARK)
            for x in (-w*.33,w*.33):
                self.opening(x,facade,.51,.79,.53,'window',IVORY if self.level>=4 else OAK)
                self.rod(OAK,(x-.42,facade-.10,.99),(x+.42,facade-.10,.99),.041)
            if self.level>=5:
                self.windows(facade,h-1.18,(-w*.35,-w*.15,w*.15,w*.35),.58,.59,self.level>=9)
                self.crest(0,facade-.18,h-.54,.27)
            if self.level>=9:
                self.courses(facade,w,(h*.50,h-.09),True)
                for s in (-1,1):self.lamp(s*.96,facade-.17,1.19)
        self.solid(0,self.y,w,d)

    def wings(self):
        if self.level<3:return
        for sign in (-1,1) if self.level>=6 else (1,):
            w=min(2.90,(self.w-self.span)*.42)
            x=sign*(self.span/2+w/2+.11)
            d=self.depth*.67
            h=1.32+self.level*.24
            with self.at(x,self.y+.36):
                self.footings(w,d)
                if self.level<6:
                    self.box('#be9d73',0,0,h*.5,w,d,h)
                    self.timber(w,d,.14,h,.94,OAK,True)
                else:
                    self.wall(w,d,h,.16,self.level>=9)
                self.hip(w+.21,d+.20,h+.055,.57+self.level*.058,self.roofs,GOLD if self.level==10 else DARK)
                self.opening(0,-d/2-.01,.17,min(1.12,w*.60),1.18,'door',IVORY if self.level>=6 else DARK)
                if self.level>=7:self.windows(-d/2-.02,h-1.09,(0,),.52,.52,self.level>=9)
            self.solid(x,self.y+.36,w,d)
        if self.level>=8:
            with self.at(0,self.y+.21):
                h=self.height+.82+self.level*.086
                self.ring(IVORY,0,0,h,.52,.49,.63,12)
                self.turret_roof(0,0,h+.60,.62,.89 if self.level<10 else 1.32,self.roofs)
                self.rod(GOLD,(0,0,h+1.20),(0,0,h+2.0),.036,.023)

    def fence(self,x1,y1,x2,y2,stone=False):
        distance=((x2-x1)**2+(y2-y1)**2)**.5
        n=max(1,round(distance/1.26))
        for i in range(n+1):
            x=x1+(x2-x1)*i/n
            y=y1+(y2-y1)*i/n
            self.box(ASHLAR[2] if stone else OAK,x,y,.41,.20,.20,.78)
            self.box(CREAM if stone else DARK,x,y,.805,.26,.26,.092)
        for z in (.31,.61):
            self.rod(OAK,(x1,y1,z),(x2,y2,z),.058,sides=5)
        self.solid((x1+x2)/2,(y1+y2)/2,abs(x2-x1)+.21,abs(y2-y1)+.21)

    def yard(self):
        edge=self.w/2-.32
        front=-self.d/2+.33
        back=self.front-.05
        stone=self.level>=5
        self.box(GRASS,0,(front+back)*.5,.015,2*edge,back-front,.040)
        self.box(FLOOR,0,(front+back)*.5,.071,2*edge-.20,back-front-.16,.050)
        for i in range(60):
            x=self.rng.uniform(-edge+.16,edge-.16)
            y=self.rng.uniform(front+.14,back-.10)
            self.box((FLOOR,'#b39766','#9e8155')[i%3],x,y,.101,.05+self.rng.random()*.16,.061,.012)
        for sign in (-1,1):
            self.fence(sign*edge,front,sign*edge,back,stone)
            self.fence(sign*edge,front,sign*1.00,front,stone)
            self.fence(sign*edge,back,sign*(self.span/2-.12),back,stone)
            x=sign*(edge-.75)
            self.box(DARK,x,back-.38,.24,.70,.41,.36)
            self.box('#508887',x,back-.38,.442,.57,.27,.027)
            self.solid(x,back-.38,.70,.41)
            for dx in (-.29,.23):
                with self.at(x+dx,back+.48,angle=sign*.13):
                    self.box(HAY,0,0,.245,.46,.54,.34)
                    for i in (-1,1):self.box('#80603c',i*.14,0,.42,.031,.54,.023)
        if self.level>=6:self.paving(0,front+.38,2.0,.70)
        if self.level>=9:
            for s in (-1,1):
                self.column(s*.97,front,.06,1.65 if self.level==10 else 1.04,.126,True)
                self.lamp(s*(1.32 if self.level==10 else .97),front,1.14)
        if self.level==10:
            self.archway(0,front,1.64,1.68,.49,.30,True)
            self.crest(0,front-.20,2.27,.185)

    def canopy(self,collection):
        width=self.w-1.01
        y=self.horse_row
        front,back=y-1.27,y+1.38
        tall=3.27+self.level*.077
        low=tall-.38
        trim=GOLD if self.level>=9 else OAK
        # Cantilever the front eave so an open row of horses remains visible.
        posts=(-width*.46,0,width*.46) if self.level<6 else (-width*.46,-width*.15,width*.15,width*.46)
        for x in posts:
            yy=back+.15
            self.box(OAK,x,yy,low/2,.19,.22,low)
            if self.level>=5:
                self.box(ASHLAR[2],x,yy,.20,.34,.38,.38)
                self.box(CREAM,x,yy,.39,.39,.40,.075)
            self.rod(OAK,(x,yy,low-.68),(x,front+.47,tall-.10),.072)
            self.solid(x,yy,.34 if self.level>=5 else .19,.38 if self.level>=5 else .22)
        self.box(OAK,0,back,low-.055,width+.04,.19,.16)
        self.box(trim,0,front,tall-.067,width+.06,.095,.105)
        roof=Architecture(self.level)
        roof.mesh(DARK,[(-width/2,front,tall-.057),(width/2,front,tall-.057),
                        (width/2,back,low-.057),(-width/2,back,low-.057)],[(0,1,2,3),(3,2,1,0)])
        count=round(width/.39)
        for row in range(5):
            a,b=max(front,front+(back-front)*row/5-.044),front+(back-front)*(row+1)/5
            za=tall+(low-tall)*(a-front)/(back-front)
            zb=tall+(low-tall)*(b-front)/(back-front)
            for i in range(count):
                left=width*(i/count-.5)+.008
                right=width*((i+1)/count-.5)-.008
                color=self.roofs[(row*3+i+self.rng.randrange(3))%len(self.roofs)]
                roof.mesh(color,[(left,a,za),(right,a,za),(right,b,zb),(left,b,zb)],
                          [(0,1,2,3),(3,2,1,0)])
        for obj in roof.instantiate(collection,'Cobertura do pátio'):
            obj['stableCanopy']=True

    def build(self,collection):
        self.barn()
        self.wings()
        self.yard()
        self.canopy(collection)
        self.instantiate(collection,TITLES[self.level-1])


def linear(value):
    value=int(value,16)/255
    return value/12.92 if value<=.04045 else ((value+.055)/1.055)**2.4


def rgb(color):
    return tuple(linear(color[i:i+2]) for i in (0,2,4))


def horse_mesh(source,palette,cache):
    if (source,palette) in cache:return cache[source,palette]
    mesh=source.copy()
    shades=[(rgb(key),rgb(value)) for key,value in zip(('965c38','b8784d','633b2b'),palette)]
    for attr in mesh.color_attributes:
        for vertex in attr.data:
            current=tuple(vertex.color[:3])
            for old,new in shades:
                tint=current[0]/old[0]
                if .92<tint<1.08 and all(abs(a-b*tint)<.0045 for a,b in zip(current[1:],old[1:])):
                    vertex.color=(*(channel*tint for channel in new),1)
                    break
    cache[source,palette]=mesh
    return mesh


def add_costume(collection,joints,level):
    body,head,neck=(Architecture(level) for _ in range(3))
    cloth=WINE if level<8 else BLUE
    trim=GOLD if level>=7 else LINEN
    if level>=2:
        for s in (-1,1):
            panel=[(s*.30,.02,1.74),(s*.30,.81,1.61),(s*.37,.89,1.31),
                   (s*.399,.79,.94 if level>=8 else 1.13),(s*.421,.20,1.09 if level>=7 else 1.24),
                   (s*.415,-.07,1.51)]
            body.mesh(cloth,panel,[(0,1,2),(0,2,5),(2,3,4,5),(2,1,0),(5,2,0),(5,4,3,2)])
            for a,b in zip(panel,panel[1:]+panel[:1]):body.rod(trim,a,b,.018 if level<7 else .025, sides=6)
            if level>=7:
                x=s*.437
                y=.45
                z=1.32
                body.mesh(GOLD,[(x,y-.12,z),(x,y,z+.14),(x,y+.12,z),(x,y,z-.14)],[(0,1,2,3),(3,2,1,0)])
    if level>=3:
        for s in (-1,1):
            body.rod(HARNESS,(s*.22,.37,1.82),(s*.44,.34,1.21),.032)
            body.ball(trim,s*.438,.335,1.24,.02,.065,.09)
            head.ball(trim,s*.138,-.29,-.046,.025,.057,.042)
    if level>=5:
        steel=PALE if level>=7 else STEEL
        for s in (-1,1):
            body.ball(steel,s*.245,-.632,1.47,.179,.253,.196)
            body.rod(trim,(s*.388,-.665,1.42),(s*.334,-.79,1.57),.023)
            if level>=7:
                for i in range(2+(level>=8)):
                    neck.ball(steel,s*(.165-i*.014),-.225+i*-.045,.18+i*.123,.10,.149,.109)
                    neck.ball(trim,s*(.262-i*.015),-.273+i*-.044,.147+i*.12,.014,.044,.025)
            if level>=8:
                for i in range(3+(level>=9)):
                    body.ball(STEEL if i%2 else PALE,s*(.265+i*.037),.83+i*.076,1.43-i*.072,.089,.135,.084)
                    body.ball(trim,s*(.303+i*.039),.868+i*.077,1.44-i*.072,.024,.034,.026)
    if level>=6:
        plate=[(-.097,-.08,.252),(.097,-.08,.252),(.079,-.269,.084),(.062,-.397,-.014),
               (0,-.469,-.037),(-.062,-.397,-.014),(-.079,-.269,.084),(0,-.279,.162)]
        head.mesh(PALE,plate,[(0,1,7),(1,2,7),(2,3,4,7),(4,5,6,7),(6,0,7)])
        for a,b in zip(plate[:7],plate[1:7]+plate[:1]):head.rod(trim,a,b,.014)
        head.ball(GOLD,0,-.285,.169,.044,.045,.019)
    if level>=9:
        head.rod(GOLD,(0,.045,.259),(0,.080,.43),.032,.019)
        for i in range(4):
            head.ball(CRIMSON if level==9 else BLUE,0,.02+i*.082,.433+i*.019,.038,.089,.059)
    if level==10:
        for s in (-1,1):
            neck.rod(GOLD,(s*.205,-.300,.45),(s*.192,-.413,.51),.030)
            body.rod(GOLD,(s*.39,-.802,1.47),(s*.403,-.551,1.48),.029)
    for section,name,label in ((body,'Body','Manta e peitoral'),(head,'Head','Cabeçada'),(neck,'Neck','Armadura do pescoço')):
        for part in section.instantiate(collection,label):part.parent=joints[name]


def animate_horse(joints,index):
    """Ten seconds in place at 24 FPS. Hooves stay planted except for one brief paw."""
    delay=index*8
    glance=-1 if index%2 else 1
    front='FL' if index%2==0 else 'FR'

    def cycle(joint,keys):
        obj=joints[joint]
        obj.animation_data_clear()
        for frame,angles in keys:
            obj.rotation_euler=angles
            obj.keyframe_insert(data_path='rotation_euler',frame=frame,group=joint)
        data=obj.animation_data
        action=data.action
        action.name=f'{HORSE_CLIP}_{joint}'
        slot=data.action_slot
        for layer in action.layers:
            for strip in layer.strips:
                bag=strip.channelbag(slot)
                if bag:
                    for curve in bag.fcurves:
                        for key in curve.keyframe_points:
                            key.interpolation='BEZIER'
                            key.handle_left_type=key.handle_right_type='AUTO_CLAMPED'
        track=data.nla_tracks.new()
        track.name=HORSE_CLIP
        strip=track.strips.new(action.name,1,action)
        strip.action_slot=slot
        data.action=None

    rest=(0,0,0)
    cycle('Neck',[(1,rest),(26+delay,(.025,.02*glance,.05*glance)),
                  (53+delay,(-.045,.015*glance,.09*glance)),(81+delay,rest),
                  (112+delay,(.46,0,-.07*glance)),(136+delay,(.44,0,-.10*glance)),
                  (149+delay,(.47,.01,-.08*glance)),(175+delay,rest),(LOOP_END,rest)])
    cycle('Head',[(1,rest),(33+delay,(-.045,0,.14*glance)),
                  (64+delay,(.034,-.085*glance,.12*glance)),(85+delay,rest),
                  (119+delay,(.19,0,.055*glance)),(142+delay,(.215,.025,-.065*glance)),
                  (160+delay,(.11,0,.025*glance)),(179+delay,rest),(LOOP_END,rest)])
    cycle('Tail',[(1,rest),(19+delay,(.045,0,.13)),(32+delay,(.16,0,-.33)),
                  (52+delay,(.035,0,.19)),(76+delay,rest),(123+delay,(.07,0,-.10)),
                  (139+delay,(.19,0,.37)),(152+delay,(.10,0,-.23)),
                  (174+delay,(.03,0,.12)),(204+delay,rest),(LOOP_END,rest)])
    for joint,lift,fold,land in (('Leg',-.13,.03,-.06),('Joint',.48,.62,.14),('Hoof',-.24,-.30,-.11)):
        cycle(joint+front,[(1,rest),(185+delay,rest),(191+delay,(lift,0,0)),
                           (197+delay,(fold,0,0)),(203+delay,(land,0,0)),
                           (209+delay,rest),(LOOP_END,rest)])


def add_horse(collection,source,cache,level,index,x,y):
    root=bpy.data.objects.new('Cavalo no cercado',None)
    collection.objects.link(root)
    root.location=(x,y,.098)
    root.rotation_euler.z=(.94 if index%2==0 else -.94)
    root.scale=(1+level*.015,)*3
    root['stableHorse']=index
    options=(CHESTNUT,LIVER,GREY,BLACK)
    palette=options[(index+level//3)%len(options)]
    joints={}

    def copy(parent,src):
        obj=src.copy()
        obj.parent=parent
        if src.type=='MESH':obj.data=horse_mesh(src.data,palette,cache)
        if src.type=='EMPTY' and '__' in src.name:
            tag=src.name.split('__',1)[1]
            if '_' not in tag:
                obj.rotation_mode='XYZ'
                obj.rotation_euler=(0,0,0)
                joints[tag]=obj
        collection.objects.link(obj)
        for child in src.children:copy(obj,child)

    copy(root,source)
    add_costume(collection,joints,level)
    animate_horse(joints,index)


def build(reset=True,render=True):
    if reset:
        bpy.ops.wm.read_factory_settings(use_empty=True)
    else:
        bpy.context.window.scene=bpy.data.scenes.new('Valdória · Estábulos')
    scene=bpy.context.scene
    scene.name='Valdória · Estábulos'
    scene.render.fps=24
    scene.frame_end=LOOP_END
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'src'/'assets'/'moradores-e-carroca.glb'))
    source=bpy.data.objects['horse']
    imported=list(scene.objects)
    cache={}
    data=[]
    for level in range(1,11):
        collection=bpy.data.collections.new(f'Estábulo Nível {level:02}')
        scene.collection.children.link(collection)
        model=Stable(level)
        model.build(collection)
        count=2 if level<=5 else 3 if level<10 else 4
        for i in range(count):
            x=model.w*((i+.5)/count-.5)*.85
            add_horse(collection,source,cache,level,i,x,model.horse_row)
        data.append(dict(w=model.w,d=model.d,solids=model.solids))
        scene.frame_set(1)
        bpy.ops.export_scene.gltf(filepath=str(ROOT/'src'/'assets'/f'stable-nivel-{level}.glb'),
                                  export_format='GLB',collection=collection.name,export_yup=True,
                                  export_extras=True,export_animation_mode='NLA_TRACKS',
                                  export_meshopt_compression_enable=True)
    for obj in imported:bpy.data.objects.remove(obj,do_unlink=True)
    (ROOT/'src'/'core'/'stable-layouts.json').write_text(
        '[\n'+',\n'.join('  '+json.dumps(item) for item in data)+'\n]\n',encoding='utf8',newline='\n')
    stage_surface(scene,TITLES,'Estábulo',pad=(20.10,15.10),columns=22.2,rows=17.6,scale=116,
                  target_height=2.75,resolution_y=960,label_scale=1.40,label_clearance=4.0)
    scene.eevee.taa_render_samples=20
    scene.render.filepath=str(ROOT/'models'/'estabulos-niveis-1-a-10.png')
    bpy.context.preferences.filepaths.save_version=0
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'models'/'estabulos-niveis-1-a-10.blend'),compress=True)
    if render:
        bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    build()

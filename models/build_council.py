"""Build the ten civic halls, shared material atlases, silhouettes and Blender reviews."""
import json
from math import atan2, cos, pi, sin
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0,str(Path(__file__).resolve().parent))
from build_housing import Architecture, CREAM, DARK, GOLD, IVORY, OAK, ROOT, stage_surface
from build_noble_houses import ASHLAR, MARBLE, NobleArchitecture

TITLES=('Conselho da Aldeia','Sede Comunitária','Câmara da Vila','Conselho Municipal','Paço Municipal',
        'Grande Câmara do Conselho','Conselho da Nobreza','Palácio do Alto Conselho','Conselho Real',
        'Palácio do Conselho Imperial')
PLOTS=((13,11),)*5+((17,14),(19,16),(23,19),(26,21),(30,24))
SIZES=((5.5,4.3,2.48),(6.1,4.45,3.32),(6.77,4.79,4.16),(6.51,4.73,4.88),(6.58,4.82,5.67),
       (8.15,5.94,6.38),(9.13,6.62,7.18),(10.82,7.59,8.13),(12.15,8.75,9.24),(14.31,9.85,10.72))
BUDGETS=(8000,8000,8000,15000,15000,15000,25000,25000,25000,40000)
BLUE=('#233c52','#2b4863','#345573','#3e6381','#486d8d')
RED, RED_DARK, PLASTER='#913947','#642d3e','#c4ad86'
HOLLOW, AMBER, TURQUOISE, VIOLET='#2b3039','#e6b36c','#4e9198','#8a6995'
WATER, LIGHT, BRASS, GRASS='#429495','#f1ca89','#ad814d','#61774d'
METALS={GOLD,BRASS}
SWATCH=8


def clean_mesh(mesh):
    """Keep outward normals on volume islands and preserve deliberate open panels."""
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.dissolve_degenerate(bm,dist=.00005,edges=list(bm.edges))
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    pending=set(bm.faces)
    while pending:
        face=pending.pop()
        region=[face]
        for item in region:
            for edge in item.edges:
                for other in edge.link_faces:
                    if other in pending:
                        pending.remove(other)
                        region.append(other)
        if all(edge.is_manifold for item in region for edge in item.edges):
            bmesh.ops.recalc_face_normals(bm,faces=region)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


class Atlas:
    def __init__(self,colors):
        self.colors=sorted(colors)
        self.side=8 if len(colors)<=64 else 16
        self.cells={color:(index%self.side,index//self.side) for index,color in enumerate(self.colors)}
        size=self.side*SWATCH
        image=bpy.data.images.new('T_Council_Albedo',width=size,height=size,alpha=False)
        image.colorspace_settings.name='sRGB'
        pixels=[]
        for y in range(size):
            for x in range(size):
                index=y//SWATCH*self.side+x//SWATCH
                color=self.colors[min(index,len(self.colors)-1)]
                rgb=[int(color[i:i+2],16)/255 for i in (1,3,5)]
                grain=1+.034*sin(x*8.3+y*6.7)+.023*cos(x*2.9-y*4.1)
                pixels.extend([min(1,c*grain) for c in rgb]+[1])
        image.pixels.foreach_set(pixels)
        image.pack()
        self.materials={}
        for key,metallic,roughness in (('M_Council_Masonry',0,.82),('M_Council_Gilding',.54,.37)):
            mat=bpy.data.materials.new(key)
            mat.use_nodes=True
            tree=mat.node_tree
            shader=next(node for node in tree.nodes if node.type=='BSDF_PRINCIPLED')
            shader.inputs['Metallic'].default_value=metallic
            shader.inputs['Roughness'].default_value=roughness
            node=tree.nodes.new('ShaderNodeTexImage')
            node.image=image
            tree.links.new(node.outputs['Color'],shader.inputs['Base Color'])
            self.materials[bool(metallic)]=mat

    def pack(self,kit,collection,label):
        for metallic,mat in self.materials.items():
            vertices,faces,swatches=[],[],[]
            for (_,color),(points,polys) in kit.parts.items():
                if (color in METALS)!=metallic:continue
                first=len(vertices)
                vertices.extend(points)
                faces.extend([tuple(first+i for i in face) for face in polys])
                swatches.extend([color]*len(polys))
            if not faces:continue
            mesh=bpy.data.meshes.new(label+('_metal' if metallic else '_stone'))
            mesh.from_pydata(vertices,[],faces)
            mesh.validate()
            mesh.update()
            mesh.materials.append(mat)
            uv=mesh.uv_layers.new(name='UVMap').data
            for face,color in zip(mesh.polygons,swatches):
                ix,iy=self.cells[color]
                axes=sorted(range(3),key=lambda i:abs(face.normal[i]))[:2]
                points=[mesh.vertices[i].co for i in face.vertices]
                mins=[min(point[a] for point in points) for a in axes]
                spans=[max(.0001,max(point[a] for point in points)-low) for a,low in zip(axes,mins)]
                for loop,point in zip(face.loop_indices,points):
                    u,v=((point[a]-low)/span for a,low,span in zip(axes,mins,spans))
                    uv[loop].uv=((ix+.17+.66*u)/self.side,(iy+.17+.66*v)/self.side)
            clean_mesh(mesh)
            yield mesh


class Council(NobleArchitecture):
    def __init__(self,level,far=False):
        super().__init__(level)
        self.level=level
        self.rng.seed(41204+level)
        self.w,self.d=PLOTS[level-1]
        self.hw,self.hd,self.h=SIZES[level-1]
        self.back=self.d*.145
        self.front=self.back-self.hd/2
        self.far=far
        self.gilt=level>=7
        self.solids=[]
        self.effects=[]
        self.glow=Architecture(level)
        self.roofrise=1+level*.142

    def solid(self,x,y,w,d):
        self.solids.append([round(x,3),round(-y,3),round(w,3),round(d,3)])

    def stone(self,w,d,h,pale=False,z=.15):
        shade=MARBLE if pale else ASHLAR
        self.box(shade[1],0,0,(z+h)*.5,w,d,h-z)
        if self.far:return
        rows=max(2,round((h-z)/(.52 if self.level<6 else .69)))
        for turn,span,depth in ((0,w,d),(pi,w,d),(pi/2,d,w),(-pi/2,d,w)):
            n=max(2,round(span/(.74 if self.level<4 else .94)))
            with self.at(angle=turn):
                for j in range(rows):
                    a=z+(h-z)*j/rows+.025
                    b=z+(h-z)*(j+1)/rows-.023
                    cuts=[-span/2]+[span*((i+((-.27 if j%2 else .27)+self.rng.uniform(-.13,.13)))/n-.5) for i in range(1,n)]+[span/2]
                    for l,r in zip(cuts,cuts[1:]):
                        y=-depth/2-self.rng.uniform(.015,.043)
                        self.mesh(shade[2+self.rng.randrange(3)],[(l+.018,y,a),(r-.018,y,a+.010),
                                  (r-.021,y,b),(l+.023,y,b-.012)],[(0,1,2,3)])
        self.band(w,d,h-.12,shade[3],.15)

    def roof_shell(self,w,d,z,rise,hip=.24,dome=False):
        if dome:
            n=3 if self.far else 7
            rings=[(0,BLUE[1])]
            for k in range(n):
                if not self.far and k%2==0:
                    rings.extend([(k/n+.023,GOLD if self.gilt else BLUE[0]),
                                  (k/n+.047,BLUE[(k+2)%5])])
                rings.append(((k+1)/n,BLUE[(k+1)%5]))
            def row(t):
                r=w*.5*max(.034,cos(t*pi/2)**.72)
                return [(r*cos(i*pi/8),r*sin(i*pi/8),z+t*rise) for i in range(16)]
            for (a,_),(b,color) in zip(rings,rings[1:]):
                self.mesh(color,row(a)+row(b),[(i,(i+1)%16,(i+1)%16+16,i+16) for i in range(16)])
            self.mesh(BLUE[0],row(1),[tuple(range(16))])
            return
        corners=[(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]
        ridge=[(-w*(.5-hip),0),(w*(.5-hip),0),(w*(.5-hip),0),(-w*(.5-hip),0)]
        trim=GOLD if self.gilt else BLUE[0]
        for i,(a,c) in enumerate(zip(corners,ridge)):
            b,e=corners[(i+1)%4],ridge[(i+1)%4]
            def point(u,t,off=0):
                return ((a[0]+u*(b[0]-a[0]))*(1-t)+(c[0]+u*(e[0]-c[0]))*t,
                        (a[1]+u*(b[1]-a[1]))*(1-t)+(c[1]+u*(e[1]-c[1]))*t,z+rise*t+off)
            self.mesh(BLUE[1],(point(0,0),point(1,0),point(1,1),point(0,1)),[(0,1,2,3)] if c!=e else [(0,1,2)])
            if self.far:continue
            rows=1+round(rise/(.53 if self.level>=9 else .46))
            for row in range(rows):
                lo,hi=row/rows,(row+1)/rows
                count=max(2,round((w if i%2==0 else d)/(.69 if self.level>=9 else .59)))
                cuts=[0]+[(j+(.27 if row%2 else -.23))/count for j in range(1,count)]+[1]
                for l,r in zip(cuts,cuts[1:]):
                    p=(point(l,lo,.076),point(r-.004,lo,.067),point(r-.004,hi,.026),point(l,hi,.026))
                    self.mesh(self.rng.choice(BLUE),p+((p[0][0],p[0][1],p[0][2]-.06),(p[1][0],p[1][1],p[1][2]-.06)),
                              [(0,1,2,3),(1,0,4,5)])
            self.rod(trim,point(0,0),point(1,0),.071,sides=5)
            if hip:self.rod(trim,point(0,0),point(0,1),.054,sides=5)
        if not self.far:self.rod(trim,(*ridge[0],z+rise),(*ridge[1],z+rise),.089,sides=6)

    def aperture(self,x,y,z,w,h,kind='glass',pointed=False):
        if self.far:
            self.box(BLUE[1] if kind!='door' else DARK,x,y-.058,z+h*.48,w*.86,.035,h*.85)
            return
        opening=kind=='door'
        arch=lambda a,b: ([(x-a/2,z),(x+a/2,z)]+
             [(x+cos(i*pi/8)*a/2,z+b*(.68+.32*(1-abs(cos(i*pi/8))**.86 if pointed else sin(i*pi/8)))) for i in range(9)])
        self.prism(IVORY if self.level>=3 else OAK,arch(w+.20,h+.16),.17,y-.052)
        self.prism(HOLLOW,arch(w,h),.089,y-.152)
        self.prism(OAK if opening else BLUE[1],arch(w*.86,h*.94),.04,y-.204)
        if opening:
            for i in (-2,-1,0,1,2):self.box(DARK,x+i*w*.153,y-.229,z+h*.36,.022,.03,h*.70)
            for k in (.25,.63):self.box(BRASS,x,y-.247,z+h*k,w*.81,.05,.063)
            self.ball(GOLD,x+w*.25,y-.28,z+h*.45,.055,.03,.052)
        else:
            self.box(OAK if self.level<3 else BRASS,x,y-.231,z+h*.40,.042,.05,h*.81)
            self.box(BRASS,x,y-.237,z+h*.55,w*.78,.05,.043)
            for i,s in enumerate((-1,1)):
                for j in (0,1):
                    u=x+w*s*.185
                    zz=z+h*(.23+j*.39)
                    color=(TURQUOISE,VIOLET,AMBER,RED)[(i+2*j)%4] if kind=='vitrail' else AMBER
                    self.prism(color,[(u-w*.10,zz),(u,zz+h*.12),(u+w*.10,zz),(u,zz-h*.12)],.010,y-.240)
                    with self.glow.at(*self.offset[:3],angle=self.current_angle):
                        self.glow.prism(LIGHT,[(u-w*.071,zz),(u,zz+h*.085),(u+w*.071,zz),(u,zz-h*.085)],.008,y-.251)

    @property
    def current_angle(self):
        return atan2(self.offset[4],self.offset[3])

    def hall(self):
        w,d,h=self.hw,self.hd,self.h
        with self.at(0,self.back):
            if self.level<=2:
                self.box(PLASTER,0,0,h*.52,w,d,h-.10)
                if self.level==2:self.stone(w+.074,d+.074,1.21)
                if not self.far:
                    self.pad(w+.31,d+.24)
                    self.timber(w,d,1.18 if self.level==2 else .16,h,1.55,OAK,True,((0,.89),))
            else:
                self.stone(w,d,h,self.level>=7)
                if not self.far:self.band(w,d,.18)
            self.roof_shell(w+.62,d+.52,h+.02,self.roofrise,0 if self.level in (1,3,6,8) else .21)
            if self.level==2:
                with self.at(-1.03,.30):
                    self.stone(w*.50,d*.60,h+.90,True,z=h-.04)
                    self.roof_shell(w*.53,d*.67,h+.96,.76,.16)
            y=-d/2-.02
            self.aperture(0,y,1.09 if self.level==10 else .17,
                          2.88 if self.level==10 else 1.08+min(self.level,9)*.18,
                          2.87 if self.level==10 else 1.60+self.level*.135,'door',self.level>=6)
            for k in range(1 if self.level<3 else 2 if self.level<5 else 3):
                for s in (-1,1):
                    self.aperture(s*w*.30,y,.67+k*(h-.58)/3,min(1.38,w*.12),.87+self.level*.055,
                                  'vitrail' if self.level>=5 else 'glass',self.level>=6)
            if self.level>=6 and not self.far:
                for s in (-1,1):
                    with self.at(s*w/2,.02,angle=s*pi/2):
                        self.aperture(d*.23,0,h*.36,1.06,1.78,'vitrail',True)
                        self.aperture(-d*.23,0,h*.36,1.06,1.78,'vitrail',True)
        self.solid(0,self.back,w,d)

    def wing(self,s,w,d,h):
        x=s*(self.hw/2+w*.25)
        y=self.back+.29
        with self.at(x,y):
            self.stone(w,d,h,self.level>=6)
            self.roof_shell(w+.36,d+.40,h+.033,.68+self.level*.064,.24)
            self.aperture(0,-d/2-.02,.95,w*.38,1.06,'vitrail' if self.level>=5 else 'glass',self.level>=6)
            if h>3.9:self.aperture(0,-d/2-.02,h*.61,w*.38,1.10,'vitrail',self.level>=6)
        self.solid(x,y,w,d)

    def tower(self,x,y,r,h,style,clock=False):
        with self.at(x,y):
            if style in ('spire','dome'):
                for i in range(3 if self.far else 7):
                    n=3 if self.far else 7
                    self.ring((MARBLE if self.gilt else ASHLAR)[1+i%3],0,0,h*i/n,r*(1.03-i*.007),r*(1.03-(i+1)*.007),h/n-.008,12)
                self.ring(CREAM,0,0,h-.095,r*.99,r*1.10,.17,12)
                if style=='dome':self.roof_shell(r*2.32,r*2.32,h+.05,r*1.16,True,True)
                else:
                    self.ring(BLUE[1],0,0,h+.05,r*1.14,.044,r*1.76,12)
                    if not self.far:
                        for k in range(1,5):
                            rr=r*(1.14-k*.20)
                            self.ring(BLUE[k%5],0,0,h+.06+r*k*.30,rr,rr-.027,.075,12)
                if not self.far:self.ball(GOLD,0,0,h+.145+r*(1.16 if style=='dome' else 1.76),.085,.085,.15)
            else:
                self.stone(r*2,r*2,h,self.gilt)
                self.roof_shell(r*2.33,r*2.34,h+.026,r*(1.22 if style=='belfry' else .87),.31)
            if not self.far:
                self.aperture(0,-r-.018,h*(.69 if style in ('dome','spire') else .43),r*.78,r*.97,
                              'vitrail' if self.level>=5 else 'glass',self.level>=6)
                if clock:
                    self.clock(x,y-r-.23,h*(.91 if self.level>=9 else .86),r*.58)
                elif style=='belfry':
                    self.effects.append(('bell',x,y-r-.26,h*.76,r*.46))
                if style in ('dome','spire') and self.level>=8:
                    self.ring(GOLD,0,0,h-.32,r*.99,r*.99,.065,12)
        self.solid(x,y,r*2,r*2)

    def clock(self,x,y,z,r):
        with self.at(0,0):
            self.rod(GOLD,(0,-self.clock_depth+.08,z),(0,-self.clock_depth,z),r*1.09,sides=20)
            self.rod(IVORY,(0,-self.clock_depth,z),(0,-self.clock_depth-.04,z),r,sides=20)
            for j in range(12):
                a=j*pi/6
                self.ball(HOLLOW,r*.81*sin(a),-self.clock_depth-.066,z+r*.81*cos(a),.027,.012,.033)
        self.effects.extend([('hour',x,y-.081,z,r*.50),('minute',x,y-.154,z,r*.76)])

    def stairs_front(self,x,y,w,n):
        with self.at(x,y):
            for i in range(n):
                lift=.14+i*.14
                self.box(MARBLE[2+i%3],0,i*.25,lift/2,w-i*.015,.268,lift)
            if not self.far and n>3:
                for s in (-1,1):
                    color=BRASS if self.gilt else IVORY
                    cx=s*(w/2-.088)
                    self.rod(color,(cx,-.04,.40),(cx,(n-1)*.25,n*.14+.38),.038,sides=6)
                    for at,height in ((-.03,.14),((n-1)*.25,n*.14)):
                        self.rod(color,(cx,at,height-.021),(cx,at,height+.365),.031,sides=6)
        self.solid(x,y+(n-1)*.125,w,.25*n+.12)

    def balcony(self,y,z,w,arches=False):
        self.box(IVORY,0,y+.13,z,w,1.42,.25)
        if self.far:return
        color=BRASS if self.gilt else OAK
        self.rod(color,(-w*.49,y-.59,z+.82),(w*.49,y-.59,z+.82),.046,sides=5)
        count=max(2,round(w/.40))
        for i in range(count+1):
            x=w*.98*(i/count-.5)
            self.rod(color,(x,y-.59,z+.11),(x,y-.59,z+.82),.025,sides=5)
        for s in (-1,1):self.column(s*w*.39,y-.41,.14,z-.23,.17,self.gilt)
        if arches:self.loggia(y-.35,z+.17,w*.90,3,z+2.15,self.gilt)

    def plaque(self,y,z,r):
        self.prism(GOLD,[(-r,z+r),(r,z+r),(r*.79,z-r*.19),(0,z-r),(-r*.79,z-r*.19)],.084,y)
        r*=.83
        self.prism(RED_DARK,[(-r,z+r),(r,z+r),(r*.79,z-r*.19),(0,z-r),(-r*.79,z-r*.19)],.028,y-.055)
        for s in (-1,1):
            self.rod(GOLD,(0,y-.078,z-r*.35),(s*r*.53,y-.078,z+r*.26),r*.08,sides=5)
            self.ball(GOLD,s*r*.33,y-.083,z+r*.07,r*.18,.024,r*.26,tilt=s*r*.08)
        self.ball(GOLD,0,y-.089,z+r*.52,r*.15,.029,r*.16)

    def statue(self,x,y,scale=1):
        with self.at(x,y):
            self.box(MARBLE[1],0,0,.25,.74*scale,.68*scale,.46)
            self.box(MARBLE[3],0,0,.49,.81*scale,.73*scale,.105)
            self.ring(MARBLE[4],0,0,.54,.31*scale,.22*scale,.83*scale,9)
            self.ball(IVORY,0,0,.61+scale*.97,.18*scale,.16*scale,.21*scale)
            self.rod(MARBLE[4],(-.18*scale,-.05,.61+scale*.63),(.13*scale,-.27,.62+scale*.47),.083*scale)
            self.box(BRASS,.10,-.28,.58+scale*.49,.32*scale,.079,.32*scale)
        self.solid(x,y,.77*scale,.74*scale)

    def court(self):
        f=self.front
        y=-self.d/2+.73
        n=2 if self.level<3 else 3 if self.level<5 else 5 if self.level<8 else 7
        if self.level==10:
            for s in (-1,1):
                self.stairs_front(s*1.66,f-1.77,2.37,n)
            self.box(IVORY,0,f-.56,1.03,5.96,1.31,.27)
        elif self.level>1:self.stairs_front(0,f-(n*.25+.46),1.37+self.level*.26,n)
        if self.far:return
        self.box(MARBLE[1],0,(f+y)/2,.027,1.49+self.level*.37,f-y,.049)
        for j in range(int((f-y)*2)):
            self.box(MARBLE[2+j%3],0,y+j*.49,.062,1.44+self.level*.37,.478,.039)
        for s in (-1,1):
            x=s*(1.72+self.level*.23)
            if self.level<=2:
                self.box(OAK,s*1.66,f-.79,.378,.93,.32,.11)
                for u in (-.32,.32):self.box(DARK,s*1.66+u,f-.79,.19,.11,.20,.37)
            if self.level>=3:
                self.box(ASHLAR[3],x,y+.25,.073,1.07+self.level*.137,.84,.13)
                self.hedge(x,y+.25,4 if self.level<7 else 6,.66+self.level*.091)
            if self.level>=6:self.statue(s*(2.06+self.level*.23),f-1.91,.62+self.level*.052)
            if self.level>=8:self.column(s*self.hw*.43,f-1.11,.15,2.05,.23,True)
            if self.level>=2:self.effects.append(('flame',s*(.92+self.level*.11),f-.32,1.08+self.level*.048,.18))
        if 5<=self.level<=8:
            self.fountain(0,y+.42,.64+self.level*.048)
            self.solid(0,y+.42,1.34,1.34)
        if self.level>=9:
            for s in (-1,1):
                self.fountain(s*(3.3+self.level*.14),y+1.13,1.22 if self.level==10 else .98)
                self.solid(s*(3.3+self.level*.14),y+1.13,1.65,1.65)
        if self.level==10:
            for s in (-1,1):
                x=s*6.86
                for o in (1.98,3.81):
                    self.box(IVORY,x,y+o,.095,2.25,1.03,.16)
                    self.box(GRASS,x,y+o,.176,2.14,.92,.047)
                    self.hedge(x,y+o-.33,6,1.76)
                    self.boxwood(x-s*.54,y+o+.12,.17,.76,True)

    def design(self):
        l=self.level
        self.hall()
        if l>=4:
            for s in (-1,1):self.wing(s,self.w*(.225 if l<6 else .249),self.hd*.78,self.h*(.54 if l<7 else .65))
        if l==3:self.tower(-4.20,self.back+.26,.66,4.92,'belfry')
        if 4<=l<=5:
            self.clock_depth=.88
            self.tower(0,self.back-.60,.67,self.h+2.24,'square',True)
        if l>=5:
            for s in (-1,1):
                self.tower(s*(self.w*.371),self.back-.90,.62+self.w*.023,self.h*(.84 if l<7 else 1.05),
                           'square' if l==5 else 'dome' if l>=9 else 'spire')
        if l>=7:
            for s in (-1,1):
                self.tower(s*self.w*.326,self.back+self.hd*.38,.78+self.w*.02,self.h+1.08,
                           'dome' if l==10 else 'spire')
        if l==8:
            self.tower(0,self.back+.28,1.69,self.h+1.96,'dome')
        if l>=9:
            self.clock_depth=1.61 if l==9 else 2.12
            self.tower(0,self.back+1.26,1.39 if l==9 else 1.89,self.h+(4.48 if l==9 else 6.18),'square',True)
            self.tower(0,self.back+1.26,1.02 if l==9 else 1.69,self.h+(5.32 if l==9 else 7.48),'dome')
        if l in (3,5,6,7,8,9,10):
            self.balcony(self.front-.28,2.53+l*.182,self.hw*(.43 if l<7 else .52),l>=8)
            if l>=9:self.balcony(self.front-.18,5.32+l*.13,self.hw*.43)
        if not self.far:
            f=self.front
            if l in (2,4,7,10):self.portico(f-.41,1.94+l*.133,w=1.72+l*.144,d=.64,gilt=self.gilt,pediment=l!=7)
            if l>=3:self.plaque(f-.248,self.h*(.69 if l<6 else .79),.33+l*.061)
            else:self.plaque(f-.31,1.69+l*.45,.30)
            if l>=8:
                for s in (-1,1):
                    x=s*(self.hw/2-.19)
                    self.box(IVORY,x,f-.21,self.h*.33,.42,.59,self.h*.63)
                    self.rod(MARBLE[3],(x,f-1.11,.58),(x,f-.20,self.h*.64),.14,sides=6)
                self.aperture(0,f-.015,self.h*.52,1.53+l*.105,self.h*.29,'vitrail',True)
            for s in (-1,1) if l>=4 else (1,):
                self.effects.append(('banner',s*(self.hw*(.408 if l>=8 else .36) if l>=3 else 1.50),
                                     f-.46,self.h*.89,.50+l*(.133 if l>=8 else .091)))
            if l<=2:self.effects.append(('bell',0,f-.50,2.39,.23))
            if l>=9:
                self.effects.append(('bell',0,self.back+1.26-(1.39 if l==9 else 1.89)-.28,self.h+2.8,.51))
        self.court()


def effects(kit,collection):
    for kind,x,y,z,scale in kit.effects:
        item=Architecture(kit.level)
        props={}
        if kind=='banner':
            for j in range(6):
                a,b=-scale*.44+scale*.88*j/6,-scale*.44+scale*.88*(j+1)/6
                for k in range(6):
                    u,v=k/6,(k+1)/6
                    p=lambda xx,t:(xx,-.028*sin(xx*6-t*1.1),-t*scale*1.48+.18*t**8*abs(xx)/scale)
                    item.mesh(GOLD if j in (0,5) or k==5 else RED,
                              [p(a,u),p(b,u),p(b,v),p(a,v)],[(0,1,2,3),(3,2,1,0)])
            props['councilBanner']=True
            kit.rod(BRASS,(x-scale*.55,y,z),(x+scale*.55,y,z),.035,sides=5)
            kit.rod(OAK,(x,y-.017,z),(x,y+.54,z),.044,sides=5)
        elif kind in ('hour','minute'):
            item.rod(HOLLOW,(0,0,-.052),(0,0,scale),.031 if kind=='hour' else .022,.018,sides=5)
            props['councilClock']=-.013 if kind=='hour' else -.156
        elif kind=='bell':
            item.ring(BRASS,0,0,-scale*.74,scale*.48,scale*.23,scale*.74,12)
            item.ring(GOLD,0,0,-scale*.80,scale*.51,scale*.50,.071,12)
            item.ball(HOLLOW,0,0,-scale*.86,scale*.10,scale*.10,scale*.14)
            kit.box(OAK,x,y+.08,z+.049,scale*1.19,.24,.088)
            props['councilBell']=True
        else:
            item.ball('#f0bc70',0,0,0,.076,.072,scale)
            props['watchFlame']=True
            props['councilLantern']=True
            kit.ring(BRASS,x,y,z-.20,.109,.109,.08,8)
            kit.rod(OAK,(x,y+.010,z-.159),(x,y+.37,z-.167),.042,sides=5)
        for obj in item.instantiate(collection,'Conselho_'+kind):
            obj.location=(x,y,z)
            for key,value in props.items():obj[key]=value
    kit.add_fountains(collection,'councilFountain')
    for obj in kit.glow.instantiate(collection,'Janelas do conselho'):
        obj['councilLight']=True
        obj.hide_render=True


def assemble(scene):
    kits=[]
    colors=set()
    for level in range(1,11):
        high,low=Council(level),Council(level,True)
        high.design()
        low.design()
        kits.append((high,low))
        colors.update(color for kit in (high,low) for (_,color) in kit.parts)
    atlas=Atlas(colors|{BRASS,OAK})
    rows=[]
    for high,low in kits:
        level=high.level
        collection=bpy.data.collections.new(f'Conselho Nível {level:02}')
        scene.collection.children.link(collection)
        effects(high,collection)
        for kit in (high,low):
            for mesh in atlas.pack(kit,collection,f'SM_Council_{level:02}'+('_LOD1' if kit.far else '_LOD0')):
                obj=bpy.data.objects.new(mesh.name,mesh)
                collection.objects.link(obj)
                if kit.far:obj['councilFar']=True
                else:obj['councilNear']=True
        for obj in collection.objects:
            if obj.type=='MESH':
                if not (obj.get('councilFar') or obj.get('councilNear')):clean_mesh(obj.data)
                obj.data.calc_loop_triangles()
        near=sum(len(obj.data.loop_triangles) for obj in collection.objects if obj.type=='MESH' and not obj.get('councilFar'))
        far=sum(len(obj.data.loop_triangles) for obj in collection.objects if obj.get('councilFar'))
        if near>BUDGETS[level-1] or not 0<far<near*.6:raise ValueError(f'Nível {level:02}: orçamento {near}/{far}')
        print(f'Nível {level:02} | {near} tris LOD0 | {far} tris LOD1 | {high.w} × {high.d} m')
        bpy.ops.export_scene.gltf(filepath=str(ROOT/'src'/'assets'/f'council_house_level_{level:02}.glb'),
                                  export_format='GLB',collection=collection.name,export_yup=True,export_extras=True,
                                  export_animations=False,export_meshopt_compression_enable=True)
        for obj in collection.objects:
            if obj.get('councilFar'):obj.hide_render=obj.hide_viewport=True
        rows.append(dict(w=high.w,d=high.d,solids=high.solids,triangles=near,lodTriangles=far))
    (ROOT/'src'/'core'/'council-layouts.json').write_text(
        '[\n'+',\n'.join('  '+json.dumps(row) for row in rows)+'\n]\n',encoding='utf8',newline='\n')


def build(save=True,standalone=False):
    scene=bpy.data.scenes.new('Valdória · Casa do Conselho')
    bpy.context.window.scene=scene
    assemble(scene)
    stage_surface(scene,TITLES,'Conselho',pad=(30.14,24.12),columns=35,rows=29,scale=183,
                  target_height=4.9,resolution_y=1020,label_scale=2.25,label_clearance=5)
    scene.eevee.taa_render_samples=20
    scene.render.filepath=str(ROOT/'models'/'conselho-niveis-1-a-10.png')
    if save:
        path=str(ROOT/'models'/'conselho-niveis-1-a-10.blend')
        if standalone:
            bpy.context.preferences.filepaths.save_version=0
            bpy.ops.wm.save_as_mainfile(filepath=path,compress=True)
        else:
            bpy.data.libraries.write(path,{scene},compress=True)
    return scene


def render(scene):
    bpy.ops.render.render(write_still=True)
    out=ROOT/'models'/'conselho-renders'
    out.mkdir(exist_ok=True)
    scene.render.resolution_x,scene.render.resolution_y=1040,824
    scene.eevee.taa_render_samples=18
    camera=scene.camera
    direction=Vector((.58,-.88,.64)).normalized()
    sets=[scene.collection.children[f'Conselho Nível {level:02}'] for level in range(1,11)]
    studio=scene.collection.children['Estúdio · Conselho']
    for obj in studio.objects:
        if obj.type in ('FONT','MESH'):obj.hide_render=True
    plinth=Architecture(1)
    plinth.box('#203438',0,0,-.44,420,420,.23)
    plinth.instantiate(studio,'Fundo individual')
    for j,collection in enumerate(sets):
        for other in sets:other.hide_render=other!=collection
        origin=next(obj.location.copy() for obj in collection.objects if obj.get('councilNear'))
        base=Architecture(j+1)
        base.box('#566a45',0,0,-.124,PLOTS[j][0]+.15,PLOTS[j][1]+.15,.245)
        base.box('#728452',0,0,-.031,*PLOTS[j],.067)
        ground=base.instantiate(studio,'Lote de apresentação')
        for obj in ground:obj.location=origin
        target=origin+Vector((0,0,2+(j+1)*.51))
        camera.location=target+direction*80
        camera.rotation_euler=(-direction).to_track_quat('-Z','Y').to_euler()
        camera.data.ortho_scale=max(15.2,PLOTS[j][0]*1.42)
        scene.render.filepath=str(out/f'conselho-nivel-{j+1:02}.png')
        bpy.ops.render.render(write_still=True)
        for obj in ground:bpy.data.objects.remove(obj,do_unlink=True)


if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    render(build(standalone=True))

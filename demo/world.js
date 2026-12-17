import * as T from 'three/webgpu'
import {woodland} from './forest.js'
import {streamSurface,reflectedBank} from './water.js'
import {studyTerrain,studySky} from './stage.js'
import {fieldPlan} from './field.js'
import survey from './feldrain.json' with {type:'json'}
import {stream,heightAt,scatter,talusFan} from '../src/index.js'
import {substrate,grading} from './ground.js'

const river=x=>3.93+.49*Math.sin(x*.82)+.17*Math.cos(2*x)+.07*Math.sin(3.1*x)
const trail=x=>6.47+.28*Math.sin(x*.62)+.15*Math.sin(1.81*x)
const fracture=()=>({id:'fall',source:[-1.72,1.48,.61],size:[1.67,.33,3.18]})
const clamp=v=>Math.max(0,Math.min(1,v))
function ground(x,z) {
  const d=Math.abs(z-river(x))
  const width=1.23+.18*Math.cos(x*1.9)+.081*Math.sin(x*4.1)+.088*Math.sin(7.7*z+x*.9)
  return -.29*clamp((width-d)*2.4)+.046*Math.sin(x*3+z)*Math.cos(3*z)+.045*Math.sin(x*1.7-z*.6)+
    Math.max(0,-z-1.6)*.31+Math.max(0,Math.abs(x)-5)*.11+
    clamp((-z-.34)*.57)**2*(1.12+.32*Math.sin(.82*x-.66*z)+.27*Math.cos(1.36*x+z))
}
function grid(game) {
  const pitch=game?.5:.25,origin=[-12,-9],step=[pitch,pitch]
  return {origin,step,rows:Array.from({length:21/pitch+1},(_,j)=>
    Array.from({length:24/pitch+1},(_,i)=>ground(origin[0]+i*pitch,origin[1]+j*pitch)))}
}
export function makePlan({view,rock,lod,seed,slope,form='wall',profile='full'}) {
  const world={rock,lod,seed}
  const game=profile==='game'
  if(rock==='gohrisch')form=form==='alcove'?'alcove':'wall'
  else if(rock!=='sandstone'||form==='alcove')form='wall'
  if(view==='field') return {...world,...fieldPlan(survey,slope,seed-42)}
  if(view==='cut') {
    const cliff={cut:true,form,profile}
    if(rock==='sandstone'&&form==='wall')cliff.detach={...fracture(),x:-1.72,z:-1.7,age:0}
    return {...world,cliff}
  }
  if(view==='stones') {
    const pieces=[
      ['menhir',-3,-.25,[1.15,2.4,.86]],['boulder',-1.35,-.3,[1.76,1.3,1.4]],
      ['field',.54,-.3,[.75,.96,.8]],['field',1.96,-.3,[.8,.96,.82]],
      ['capstone',1.25,-.3,[2.8,.46,1.35]],['slab',-2,1.2,[1.7,.32,.94]],
      ['talus',-.46,1.1,[.96,.68,.8]],['pebble',.63,1.12,[1,.46,.82]],['chip',1.7,1.15,[.55,.29,.45]]
    ].map(([kind,x,z,size],i)=>({id:'s'+i,kind,x,z,size,toolMarks:i===0||i===5,weathering:i===5?0:.26,
      source:[-2.9+i*.76,1.26+(i%3)*.51,.85],segments:[24,16,8,8,16,24,16,16,8][i],
      transport:i===7?1:0,embed:i===0?.37:i===4?0:size[1]*.135,
      tilt:i===0?-.08:i===5?.055:undefined,restOn:i===4?['s2','s3']:[]}))
    return {...world,pieces}
  }
  const terrain=grid(game)
  const pieces=rock==='gohrisch'?[]:[
    {id:'fall',kind:'slab',x:-1.66,z:1.9,source:[-1.6,1.26,1.19],size:[1.96,.43,1.07],tilt:.076,embed:.13,yaw:-.07,weathering:0,age:0},
    {id:'fall-2',kind:'slab',x:-.34,z:1.99,source:[-.37,2.1,1.37],size:[1.56,.31,.84],yaw:.26,weathering:.03,age:.09,restOn:['fall']},
    {id:'split',kind:'slab',x:-2.67,z:2.41,source:[-2.67,1.44,.95],size:[.72,.16,.51],tilt:.23,embed:.084,yaw:-.63,segments:8,age:.09},
    {id:'block',kind:'boulder',x:3.96,z:2.16,size:[1.83,1.16,1.4],source:[3.38,1.28,1.06],embed:.33,tilt:.15,age:1,weathering:.84},
    {id:'rib',kind:'boulder',x:-4.86,z:1.97,size:[1.56,1.03,1.28],embed:.26,yaw:-.31,tilt:-.14,source:[-4.56,1.36,1.04],age:1,weathering:.68},
    {id:'shoal-block',kind:'boulder',x:-4.17,z:2.67,size:[.73,.46,.54],segments:8,embed:.16,age:1,weathering:.73,transport:.3,tilt:.24},
    {id:'mossy',kind:'boulder',x:3.04,z:2.91,size:[.94,.71,.83],embed:.23,age:1,weathering:.81,transport:.2,tilt:-.33},
    ...talusFan({id:'talus',origin:[1.45,1.56],length:2.01,width:3.9,diameter:[.11,.63],count:47},{...world,terrain}),
    ...talusFan({id:'debris',origin:[-3.68,1.42],length:1.65,width:2.4,diameter:[.062,.45],count:39},{...world,terrain}),
    ...talusFan({id:'flakes',origin:[-1.96,2.29],length:.74,width:2.5,diameter:[.055,.25],count:39,
      kind:'chip',settings:{weathering:.03,age:.07,detailCap:'far'}},world)
  ]
  if(rock==='gohrisch') {
    // Keep an open sandy apron below the overhang. The scree collects at
    // the two side joints. A narrower tor has shorter transport paths.
    const chamber=form==='alcove',edge=chamber?1.67:2.79
    for(const side of [-1,1]) {
      const z=chamber?1.18:1.26,x=side*edge
      if(side>0)pieces.push({id:'heel',kind:'boulder',x:x+.477,z:z-.42,
        size:[.759,.471,.684],source:[x,.61,.94],
        tilt:.39,embed:.172,yaw:.673,age:.96,weathering:.78,segments:8})
      pieces.push(...talusFan({id:'spalls-'+side,origin:[x,z],length:1.09,width:1.69,diameter:[.036,.273],
        count:side>0?25:13,settings:{age:.59,weathering:.38}},{...world,terrain}))
    }
    pieces.push(...talusFan({id:'scour',origin:[chamber?.64:-.76,1.42],length:1.4,width:2.81,
      count:21,diameter:[.035,.13],kind:'chip',settings:{age:.61,weathering:.19}},{...world,terrain}))
  }
  const path=fn=>Array.from({length:25},(_,i)=>[(i-12)*.6,fn((i-12)*.6)])
  const sections=[
    {id:'shore',kind:'chip',line:path(x=>river(x)-1.12),count:220,width:.65,diameter:[.033,.147],settings:{weathering:.15,age:.13}},
    {id:'stream',kind:'pebble',line:path(river),count:185,width:2.23,diameter:[.052,.48],settings:{transport:1}},
    {id:'shoal',kind:'pebble',line:path(x=>river(x)+.9),count:160,width:.58,diameter:[.046,.18],settings:{transport:.84}},
    {id:'path',kind:'chip',line:path(trail),count:620,width:1.36,diameter:grading,settings:{age:.03,weathering:0}}
  ]
  for(const s of sections){
    // The full tile already represents unresolved aggregate. Keep the
    // largest grains and a stable subset of the remaining chips in relief.
    const keep={path:.082,shore:.28,shoal:.25,stream:.46}[s.id]
    for(const stone of scatter(s,world)){
      if(game&&stone.size[0]<.24&&stream(seed,stone.id,'relief')()>keep)continue
      pieces.push(stone)
    }
  }
  for(const p of pieces) {
    if(p.id.startsWith('path/'))p.embed=p.size[1]*.37
    if(p.id.startsWith('shore/')||p.id.startsWith('shoal/')||p.id.startsWith('stream/'))p.embed+=p.size[1]*.126
    if(p.id.includes('/')) {
      const L=p.size[0]*.39,dx=L*Math.cos(p.yaw),dz=L*Math.sin(p.yaw)
      const climb=heightAt(terrain,p.x+dx,p.z+dz)-heightAt(terrain,p.x-dx,p.z-dz)
      p.tilt=.78*Math.atan2(climb,L*2)
      const cross=heightAt(terrain,p.x-dz,p.z+dx)-heightAt(terrain,p.x+dz,p.z-dx)
      p.roll=-.76*Math.atan2(cross,L*2)
      p.embed+=p.size[1]*.134*clamp(Math.hypot(climb,cross)/(L*2))
    }
    if(p.kind==='talus') {
      p.source=[p.x,1.62+p.size[0]*2,1.18]
      p.age=rock==='gohrisch'?.47+stream(seed,p.id,'surface')()*.51:.12
      p.tilt+=.52*(stream(seed,p.id,'roll')()-.5)
      p.embed+=p.size[1]*.153
    }
    if(p.size[0]>.8)p.segments=p.kind==='slab'?24:16
    if(p.size[0]<.16)p.detailCap='far'
    else if(p.size[0]<.38)p.detailCap='mid'
  }
  const budget=rock==='gohrisch'?[54000,28000,10000]:form==='wall'?[76000,44000,0]:form==='shelf'?[55500,29500,0]:[47000,26100,0]
  const cliff=game?{form,profile}:{form,targetTriangles:budget[lod==='near'?0:lod==='mid'?1:2]}
  if(rock==='sandstone'&&form!=='wall') {
    // Let the base of the outlier remain visible. A narrow tor produces
    // a shorter apron than a long continuous bluff.
    const scale=form==='pillar'?.56:.44
    for(let i=0;i<3;i++){
      const p=pieces[i]
      p.size=p.size.map(x=>x*scale)
      p.x=p.x*scale-1.11
      p.z=1.57+(p.z-1.6)*scale
      p.embed*=scale
      p.segments=i===0?16:8
    }
    // Keep the two-contact solve after resizing the fractured pair.
    // Shifting both centres together preserves the shared bearing.
    pieces[1].segments=16
    pieces[1].embed=0
  }
  if(rock==='sandstone'&&form==='wall') {
    // The lower slab is cut from the same tetrahedra as the rock face.
    // A deep joint reaches the intact core behind the shallow fissures.
    pieces.shift()
    cliff.detach={...fracture(),
      x:-1.67,z:2.27,embed:.146,tilt:.039,roll:.137,yaw:-.39,age:.74}
    pieces[0].z=2.19
    pieces[1].x=-2.95
    pieces[1].z=2.61
  }
  if(game)for(const p of pieces){
    if(p.segments)p.segments=8
    else p.detailCap=p.size[0]<.39?'far':'mid'
  }
  const level=lod==='near'?0:lod==='mid'?1:2
  const metresPerPixel=(game?[.044,.129,.289]:[.008,.028,.055])[level]
  return {...world,terrain,cliff,pieces,metresPerPixel}
}

function surface(p,i,c,uv) {
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  if(c)g.setAttribute('color',new T.Float32BufferAttribute(c,3))
  if(uv) g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(i)
  g.computeVertexNormals()
  return g
}
export function setting(plan,view,result,weather,aggregate,camera,environment='graybox') {
  const group=new T.Group(),r=stream(plan.seed,'ground','growth')
  const field=view==='field',wild=view==='outcrop',outdoors=field||wild
  const stage=wild&&environment==='graybox'
  const {terrain:g}=plan
  const y=(x,z)=>heightAt(g,x,z)
  const p=[],i=[],c=[],distance=[]
  const width=g?g.rows[0].length:2,depth=g?g.rows.length:2
  const game=plan.cliff?.profile==='game'
  for(let row=0;row<depth;row++) for(let col=0;col<width;col++){
    const x=g?g.origin[0]+col*g.step[0]:col*160-80,z=g?g.origin[1]+row*g.step[1]:row*160-80
    const a=col+row*width
    p.push(x,y(x,z),z)
    const value=.6+r()*.35+.145*Math.sin(z*1.9+x)
    const bank=wild&&Math.abs(z-river(x))<1.39
    const access=field&&x>1.14&&x<6.98
    const color=new T.Color(!outdoors?0x454947:access?0x877459:bank?0x665442:wild&&z<2.1?0x53472d:field?0x54522e:0x55522f)
    color.multiplyScalar(outdoors?value:1).toArray(c,3*a)
    if(wild)distance.push(Math.abs(z-trail(x)))
    if(col<width-1&&row<depth-1)i.push(a,a+width,a+1,a+1,a+width,a+width+1)
  }
  const add=(geo,props,cast=false)=>{
    const m=new T.Mesh(geo,new T.MeshStandardMaterial(props))
    m.receiveShadow=true;m.castShadow=cast;group.add(m)
    return m
  }
  const land=surface(p,i,c)
  if(wild)land.setAttribute('trailDistance',new T.Float32BufferAttribute(distance,1))
  const base=new T.Mesh(land,substrate(plan,view,result,weather,aggregate,stage))
  if(wild)base.renderOrder=-1
  base.receiveShadow=true
  group.add(base)
  if(field) {
    // Close the edges of the survey as a soil section without extrapolating
    // the height samples beyond the measured patch.
    const rim=[],p2=[],i2=[],c2=[]
    for(let k=0;k<width;k++)rim.push(k)
    for(let k=1;k<depth;k++)rim.push(k*width+width-1)
    for(let k=width-2;k>=0;k--)rim.push((depth-1)*width+k)
    for(let k=depth-2;k>0;k--)rim.push(k*width)
    for(const [j,id] of rim.entries()){
      const a=2*j,b=2*((j+1)%rim.length)
      p2.push(p[3*id],p[3*id+1],p[3*id+2],p[3*id],-1.6,p[3*id+2])
      c2.push(.14,.093,.051,.041,.027,.014)
      i2.push(a,b,a+1,b,b+1,a+1)
    }
    add(surface(p2,i2,c2),{vertexColors:true,roughness:1,side:T.DoubleSide})
  }
  if(wild) {
    {
      const p=[],i=[],flow=[]
      const across=game?6:10,along=game?86:140
      for(let j=0;j<=along;j++){
        const x=(j/along-.5)*19.6
        for(let k=0;k<=across;k++) {
          const z=river(x)+(k/across-.5)*3.52+.073*(r()-.5)
          const level=-.098+.0034*Math.sin(x*14+z*13)+r()*.0041
          p.push(x,level,z)
          flow.push(river(x),Math.max(0,level-y(x,z)))
          const a=j*(across+1)+k,b=a+across+1
          if(k<across&&j<along)i.push(a,a+1,b,b,a+1,b+1)
        }
      }
      const geo=surface(p,i)
      geo.setAttribute('flow',new T.Float32BufferAttribute(flow,2))
      const water=streamSurface(geo,camera)
      group.userData.phase=water.userData.phase
      group.add(water)
      for(const cell of result.cells)if(cell.ranges)group.add(reflectedBank(cell,game))
    }
  }
  if(stage){
    group.add(studyTerrain(),studySky())
    return group
  }
  if(outdoors) {
    const p=[],i=[],c=[]
    const blade=(x,Y,z,h,w,color,lean)=>{
      const a=p.length/3,angle=r()*6.28,dx=w*Math.cos(angle),dz=w*Math.sin(angle)
      if(wild&&h>.093&&Math.abs(x)<8&&z>1.3&&z<8) {
        const tint=new T.Color(color).multiplyScalar(.57+r()*.61)
        const sideways=(r()-.47)*h
        for(const [t,b] of [[0,-1],[0,1],[.62,-.51],[.62,.51],[1,0]]) {
          p.push(x+lean*t*t+dx*b,Y+h*(1.28*t-.31*t*t),z+sideways*t*t+dz*b)
          tint.clone().multiplyScalar(.22+.89*t).toArray(c,c.length)
        }
        i.push(a,a+1,a+2,a+2,a+1,a+3,a+2,a+3,a+4)
        return
      }
      p.push(x-dx,Y,z-dz,x+dx,Y,z+dz,x+lean,Y+h,z+lean*.29)
      i.push(a,a+1,a+2)
      const tint=new T.Color(color).multiplyScalar(.62+r()*.63)
      tint.clone().multiplyScalar(.43).toArray(c,c.length)
      tint.clone().multiplyScalar(.48).toArray(c,c.length)
      tint.toArray(c,c.length)
    }
    const cover=plan.rock==='gohrisch'?(plan.cliff?.form==='alcove'?1.81:3.1):
      plan.cliff?.form==='shelf'?3:plan.cliff?.form==='pillar'?1.06:5.4
    for(let n=0;n<(field?4900:7100);n++){
      const x=(r()-.5)*(field?45:22),z=field?-8.8+6.6*r():-8+20*r()
      if(field?(x>1&&x<7):Math.abs(z-river(x))<1.18||Math.abs(z-trail(x))<.67||(Math.abs(x)<cover&&z<1.39&&z>-1.9)) continue
      const h=(.048+r()**3*.23)*(field?.71:1)
      const dense=field||Math.abs(x)<6.4&&z>1.3&&z<8.2
      for(let b=0;b<(dense?10:4);b++) {
        const X=x+(r()-.5)*.29,Z=z+(r()-.5)*.29
        blade(X,y(X,Z)-.014,Z,h*(.45+r()),.0021+r()*.0056,r()<.19?0xa48949:0x78813b,(r()-.45)*h)
      }
    }
    if(field)for(const obj of result.objects??[]) {
      const rand=stream(plan.seed,obj.id,'tufts')
      const [x0,,z0]=obj.collision.min,[x1,,z1]=obj.collision.max
      // Plant tufts around the collision footprint. The independent stream
      // keeps the grass stationary when the stone's tessellation changes.
      for(let j=0;j<20;j++){
        const az=rand()*6.283,d=.47+rand()*.45
        const x=(x0+x1)*.5+(x1-x0)*d*Math.cos(az)
        const z=(z0+z1)*.5+(z1-z0)*d*Math.sin(az)
        if((x>1&&x<7)||z<-8.9||z>-2.1)continue
        const height=.053+.148*rand()**1.7,tone=new T.Color().setHSL(.145+rand()*.103,.46+rand()*.24,.124+rand()*.106)
        for(let l=0;l<9;l++){
          const angle=rand()*6.28,dx=Math.cos(angle),dz=Math.sin(angle)
          const X=x+(rand()-.5)*.11,Z=z+(rand()-.5)*.11,Y=y(X,Z)-.011
          const a=p.length/3,h=height*(.73+rand()*.64),w=.003+rand()*.007,L=h*(.33+rand()*.88)
          for(const [t,b] of [[0,-1],[0,1],[.49,-1],[.49,1],[1,0]]) {
            const u=t*t*L,v=w*b*(1-.38*t)
            p.push(X+dx*u-dz*v,Y+h*(1.46*t-.5*t*t),Z+dz*u+dx*v)
            tone.clone().multiplyScalar(.24+t*(.72+rand()*.55)).toArray(c,c.length)
          }
          i.push(a,a+1,a+2,a+2,a+1,a+3,a+2,a+3,a+4)
        }
      }
    }
    // Dry beech leaves settle in drifts beside the wash line and outcrop.
    // Fold each pair of lobes around its midrib. They share the grass draw.
    if(wild)for(let k=0;k<4300;k++) {
      const x=(r()-.5)*19,z=1.28+r()**1.3*7
      if(Math.abs(z-river(x))<.96||Math.abs(z-trail(x))<.4||y(x,z)<-.115)continue
      if(r()>.61+.36*Math.sin(x*2+z)*Math.cos(3.62*z)||Math.abs(x)>8.1)continue
      const angle=6.28*r(),dx=Math.cos(angle),dz=Math.sin(angle)
      const length=.017+.033*r(),w=length*(.32+r()*.29)
      const tint=new T.Color().setHSL(.043+r()*.058,.47+.41*r(),.021+.075*r())
      const curl=.33*r(),bend=1.22*(r()-.5)
      const mark=(u,v,h,value)=>{
        const off=w*(v+bend*u*u)
        const X=x+dx*length*u+dz*off,Z=z+dz*length*u-dx*off
        p.push(X,y(X,Z)+.0009+h*length,Z)
        tint.clone().multiplyScalar(value).toArray(c,c.length)
      }
      let a=p.length/3
      mark(-1,0,.012,.4)
      for(const [j,[u,width]] of [[-.68,.54],[-.31,.91],[.09,1],[.47,.76],[.81,.285]].entries()){
        const b=p.length/3
        mark(u,-width*(.87+.22*r()),.014+curl*.37,.52+r()*.55)
        mark(u,0,.035+curl*.18,.41+r()*.25)
        mark(u,width*(.87+.22*r()),.02+curl*.67,.69+r()*.58)
        if(!j)i.push(a,b,b+1,a,b+1,b+2)
        else i.push(a,b,a+1,a+1,b,b+1,a+1,b+1,a+2,a+2,b+1,b+2)
        a=b
      }
      const tip=p.length/3
      mark(1.05,0,.047+curl,.57)
      i.push(a,tip,a+1,a+1,tip,a+2)
    }
    const coverMesh=add(surface(p,i,c),{vertexColors:true,side:T.DoubleSide,roughness:1})
    if(wild)coverMesh.layers.set(1)
  }
  if(wild) {
    group.add(woodland(plan.seed,y,river,trail,result))
    // Continue the terrain beyond the high-resolution patch at low density.
    const p=[],i=[],c=[]
    const ring=[]
    for(let k=0;k<width-1;k++)ring.push([k,0])
    for(let k=0;k<depth-1;k++)ring.push([width-1,k])
    for(let k=width-1;k>0;k--)ring.push([k,depth-1])
    for(let k=depth-1;k>0;k--)ring.push([0,k])
    for(let a=0;a<7;a++)for(const [j,[ix,iz]] of ring.entries()) {
      const x=g.origin[0]+ix*g.step[0],z=g.origin[1]+iz*g.step[1],s=1+.07*a*a
      p.push(x*s,y(x,z)+.36*a+.15*a*Math.sin(x*.47+z*.38+a),z*s)
      c.push(.071,.064,.029)
      const u=a*ring.length+j,v=a*ring.length+(j+1)%ring.length
      if(a)i.push(u-ring.length,v-ring.length,u,v-ring.length,v,u)
    }
    const extension=surface(p,i,c)
    extension.setAttribute('trailDistance',new T.Float32BufferAttribute(new Float32Array(p.length/3).fill(3),1))
    const hillside=new T.Mesh(extension,base.material)
    hillside.userData.shared=true
    hillside.receiveShadow=true
    group.add(hillside)
  }
  return group
}

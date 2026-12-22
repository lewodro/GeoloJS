import {stream} from '../geology.js'
import {createRockNoise} from '../landscaping-field.js'
import {Shell,lerp,clamp,ramp} from './shell.js'
import {crackNetwork,tidy,inset,centroid} from './voronoi.js'

const box=(w,d)=>[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]]

// Fast heat loss makes slender columns. The range spans a slowly cooled
// lava lake and a flow chilled by water.
export const columnWidth=cooling=>.6*(.3/.6)**clamp(cooling)

// One polygonal column following `map(u,v,t)`. Chamfers carry the edge
// highlight. The wide faces keep flat shading through area weighting.
function column(shell,poly,{map,from,to,level,steps,joints,detail,shade,phase,dish=0,gap=.009,weather=.5,buried=false,random}) {
  const cell=inset(poly,gap)
  if(!cell)return
  const [cx,cy]=centroid(cell)
  const n=cell.length,near=detail&&level===0
  const bevel=near?.075:0
  const corners=[]
  for(let k=0;k<n;k++) {
    const p=cell[k]
    if(!bevel){corners.push([p.x,p.y]);continue}
    for(const q of [cell[(k+n-1)%n],cell[(k+1)%n]]) {
      const l=Math.hypot(q.x-p.x,q.y-p.y),s=Math.min(.28,bevel*.42/l)
      corners.push([p.x+(q.x-p.x)*s,p.y+(q.y-p.y)*s])
    }
  }
  const ring=(t,scale,tone,lift=0)=>corners.map(([a,b])=>{
    const u=cx+(a-cx)*scale,v=cy+(b-cy)*scale
    return shell.vertex(map(u,v,t+lift*((a-cx)*shade.dipX+(b-cy)*shade.dipY)),shade.color(t,tone),[u,t+phase,v])
  })
  shell.body(()=>{
    const rings=[]
    const span=to-from
    // Only a hanging column shows its lower break.
    if(near&&!buried)rings.push(ring(from,.93,.8),ring(from+Math.min(.035,span*.1),1,.92))
    else rings.push(ring(from,1,.85))
    const stops=[]
    for(let k=1;k<steps;k++)stops.push([from+span*k/steps,0])
    if(near)for(const y of joints)if(y>from+.12&&y<to-.12)stops.push([y,1])
    stops.sort((a,b)=>a[0]-b[0])
    // Successive drums crack away with slightly different outlines.
    let size=1,last=from
    for(const [t,joint] of stops) {
      if(t-last<.07&&!joint)continue
      rings.push(ring(t,size,1))
      if(joint) {
        size=1-random()*.045
        rings.push(ring(t+.016,size,.86))
      }
      last=t
    }
    const crown=Math.min(.05,span*.12)
    if(near||detail&&level===1)rings.push(ring(to-crown,size,1.03),ring(to,size*(.955-.05*weather),1.14,1))
    else rings.push(ring(to,size,1.08,1))
    shell.loft(rings)
    const mid=(t,tone)=>shell.vertex(map(cx,cy,t),shade.color(t,tone),[cx,t+phase,cy])
    shell.fan(rings[0],mid(from,.8),false)
    // Cross joints are shallow ball-and-socket faces.
    shell.fan(rings.at(-1),mid(to+dish,1.12+(dish<0?-.2:.06)),true)
  })
}

export function basalt({seed,id,level,form,size:[W,H,D],cooling,bend,root}) {
  const shell=new Shell()
  const r=stream(seed,id,'basalt/network'),f=stream(seed,id,'basalt/breaks'),c=stream(seed,id,'basalt/stain')
  const noise=createRockNoise(Math.floor(stream(seed,id,'basalt/field')()*1e6)+5)
  const pitch=columnWidth(cooling)
  const shade=(warm,dust=0)=>{
    const tone=.8+.42*c(),rust=warm*.42*c()**2.2
    const dipX=(c()-.5)*.2,dipY=(c()-.5)*.2
    return {dipX,dipY,color:(t,k)=>{
      const g=tone*k*(1+dust)
      return [g*(1+.36*rust),g*(1+.08*rust),g*(1-.16*rust)]
    }}
  }
  const cracks=(from,to,spacing)=>{
    const list=[]
    for(let y=from+spacing*(.3+f());y<to;y+=spacing*(.65+.8*f()))list.push(y)
    return list
  }
  const outer=cell=>cell.some(p=>p.edge===-1)
  const tidyCell=(cell,d)=>tidy(cell,d*.17)

  if(form==='causeway') {
    const outline=Array.from({length:20},(_,k)=>{
      const a=k/20*2*Math.PI,s=1+.09*noise.fbm2(Math.cos(a)*1.4,Math.sin(a)*1.4,2)
      return [Math.cos(a)*W/2*s,Math.sin(a)*D/2*s]
    })
    // The clipper needs a convex outline. Small noise can dent it, so take
    // a hull through the same points.
    const {cells}=crackNetwork(hullOf(outline),pitch,r,{relax:3,jitter:.62,open:true})
    for(const raw of cells) {
      if(raw.length<4)continue
      const cell=tidyCell(raw,pitch),[u,v]=centroid(cell)
      const x=u/W*2,z=v/D*2,d=Math.hypot(x,z)
      const ridge=Math.exp(-((x+.27)**2*3.8+(z+.36)**2*5.5))
      const slope=ramp(1.02,.35,d)*.24+ridge*.95+.08*noise.fbm2(u*.7,v*.7,3)
      // Breaks concentrate on shared cooling levels. Neighbours therefore
      // form flat landings with single raised or missing drums.
      const tread=H*.092,steps=Math.round(clamp(slope,.03,1.2)*H/tread+(f()-.5)*1.25)
      const top=Math.max(.05,steps*tread+(f()-.5)*.045)
      const s=shade(.35,.1)
      column(shell,cell,{map:(a,b,t)=>[a+.035*t*bend,t,b],from:-root,buried:true,to:top,level,steps:1,detail:true,
        joints:cracks(0,top,tread*2.4),shade:s,phase:f()*3,dish:(f()-.62)*.075*pitch/.5,random:f,weather:.75})
    }
    return shell
  }

  if(form==='rosette') {
    // Cooling moves in from a curved surface. Column axes stay normal to it
    // and meet at the last warm centre.
    const a0=-.46,a1=Math.PI+.46,R=H*.62,middle=R*.62
    const width=(a1-a0)*middle
    const {cells}=crackNetwork(box(width,D),pitch*.93,r,{relax:2,jitter:.8,open:true})
    const y0=H*.36
    for(const raw of cells) {
      if(raw.length<4)continue
      const cell=tidyCell(raw,pitch),[u,v]=centroid(cell)
      const a=(u/width+.5)*(a1-a0)+a0
      const reach=R*(1+.13*noise.fbm2(a*2.1,v,2)+(f()-.5)*.17)*(1-.12*Math.abs(v/D))
      const map=(p,q,t)=>{
        const s=(p/width+.5)*(a1-a0)+a0+bend*.23*(t/R)**2
        return [Math.cos(s)*t*W/(2*R),y0+Math.sin(s)*t,q*(.62+.38*t/R)]
      }
      const from=R*(.16+.05*f())
      const broken=v>D*.18&&f()<.25?.55+.3*f():1
      column(shell,cell,{map,from,to:lerp(from,reach,broken),level,steps:level===2?1:2,
        detail:outer(raw),joints:cracks(from,reach,1.3),shade:shade(.8),phase:f()*3,
        dish:(f()-.5)*.05,random:f,weather:.8})
    }
    boss(shell,[0,y0,0],[R*.235*W/(2*R),R*.235,D*.36],level,noise,shade(.4))
    // The buried half of the flow supports the rose.
    foot(shell,W*.41,D*.56,y0*.94,root,level,noise,pitch,{r,f,shade,column,cracks,tidyCell})
    return shell
  }

  // Colonnade below, entablature above. The front of the colonnade has
  // dropped away in places and leaves pipes hanging from the upper tier.
  const arch=u=>-.115*(u/W*2)**2*W*.5
  const base=H*.6,crown=H-base
  const level0=u=>base*(1+.07*Math.sin(u*.8+seed)+.06*noise.fbm2(u*.5,3,2))
  const sway=.36*bend*base
  const map=(u,v,t)=>{
    const s=clamp(t/base,-.2,1.3),q=u/W*2
    return [u+sway*(s*s*(.62+.5*Math.sin(q*2.1+.6)))+q*.34*bend*s*s,t,v+arch(u)+.13*bend*Math.sin(s*2.4)*(.5+q*.4)]
  }
  const lower=crackNetwork(box(W,D),pitch,r,{relax:3,jitter:.7,open:true})
  for(const raw of lower.cells) {
    if(raw.length<4)continue
    const cell=tidyCell(raw,pitch),[u,v]=centroid(cell),edge=outer(raw)
    const top=level0(u)+.06*(f()-.5)
    const exposed=ramp(D*.05,D*.42,v),wing=ramp(.68,.98,Math.abs(u)/W*2)
    // A column inside the flow stays covered by its neighbours and the
    // entablature. The second row shows where the front has fallen.
    if(!edge&&v<D*.02)continue
    const zone=noise.fbm2(u*.75+9,2,2)*.5+.5
    const s=shade(.75)
    const props={map,level,detail:edge||v>0,shade:s,phase:f()*4,random:f,dish:(f()-.55)*.06}
    const steps=level===2?1:2
    if(exposed*(.55+.5*zone)>.36+.3*f()&&wing<.9) {
      const stump=top*clamp(.07+.38*zone*f()+.12*wing,.04,.7)
      const hang=top*clamp(.42+.36*f()-.2*wing,.3,.92)
      column(shell,cell,{...props,from:-root,buried:true,to:stump,steps:1,joints:cracks(0,stump,.55)})
      if(exposed<.93||f()<.62)column(shell,cell,{...props,from:Math.max(hang,stump+.25),to:top,steps:Math.max(1,steps-1),joints:cracks(hang,top,1.1)})
    }else {
      const fall=wing*f()*.72*(.4+.6*exposed)
      column(shell,cell,{...props,from:-root,buried:true,to:top*(1-fall),steps,joints:cracks(0,top,1.15)})
    }
  }
  // Water entering from above chills the upper tier along many fronts. Its
  // slender columns fan between neighbouring cooling centres.
  const upper=crackNetwork(box(W*.985,D*1.04),Math.max(.25,pitch*(level===2?1:.74)),r,{relax:1,jitter:.95,open:true})
  const fan=u=>(1-.45*Math.abs(u)/W*2)*1.12*Math.sin(u*1.05+1.1+seed*.7)+.13*Math.sin(u*2.9+seed)
  // Columns that lean together run out of room, so they end early.
  const crowd=u=>ramp(.15,1.05,fan(u-.2)/.4-fan(u+.2)/.4)
  for(const raw of upper.cells) {
    if(raw.length<4)continue
    const cell=tidyCell(raw,pitch*.6),[u,v]=centroid(cell),edge=outer(raw)
    // A clipped splinter would stand above its neighbours as a loose blade.
    if(breadth(cell)<pitch*.42)continue
    const low=level0(u)-.2-.2*f()
    const q=Math.abs(u)/W*2
    const tall=crown*(1.02-.62*q**2.6+.2*noise.fbm2(u*.62,v,3)-.17*ramp(.1*D,.5*D,v)*f())*(1-.36*crowd(u))
    const upperMap=(a,b,t)=>{
      const s=t-low,A=fan(a)*ramp(0,crown*.5,s),B=.27*(b/D*2)
      const [x,,z]=map(a,b,Math.min(low,base))
      return [x+Math.sin(A)*s*.72,low+s*(.8+.2*Math.cos(A)),z+B*s*.55]
    }
    if(tall<.22)continue
    column(shell,cell,{map:upperMap,from:low,to:low+tall*(.9+.15*f()),level,steps:level===2?1:2,detail:edge&&v>0,
      joints:[],shade:shade(.5,-.09),phase:f()*4,random:f,dish:(f()-.4)*.07,weather:1,gap:.006})
  }
  return shell
}

// Smallest distance between two parallel lines that enclose the cell.
function breadth(cell) {
  let least=Infinity
  for(let k=0;k<cell.length;k++) {
    const a=cell[k],b=cell[(k+1)%cell.length],l=Math.hypot(b.x-a.x,b.y-a.y)
    if(l<1e-6)continue
    let far=0
    for(const p of cell)far=Math.max(far,Math.abs((p.x-a.x)*(b.y-a.y)-(p.y-a.y)*(b.x-a.x))/l)
    least=Math.min(least,far)
  }
  return least
}

function foot(shell,W,D,top,root,level,noise,pitch,{r,f,shade,cracks,tidyCell}) {
  const {cells}=crackNetwork(box(W*2,D*1.25),pitch,r,{relax:2,jitter:.7,open:true})
  for(const raw of cells) {
    if(raw.length<4)continue
    const cell=tidyCell(raw,pitch),[u,v]=centroid(cell)
    const fall=Math.abs(u)/W
    const h=top*clamp(.94-.6*fall**2-.27*ramp(D*.08,D*.62,v)+.2*noise.fbm2(u,v,2)+(f()-.5)*.13,.05,1)
    column(shell,cell,{map:(a,b,t)=>[a*(1+.06*t),t,b],from:-root,buried:true,to:h,level,steps:1,detail:true,joints:cracks(0,h,.6),
      shade:shade(.5),phase:f()*3,dish:(f()-.6)*.05,random:f})
  }
}

// Massive core, where the shrinking lava has no remaining direction.
function boss(shell,[x,y,z],[a,b,c],level,noise,shade) {
  const n=[18,12,8][level],m=[9,6,4][level]
  shell.body(()=>{
    const rings=[]
    for(let j=1;j<m;j++) {
      const p=j/m*Math.PI,s=Math.sin(p),h=-Math.cos(p)
      rings.push(Array.from({length:n},(_,k)=>{
        const t=k/n*2*Math.PI,d=1+.16*noise.fbm3(Math.cos(t)*s*2,h*2,Math.sin(t)*s*2,2)
        return shell.vertex([x+a*Math.cos(t)*s*d,y+b*h*d,z+c*Math.sin(t)*s*d],shade.color(0,.75))
      }))
    }
    shell.loft(rings)
    shell.fan(rings[0],shell.vertex([x,y-b,z],shade.color(0,.7)),false)
    shell.fan(rings.at(-1),shell.vertex([x,y+b,z],shade.color(0,.8)),true)
  })
}

function hullOf(points) {
  const s=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),out=[]
  for(const pass of [s,s.slice().reverse()]) {
    const half=[]
    for(const p of pass) {
      while(half.length>1) {
        const [a,b]=[half.at(-2),half.at(-1)]
        if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>0)break
        half.pop()
      }
      half.push(p)
    }
    half.pop();out.push(...half)
  }
  return out
}

// A separate drum broken from a column. Centred for the contact solver.
export function drum({seed,id,level,size:[L,A,B]}) {
  const shell=new Shell(),r=stream(seed,id,'drum'),n=5+Math.floor(r()*2.6),turn=r()*6.28
  const poly=Array.from({length:n},(_,k)=>{
    const t=turn+(k+(r()-.5)*.42)/n*2*Math.PI
    return {x:Math.cos(t)*A/2,y:Math.sin(t)*B/2,edge:-1}
  })
  const tone=.85+.3*r()
  // Fallen drums rest on a long face, so the axis runs along X.
  column(shell,poly,{map:(u,v,t)=>[t,u,v],from:-L/2,to:L/2,level,steps:1,detail:true,gap:0,
    joints:L>A*1.7?[(r()-.5)*L*.3]:[],shade:{dipX:(r()-.5)*.35,dipY:(r()-.5)*.35,color:(t,k)=>[tone*k,tone*k,tone*k]},
    phase:r()*3,dish:(r()-.5)*.12*A,random:r,weather:1})
  return shell
}

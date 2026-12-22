import {stream} from '../geology.js'
import {createRockNoise} from '../landscaping-field.js'
import {Shell,clamp,lerp,ramp} from './shell.js'

// Factors relative to the warm silt base color. Neighbouring towers cut the
// same beds, so a band can be followed across the whole group.
const palettes={
  spires:{soft:[[1.18,.86,.68],[1.05,.62,.42],[1.3,1.12,.98],[1.16,.74,.54]],hard:[[1.5,1.52,1.48],[1.36,1.22,1.05]],cap:[1.36,1.3,1.18]},
  goblins:{soft:[[.86,.5,.36],[.78,.42,.3],[.95,.58,.41]],hard:[[.92,.58,.43],[1.02,.7,.52]],cap:[.8,.46,.33]},
  chimneys:{soft:[[1.45,1.52,1.6],[1.36,1.36,1.38],[1.5,1.5,1.48]],hard:[[1.28,1.2,1.12]],cap:[.45,.49,.56]},
  mushroom:{soft:[[1.62,1.86,2.15],[1.54,1.74,1.96]],hard:[[1.7,1.98,2.32]],cap:[1.74,2.04,2.42]}
}

function strata(form,H,root,r) {
  const p=palettes[form],beds=[]
  let y=-root,hard=false,k=0
  const scale=form==='goblins'?.105:form==='chimneys'?.2:.082
  while(y<H*1.02) {
    const thickness=H*scale*(hard?.2+.62*r()**1.6:.4+1.15*r())
    const list=hard?p.hard:p.soft
    beds.push({y0:y,y1:y+thickness,hard:hard?.25+.75*r():0,color:list[Math.floor(r()*list.length)],id:k++})
    y+=thickness
    hard=!hard
  }
  return beds
}

// One tower. `profile(s)` is the uneroded radius at relative height s.
function tower(shell,{x,z,top,radius,form,beds,level,noise,r,erosion,root,lean,cap}) {
  const n=[28,18,10][level]
  const turn=r()*6.28,flat=.78+.3*r(),facets=3+Math.floor(r()*3),phase=r()*50
  const rills=3+Math.floor(r()*3),gullies=Array.from({length:3},()=>[r()*6.28,.16+.2*r(),.12+.2*r()])
  const goblin=form==='goblins',cone=form==='chimneys',table=form==='mushroom'
  const neck=goblin?.55+.12*r():table?.52:.9
  const heads=.76+.1*r()
  const profile=s=>{
    if(cone)return lerp(1.5,.36-.13*erosion,clamp(s)**.8)+.35*ramp(.08,-.1,s)
    if(goblin) {
      const head=Math.exp(-(((s-heads)/.2)**2)),body=Math.exp(-(((s-.14)/.27)**2))
      return .48-.25*erosion+.62*head+.62*body
    }
    if(table)return lerp(1.12,.52-.24*erosion,ramp(-.05,neck,s))+.95*ramp(neck,.74,s)*(1-.18*ramp(.8,1,s))
    return (1.04-.36*s)*(1+.62*ramp(.24,-.05,s))
  }
  const sway=s=>[lean[0]*s*s+.12*radius*Math.sin(s*5+phase),lean[1]*s*s+.12*radius*Math.cos(s*4.3+phase)]
  // The sampled ring depends on height, bed and joint block. Resistant beds
  // break along flat facets, soft beds wash into narrow vertical rills.
  const ring=(y,bed,exposure,shrink=1)=>{
    // Chalk beds differ little. Strong ledges would leave a thin brim.
    const hard=table?bed.hard*.25:bed.hard
    const s=y/top,R=radius*profile(s)*shrink,[dx,dz]=sway(clamp(s,0,1)),out=[]
    for(let k=0;k<n;k++) {
      const a=k/n*2*Math.PI,b=a+turn
      const facet=Math.cos(Math.PI/facets)/Math.cos(((b%(2*Math.PI/facets))+2*Math.PI/facets)%(2*Math.PI/facets)-Math.PI/facets)
      const plan=lerp(1,facet*1.16,goblin?.18:cone?.2:table?.3:.58)
      const cx=Math.cos(a),cz=Math.sin(a)
      // Joint blocks drop out of a ledge one by one, so its overhang runs
      // only part of the way around the tower.
      const block=bed.hard?noise.fbm3(cx*1.5+bed.id*3.7,phase,cz*1.5,2):0
      const keep=ramp(-.34,.12,block)
      const wash=(1-hard)*(goblin?.02:.05)*Math.abs(Math.sin(b*rills*.5+s*1.3))
      let gully=0
      for(const [at,width,depth] of gullies) {
        const turnTo=Math.atan2(Math.sin(a-at-.35*Math.sin(s*4+at)),Math.cos(a-at-.35*Math.sin(s*4+at)))
        gully+=depth*Math.exp(-((turnTo/width)**2))
      }
      const weather=(goblin?.2:table?.13:.15)*noise.fbm3(cx*1.3+phase,y*(goblin?1.15:.8),cz*1.3,3)+.04*noise.fbm3(cx*3.6,y*2.7+phase,cz*3.6,2)-
        gully*(goblin?.45:table?.5:1)*(1-.55*hard)
      const bite=bed.hard?hard*(.1+.15*erosion)*(goblin?.1:cone?.22:table?.14:1)*keep*(1+block):-(.03+.13*erosion)*exposure*(goblin?.12:cone?.2:table?.16:1)
      const d=R*Math.max(.24,plan*(1+bite+weather)-wash)
      const heave=clamp(s*4)*top*(goblin?.05*ramp(1.12,.8,s):.016)*noise.fbm3(cx*1.2+phase,bed.id*(goblin?.05:.7),cz*1.2,2)
      out.push([x+dx+cx*d,y+heave,z+dz+cz*d*flat])
    }
    return out
  }
  const paint=(point,bed,k)=>{
    const drift=.93+.2*noise.fbm3(point[0]*1.1,point[1]*4.2,point[2]*1.1,3)
    // Iron-rich mud from the beds above streaks the paler layers.
    const run=ramp(.05,.45,noise.fbm3(point[0]*3.1,point[1]*.35,point[2]*3.1,2))
    return bed.color.map((v,j)=>v*drift*k*(1-run*[.1,.17,.2][j]))
  }
  shell.body(()=>{
    const rings=[],add=(y,bed,exposure,k,shrink)=>rings.push(ring(y,bed,exposure,shrink).map(q=>shell.vertex(q,paint(q,bed,k))))
    let last=-Infinity
    for(const bed of beds) {
      const y0=Math.max(bed.y0,-root),y1=Math.min(bed.y1,top)
      if(y1-y0<.03*top/4)continue
      const h=y1-y0,e=Math.min(h*.2,.035*top/4+.012)
      if(level===2) {
        if(bed.hard||y0<=-root)add(lerp(y0,y1,.5),bed,1,1)
        else if(h>top*.07)add(lerp(y0,y1,.55),bed,1,.95)
      }else if(bed.hard) {
        add(y0+e*.35,bed,1,.8,.965);if(level===0)add(y0+e*1.6,bed,1,1)
        add(y1-e,bed,1,1.05)
        if(level===0)add(y1-e*.15,bed,1,1.12,.965)
      }else {
        add(y0+e*.6,bed,.45,1.04)
        if(level===0)add(lerp(y0,y1,.4),bed,.85,1)
        add(lerp(y0,y1,.8),bed,1,.92)
      }
      last=y1
    }
    // Rounded shoulder below the summit. A cap rock covers it completely.
    const bed=beds.find(b=>b.y1>=top)??beds.at(-1)
    const lift=radius*profile(1)*(goblin||table?.34:cap?.05:.5)
    const dome=goblin||table
    if(level<2)add(last+lift*(dome?.6:.55),{...bed,hard:0},.4,1.06,dome?.78:.74)
    add(last+lift*(dome?.93:.9),{...bed,hard:0},.3,1.1,dome?.42:.36)
    shell.loft(rings)
    shell.fan(rings[0],shell.vertex([x,-root-.02,z],bed.color),false)
    // Close at the height of the shoulder. Its relief moves with the ring.
    const rim=rings.at(-1),crown=[0,lift*(dome?.05:.1),0]
    for(const v of rim)for(let j=0;j<3;j++)crown[j]+=shell.positions[3*v+j]/n
    shell.fan(rings.at(-1),shell.vertex(crown,paint(crown,bed,1.1)),true)
  })
  if(!cap)return
  const [dx,dz]=sway(1)
  const y=top+radius*profile(1)*.02,R=radius*profile(1)
  block(shell,[x+dx+(r()-.5)*R*.3,y,z+dz+(r()-.5)*R*.3],cap*R*(cone?1.75:1.18+.34*erosion),R*(cone?1.25:.62),palettes[form].cap,{level,noise,r})
}

// Joint-bounded cap rock. Its flat underside sits inside the soft shoulder.
function block(shell,[x,y,z],R,h,color,{level,noise,r}) {
  const sides=5+Math.floor(r()*3),turn=r()*6.28,phase=r()*40
  const n=sides*[3,2,1][level]
  const tilt=[(r()-.5)*.16,(r()-.5)*.16]
  const corners=Array.from({length:sides},(_,k)=>{
    const a=turn+(k+(r()-.5)*.45)/sides*2*Math.PI,d=.86+.28*r()
    return [Math.cos(a)*d,Math.sin(a)*d]
  })
  const outline=Array.from({length:n},(_,k)=>{
    const m=n/sides,a=corners[Math.floor(k/m)],b=corners[(Math.floor(k/m)+1)%sides],t=(k%m)/m
    // Chamfer the joint corners rather than ending on a knife edge.
    const s=m>2?[.13,.5,.87][k%m]:t
    return [lerp(a[0],b[0],s),lerp(a[1],b[1],s)]
  })
  const ring=(t,s,k)=>outline.map(([a,b],j)=>{
    const d=R*s*(1+.07*noise.fbm3(a*2+phase,t*2,b*2,2))
    const q=[x+a*d,y+t*h+(a*tilt[0]+b*tilt[1])*R+.03*h*noise.fbm3(a*3,phase,b*3,2),z+b*d]
    const tone=k*(.93+.2*noise.fbm3(a*2.7,t*3+phase,b*2.7,2))
    return shell.vertex(q,color.map(v=>v*tone))
  })
  shell.body(()=>{
    const rings=[ring(-.06,.72,.62),ring(.05,.93,.76)]
    if(level<2)rings.push(ring(.2,1,.95),ring(.62,.985,1),ring(.86,.93,1.07))
    else rings.push(ring(.75,.97,1))
    rings.push(ring(1,.76,1.12))
    shell.loft(rings)
    shell.fan(rings[0],shell.vertex([x,y-.07*h,z],color.map(v=>v*.55)),false)
    shell.fan(rings.at(-1),shell.vertex([x,y+1.05*h,z],color.map(v=>v*1.12)),true)
  })
}

export function hoodoo({seed,id,level,form,size:[W,H,D],erosion,count,root}) {
  const shell=new Shell(),r=stream(seed,id,'hoodoo/plan'),noise=createRockNoise(Math.floor(r()*1e6)+17)
  const beds=strata(form,H,root,stream(seed,id,'hoodoo/strata'))
  const single=form==='mushroom'
  const n=count??{spires:8,goblins:6,chimneys:4,mushroom:1}[form]
  const placed=[]
  for(let k=0;k<n;k++) {
    const rand=stream(seed,id,'hoodoo/tower/'+k)
    const rank=k/Math.max(1,n-1)
    const top=H*(single?.94:form==='spires'?lerp(.93,.46,rank**.8)*(.93+.14*rand()):lerp(.9,.42,rank)*(.92+.16*rand()))
    const radius=single?Math.min(W,D)*.27:form==='spires'?H*(.095+.035*rand())*(1-.12*erosion):
      form==='goblins'?top*(.27+.09*rand()):top*(.17+.05*rand())
    let x=0,z=0
    if(k||!single)for(let trial=0,best=-Infinity;trial<24;trial++) {
      // Towers follow a dissected ridge. Best-candidate spacing keeps sight
      // lines between them open and leaves the tallest near its middle.
      const a=k?(rand()-.5)*(W-2.6*radius):(rand()-.5)*W*.22
      const b=k?(rand()-.5)*Math.max(.01,D-2.6*radius)*.9:-D*.08
      const d=Math.min(9,...placed.map(p=>Math.hypot(p.x-a,p.z-b)-(p.radius+radius)*1.18))
      if(d>best){best=d;x=a;z=b}
    }
    placed.push({x,z,radius})
    const tilt=form==='chimneys'?.02:.05
    tower(shell,{x,z,top,radius,form,beds,level,noise,r:rand,erosion,root,
      lean:[(rand()-.5)*2*tilt*top,(rand()-.5)*2*tilt*top],
      cap:form==='chimneys'?(rand()<.85?.95+.35*rand():0):form==='spires'?(rand()<.62?1:0):0})
  }
  if(form==='spires'||form==='chimneys')ridge(shell,{W,H,D,placed,beds,level,noise,root,form})
  return shell
}

// The uncut bedrock between the towers: a low, gullied pediment.
function ridge(shell,{W,H,D,placed,beds,level,noise,root,form}) {
  const n=[56,36,20][level],m=[7,5,3][level]
  const height=(x,z)=>{
    let h=0
    for(const p of placed)h=Math.max(h,Math.exp(-(((x-p.x)**2+(z-p.z)**2)/(p.radius*2.7)**2)))
    return h*H*(form==='spires'?.17:.09)
  }
  const color=y=>(beds.find(b=>b.y1>y)??beds.at(-1)).color
  shell.body(()=>{
    const rings=[]
    for(let j=0;j<=m;j++) {
      const s=j===0?1:1-(j-1)/(m)*1
      rings.push(Array.from({length:n},(_,k)=>{
        const a=k/n*2*Math.PI,e=1+.12*noise.fbm2(Math.cos(a)*2,Math.sin(a)*2+4,3)+.045*Math.abs(Math.sin(a*9+noise.fbm2(Math.cos(a)*3,Math.sin(a)*3,2)*3))
        const x=Math.cos(a)*W*.56*s*e,z=Math.sin(a)*D*.62*s*e
        const fade=ramp(1,.72,s),y=j===0?-root:-.12*(1-fade)*root+height(x,z)*fade+.05*H*fade*noise.fbm2(x*1.1,z*1.1,3)*.5
        const near=color(y),c=beds[0].color.map((v,j)=>lerp(v,near[j],.35)),k2=.9+.18*noise.fbm2(x*2,z*2,2)
        return shell.vertex([x,y,z],c.map(v=>v*k2))
      }))
    }
    shell.loft(rings)
    shell.fan(rings[0],shell.vertex([0,-root-.02,0],color(0)),false)
    shell.fan(rings.at(-1),shell.vertex([0,height(0,0)+.02,0],color(.1)),true)
  })
}

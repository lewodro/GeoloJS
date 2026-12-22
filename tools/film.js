// Runs inside the demo, loaded by tools/trailer.mjs. Every picture depends
// only on its shot and frame, so the film renders the same way every time.
import * as T from 'three/webgpu'
import {uniform,texture,positionWorld,normalWorld,cameraPosition,smoothstep,mix as blendNode,vec3} from 'three/tsl'
import {compile,formation,formations,processOf} from '../src/index.js'
import {mesh} from '../src/three.js'
import {cases,cabinetPlan} from '../demo/cabinet.js'
import {studySky} from '../demo/stage.js'

const {scene,camera,renderer,controls,state,build,sun,loadMaps,weather,stoneMaterial}=window.study
const clamp=v=>Math.min(1,Math.max(0,v)),mix=(a,b,k)=>a+(b-a)*k
const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
const out=(a,b,x)=>1-(1-clamp((x-a)/(b-a)))**3
const noise=k=>{const v=Math.sin(k*127.1+11.7)*43758.5453;return v-Math.floor(v)}
document.body.classList.add('clean')
controls.enabled=false

// Titles
const layer=document.body.appendChild(document.createElement('div'))
layer.id='film'
document.head.appendChild(document.createElement('style')).textContent=`
#film{position:fixed;inset:0;z-index:99;pointer-events:none;overflow:hidden;color:#fff6e8;font-family:Bahnschrift,'DIN Condensed','Arial Narrow',sans-serif;font-size:calc(100vh/1080)}
#film>*{position:absolute}
#film .big{left:0;right:0;bottom:88em;font-size:1em;text-align:center}
#film .big b{display:inline-block;font-size:176em;font-weight:700;font-stretch:75%;line-height:.92;letter-spacing:-.012em;text-transform:uppercase;text-shadow:0 .02em .3em #000a}
#film .top{bottom:auto;top:70em}
#film .foot{inset:50vh 0 0;background:linear-gradient(#0a0d1000,#0a0d10b8)}
#film .side{inset:0;background:radial-gradient(82vw 78vh at 0 100%,#0a0d10d0,#0a0d1078 45%,#0a0d1000)}
#film .age{left:84em;bottom:128em;font-size:1em}
#film .age b{display:block;font-size:190em;font-weight:700;font-stretch:75%;line-height:.86;letter-spacing:-.02em}
#film .age b small{font:inherit;letter-spacing:-.005em;font-size:.42em;margin-left:.22em}
#film .age p{margin:0;white-space:nowrap;line-height:1.2;font-size:50em;margin-top:.36em;font-weight:600}
#film .age p+p{font-size:50em;font-weight:400;margin-top:.02em}
#film .line{left:84em;right:84em;bottom:70em;height:5em;background:#fff4}
#film .line u{position:absolute;left:0;top:0;bottom:0;background:#ff9a4d}
#film .line s{position:absolute;top:-7em;width:5em;height:19em;margin-left:-2.5em;background:#fff6e8}
#film .code{left:84em;top:50%;transform:translateY(-50%);font-size:1em;background:#0d1214ee;border:2em solid #ffffff24;border-radius:22em;padding:44em 54em}
#film .code pre{margin:0;font:600 40em/1.5 'Cascadia Mono',Consolas,monospace;color:#f2ece0}
#film .code q{quotes:none;color:#ffb07a}#film .code u{text-decoration:none;color:#a7d3a0}#film .code s{text-decoration:none;color:#8fc4ea}
#film .code em{font-style:normal;background:#ff9a4d;color:#14100c;border-radius:.2em;padding:0 .12em}
#film .fill{inset:0}
#film .pack{left:0;right:0;top:64em;text-align:center}
#film .pack b{display:block;font-size:236em;line-height:.9;font-weight:700;letter-spacing:-.045em;font-family:'Segoe UI',Arial,sans-serif;text-shadow:0 .02em .3em #0009}
#film .pack p{margin:.5em 0 0;font-size:50em;font-weight:400;text-shadow:0 0 .6em #000b}
#film .link{left:0;right:0;top:424em;text-align:center}
#film .link b{display:inline-block;font-size:58em;font-weight:600;background:#fff6e8;color:#171b1c;border-radius:.34em;padding:.34em .72em .38em}
#film .link p{margin:.6em 0 0;font-size:34em;text-shadow:0 0 .6em #000}`
let html=''
const big=(text,k=1,cls='')=>{html+=`<div class="foot" style="opacity:${cls?0:k}"></div><div class="big ${cls}" style="opacity:${k}"><b>${text}</b></div>`}
const punch=(text,x,cls)=>{const k=1+.16*(1-out(0,.12,x));html+=`<div class="foot"></div><div class="big ${cls??''}"><b style="transform:scale(${k})">${text}</b></div>`}
const fill=(color,k)=>{if(k>.002)html+=`<div class="fill" style="background:${color};opacity:${k}"></div>`}
const START=170
const timeline=age=>{const p=100*(1-age/START);html+=`<div class="line"><u style="width:${p}%"></u><s style="left:${p}%"></s></div>`}
function place(age,from,where,what,x) {
  const k=out(0,.13,x),shown=mix(from,age,out(0,.3,x))
  html+=`<div class="side" style="opacity:${k}"></div><div class="age"><b>${age?Math.round(shown):'Today'}${age?'<small>million years ago</small>':''}</b><p>${where}</p><p style="opacity:${.88*ease(.1,.28,x)}">${what}</p></div>`
  timeline(shown)
}

// Red-hot basalt. One uniform cools the shared material.
const heat=uniform(0)
function glow(m) {
  if(m.userData.hot)return
  m.userData.hot=true
  const grain=texture(weather,positionWorld.xy.mul(vec3(.83,.21,0).xy)).r.add(texture(weather,positionWorld.zy.mul(.47)).r.mul(.6)).sub(.8)
  const local=heat.mul(1.55).sub(positionWorld.y.mul(.12)).add(grain.mul(.8)).clamp(0,1).mul(smoothstep(0,.12,heat))
  // Faces towards the camera look into the hot stone. Edges already carry a crust.
  const facing=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).clamp(0,1).pow(1.7).mul(.86).add(.14)
  const light=normalWorld.x.mul(-.22).add(normalWorld.y.mul(.2)).add(.8)
  m.emissiveNode=blendNode(vec3(.42,.006,.0004),vec3(2.35,.2,.008),local.mul(facing).pow(1.4)).mul(local.pow(1.6)).mul(facing).mul(light).mul(1.15)
  // Molten rock hides its own mineral colour.
  m.colorNode=m.colorNode.mul(local.mul(.93).oneMinus())
  m.needsUpdate=true
}

// Dust and rain. Both derive their positions from the frame number.
const puff=(()=>{
  const c=document.createElement('canvas');c.width=c.height=128
  const g=c.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64)
  r.addColorStop(0,'#fff8');r.addColorStop(.5,'#fff3');r.addColorStop(1,'#fff0')
  g.fillStyle=r;g.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
})()
const dust=new T.Group()
for(let k=0;k<56;k++) {
  const s=new T.Sprite(new T.SpriteMaterial({map:puff,transparent:true,depthWrite:false,fog:false}))
  s.visible=false;s.renderOrder=20;dust.add(s)
}
scene.add(dust)
function cloud(t,{w=9,d=4,size=1.5,color=0x8b8a86,k=1,y=.1,rise=.9}={}) {
  for(const [j,s] of dust.children.entries()) {
    const birth=noise(j)*.5,u=(t-birth)/1.5
    s.visible=u>0&&u<1
    if(!s.visible)continue
    s.position.set((noise(j+.3)-.5)*w,y+rise*u*(.4+noise(j+.7)),(noise(j+.5)-.35)*d+u*.9)
    s.scale.setScalar(size*(.45+1.5*u)*(.6+.8*noise(j+.9)))
    s.material.rotation=noise(j+.2)*6+u*.5
    s.material.color.set(color)
    s.material.opacity=k*.5*Math.sin(Math.PI*Math.sqrt(u))
  }
}
const drops=900,rain=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(drops*6),3)),
  new T.LineBasicMaterial({color:0xc9dcec,transparent:true,opacity:.34,depthWrite:false,fog:false}))
rain.frustumCulled=false;rain.visible=false;rain.renderOrder=21;scene.add(rain)
function pour(t,k=1) {
  rain.visible=k>0;rain.material.opacity=.34*k
  const p=rain.geometry.attributes.position
  for(let j=0;j<drops;j++) {
    const x=(noise(j)-.5)*14,z=noise(j+.31)*13-5,y=8-(noise(j+.77)*8+t*13)%8
    p.setXYZ(2*j,x,y,z);p.setXYZ(2*j+1,x+.03,y+.34,z)
  }
  p.needsUpdate=true
}

let shown='',rock,rest,extras=[]
const add=o=>{scene.add(o);extras.push(o);return o}
const world=()=>scene.children.find(o=>o.children?.some(m=>m.userData.ranges))
// Build a demo scene once per shot and keep the resting vertices.
async function show(key,settings) {
  if(shown===key)return false
  for(const o of extras)scene.remove(o)
  extras=[]
  Object.assign(state,{seed:42,lod:'near',environment:'graybox',profile:'game',form:'wall',rock:'sandstone'},settings)
  if(settings.kind)state.process=settings.process??formations[settings.kind].value
  await build(true)
  rock=world().children.find(m=>m.userData.ranges)
  if(state.kind==='basalt'&&state.view==='cabinet')glow(rock.material)
  rest=null;shown=key
  return true
}
const cabinet=(kind,variant,process,seed=42)=>({view:'cabinet',kind,variant,process,seed})
const keep=()=>rest??={p:rock.geometry.attributes.position.array.slice()}
const parts=()=>{
  const s=state,shape=formation({kind:s.kind,form:s.variant,id:s.variant,seed:s.seed,lod:s.lod,[processOf(s.kind,s.variant)]:s.process})
  const base=rock.userData.ranges.find(r=>r.id===s.variant)??rock.userData.ranges[0]
  const p=keep().p,index=rock.geometry.index.array
  return shape.parts.map(part=>{
    let first=Infinity,last=0
    for(let k=part.start;k<part.start+part.count;k++){const v=index[base.start+k];first=Math.min(first,v);last=Math.max(last,v)}
    let x=0,z=0,top=-9
    for(let v=first;v<=last;v++){x+=p[3*v];z+=p[3*v+2];top=Math.max(top,p[3*v+1])}
    return {first,last,x:x/(last-first+1),z:z/(last-first+1),top}
  })
}
function touch(normals) {
  const a=rock.geometry.attributes
  a.position.needsUpdate=true
  if(normals)a.normal.needsUpdate=true
  sun.shadow.needsUpdate=true
}
// Push whole columns or blades out of the ground. `when` gives each its
// own start between 0 and 1.
let pieces
function rise(t,when,long=.35) {
  keep();pieces??=parts()
  const p=rock.geometry.attributes.position.array
  for(const [k,q] of pieces.entries()) {
    const u=clamp((t-when(q,k))/long),e=1-(1-u)**3+.055*Math.sin(u*Math.PI)*(1-u)*4*(u>.5?1:0)
    const drop=(q.top+.25)*(1-e)
    for(let v=q.first;v<=q.last;v++)p[3*v+1]=rest.p[3*v+1]-drop
  }
  touch()
}
// Blend between builds of the same mesh at different process values.
async function keyed(kind,variant,values) {
  const names=['position','normal','color','visibility'],frames=[]
  for(const v of values) {
    await build2(cabinet(kind,variant,v))
    const a=rock.geometry.attributes
    frames.push(Object.fromEntries(names.filter(n=>a[n]).map(n=>[n,a[n].array.slice()])))
  }
  if(frames.some(f=>f.position.length!==frames[0].position.length))throw Error('Topology changes in '+variant)
  return k=>{
    const x=clamp(k)*(frames.length-1),j=Math.min(frames.length-2,Math.floor(x)),u=x-j
    for(const n in frames[0]) {
      const a=rock.geometry.attributes[n],A=frames[j][n],B=frames[j+1][n]
      for(let i=0;i<A.length;i++)a.array[i]=mix(A[i],B[i],u)
      a.needsUpdate=true
    }
    sun.shadow.needsUpdate=true
  }
}
async function build2(settings) {
  for(const o of extras)scene.remove(o)
  extras=[];rest=pieces=null
  Object.assign(state,{seed:42,lod:'near'},settings)
  await build(true)
  rock=world().children.find(m=>m.userData.ranges)
}

const v3=a=>new T.Vector3(...a)
function look(eye,aim,fov=36,shake=0,f=0) {
  camera.fov=fov;camera.updateProjectionMatrix()
  camera.position.set(...eye)
  if(shake){camera.position.x+=Math.sin(f*2.31)*shake;camera.position.y+=Math.sin(f*3.17+1)*shake}
  camera.lookAt(...aim);camera.updateMatrixWorld()
}
const blend=(a,b,k)=>a.map((v,i)=>mix(v,b[i],k))
const move=(a,b,k,fov,shake,f)=>look(blend(a[0],b[0],k),blend(a[1],b[1],k),Array.isArray(fov)?mix(...fov,k):fov,shake,f)
const orbit=(aim,az,el,d)=>[aim[0]+Math.sin(az)*Math.cos(el)*d,aim[1]+Math.sin(el)*d,aim[2]+Math.cos(az)*Math.cos(el)*d]
let morph={}

// A single landscape with every formation, for the last shot.
async function everything() {
  if(!await show('pack',cabinet('basalt','rosette',.35)))return
  world().visible=false
  const list=[
    ['basalt','rosette',0,-2.2,.0,.3],['basalt','organ',-11.4,-5.6,.42,.35],['hoodoo','spires',10.6,-4.8,-.4,.7],['tsingy','corridor',19.6,-11,-.5,.6],
    ['basalt','causeway',-7.1,3.9,.2,.3],['hoodoo','goblins',8.3,2.8,-.3,.6],['tsingy','maze',-20.5,-11.5,.5,.7],['hoodoo','chimneys',3.4,-14.5,.1,.5],
    ['concretion','split',2.7,4.9,.35,.6],['concretion','whole',4.35,4.1,.9,.5],['concretion','trovant',-1.75,5.2,.6,.6],['hoodoo','mushroom',-3.8,-13.5,.4,.6]
  ]
  const n=121,step=.75,ground={origin:[-45,-52],step:[step,step],rows:Array.from({length:n},(_,j)=>Array.from({length:n},(_,i)=>{
    const x=-45+i*step,z=-52+j*step,d=Math.max(0,Math.hypot(x,z+4)-24)
    return .1*Math.sin(x*.31+1)*Math.cos(z*.27)+.03*Math.sin(x*.9-z*.7)+.012*d*d*(z<0?1:.2)
  }))}
  const stones=[]
  for(let k=0;k<150;k++){const x=(noise(k)-.5)*30,z=1.5+noise(k+.4)*7.5,s=.1+.22*noise(k+.8)**3;stones.push({id:'s'+k,kind:'talus',rock:x<-3?'basalt':x>5?'badland':'concretion',x,z,yaw:noise(k+.1)*6,size:[s*1.3,s*.8,s],age:.6,detailCap:'mid'})}
  const plan={seed:42,lod:'near',terrain:ground,formations:list.map(([kind,form,x,z,yaw,v])=>({kind,form,id:form,x,z,yaw,[processOf(kind,form)]:v,...(form==='trovant'?{size:[2.1,1.5,1.8]}:{})})),pieces:stones,
    occlusion:{groundY:0,radius:1.25,directions:12,resolution:512}}
  const result=compile(plan)
  const group=add(new T.Group())
  group.userData.all=[]
  for(const cell of result.cells) {
    const [map,normalRoughness,normalHeight]=await loadMaps(cell.material)
    const m=mesh(cell,stoneMaterial(cell.material,{strength:{basalt:.4,karst:.35}[cell.material]??.55,map,normalRoughness,weather,
      erosion:{normalHeight,tile:1,strength:.5},moss:{basalt:.52,karst:.3,concretion:.4}[cell.material]??0,occlusion:true,sourceCoordinates:!!cell.rockPositions}))
    if(cell.material==='basalt')glow(m.material)
    m.castShadow=m.receiveShadow=true;group.add(m)
  }
  const p=[],i=[]
  for(let j=0;j<n;j++)for(let k=0;k<n;k++){p.push(-45+k*step,ground.rows[j][k],-52+j*step);const a=j*n+k;if(j<n-1&&k<n-1)i.push(a,a+n,a+1,a+1,a+n,a+n+1)}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setIndex(i);geo.computeVertexNormals()
  const mat=new T.MeshStandardNodeMaterial({roughness:.95,transparent:true})
  const g=texture(weather,positionWorld.xz.mul(.41)).r.sub(.5).mul(.24).add(texture(weather,positionWorld.xz.mul(.05)).r.sub(.5).mul(.4)).add(1)
  mat.colorNode=vec3(.15,.153,.152).mul(g)
  mat.opacityNode=smoothstep(25,38,positionWorld.xz.length()).oneMinus()
  const floor=new T.Mesh(geo,mat);floor.receiveShadow=true;group.add(floor)
  const sky=studySky(),h=positionWorld.y
  sky.material.colorNode=blendNode(blendNode(vec3(.95,.42,.17),vec3(.42,.2,.17),smoothstep(-2,11,h)),vec3(.035,.05,.095),smoothstep(5,46,h))
  group.add(sky)
  sun.intensity=5.2
  scene.children.filter(o=>o.isHemisphereLight).forEach(o=>{o.intensity=1.5;o.color.set(0xa9bbe0);o.groundColor.set(0x8a6a58)})
  Object.assign(sun.shadow.camera,{left:-27,right:27,top:24,bottom:-24,far:140});sun.shadow.camera.updateProjectionMatrix()
  sun.position.set(-26,12,19);sun.shadow.needsUpdate=true
}

// A player's path through the gorge, found on the colliders alone.
function passage(boxes) {
  const inside=(poly,x,z)=>{let s=0;for(let k=0;k<poly.length;k++){const [a,b]=poly[k],[c,d]=poly[(k+1)%poly.length],t=Math.sign((c-a)*(z-b)-(d-b)*(x-a));if(t&&s&&t!==s)return false;s||=t}return true}
  const step=.1,w=104,d=84,X=i=>i*step-5.2,Z=j=>j*step-4.2
  const clear=(x,z,r)=>!boxes.some(c=>c.top>.1&&(inside(c.footprint,x,z)||Array.from({length:12},(_,k)=>[x+r*Math.cos(k*Math.PI/6),z+r*Math.sin(k*Math.PI/6)]).some(q=>inside(c.footprint,...q))))
  const cost=new Float32Array(w*d)
  for(let j=0;j<d;j++)for(let i=0;i<w;i++)cost[j*w+i]=!clear(X(i),Z(j),.3)?Infinity:clear(X(i),Z(j),.5)?1:3.2
  const dist=new Float32Array(w*d).fill(Infinity),back=new Int32Array(w*d).fill(-1),open=[]
  for(let j=14;j<d-14;j++)if(cost[j*w]<9){dist[j*w]=0;open.push(j*w)}
  while(open.length) {
    let b=0;for(let k=1;k<open.length;k++)if(dist[open[k]]<dist[open[b]])b=k
    const a=open.splice(b,1)[0],i=a%w,j=a/w|0
    if(i===w-1){const path=[];for(let k=a;k>=0;k=back[k])path.push([X(k%w),Z(k/w|0)]);return path.reverse()}
    for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const x=i+u,y=j+v;if(x<0||y<14||x>=w||y>=d-14)continue
      const n=y*w+x,c=dist[a]+cost[n]*Math.hypot(u,v)
      if(c<dist[n]){if(dist[n]===Infinity)open.push(n);dist[n]=c;back[n]=a}
    }
  }
  throw Error('No passage')
}
function cage(boxes) {
  const p=[]
  for(const {footprint:f,bottom,top} of boxes)for(let k=0;k<f.length;k++) {
    const a=f[k],b=f[(k+1)%f.length],low=Math.max(.02,bottom)
    p.push(a[0],low,a[1],b[0],low,b[1],a[0],top,a[1],b[0],top,b[1],a[0],low,a[1],a[0],top,a[1])
  }
  const lines=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(p,3)),new T.LineBasicMaterial({color:0xff8b3d,transparent:true,fog:false}))
  lines.renderOrder=22
  return lines
}

const source=[
  "<q>import</q> { compile } <q>from</q> <u>'geolojs'</u>\n\n",
  "<q>const</q> { cells, objects } = compile({\n",
  "  seed: <s>42</s>,\n",
  "  formations: [{\n",
  "    kind: <u>'basalt'</u>,\n    form: <u>'rosette'</u>,\n",
  "    cooling: @\n",
  "  }]\n})"
]
function typed(k,value,hot) {
  const text=source.join('').replace('@',hot?`<em>${value}</em>`:`<s>${value}</s>`)
  let left=Math.round(k*text.replace(/<[^>]+>/g,'').length),r=''
  for(const bit of text.split(/(<[^>]+>)/)) {
    if(bit[0]==='<'){r+=bit;continue}
    r+=`<span>${bit.slice(0,left)}</span><span style="opacity:0">${bit.slice(left)}</span>`;left=Math.max(0,left-bit.length)
  }
  html+=`<div class="code"><pre>${r}</pre></div>`
}

const seeds=[['basalt','organ',.3,7],['tsingy','maze',.7,11],['hoodoo','spires',.6,19],['basalt','causeway',.4,23],['hoodoo','goblins',.6,31],['basalt','rosette',.35,73]]
export const scenes={
  async erupt(f,x,t) {
    await show('erupt',cabinet('basalt','organ',.35))
    // Already under way on the first frame.
    rise(t+.32,q=>.03+Math.abs(q.x)*.13+noise(q.x*7+q.z)*.12+(q.z<0?.06:0),.5)
    heat.value=1.12*(1-ease(.35,1.75,t))
    cloud(t+.42,{k:.95,color:t<.7?0xb98c70:0x918e8a,w:11,d:5})
    move([[-3.4,.55,7.6],[0,2.5,0]],[[-5.2,1.15,10.4],[-.1,2.75,0]],out(0,1,x),[50,40],.05*(1-ease(.1,1.1,t)),f)
    if(t<.98)punch('Rock is slow.',t/2);else punch('Not here.',(t-.98)/1)
  },
  async crack(f,x,t) {
    const k=ease(.04,.72,x)
    if(shown!=='crack'){await show('crack',cabinet('concretion','split',0));morph.crack=null}
    const step=Math.round(k*24)
    if(morph.crack!==step){await build2(cabinet('concretion','split',step/24));morph.crack=step}
    move([[-1.35,1.25,3.6],[-.32,.86,0]],[[-.9,1.02,2.75],[-.33,.88,0]],ease(0,1,x),36)
    punch('Crack it.',x)
  },
  async wear(f,x) {
    if(shown!=='wear'){morph.wear=await keyed('hoodoo','goblins',[0,.2,.4,.6,.8,1]);shown='wear'}
    morph.wear(ease(.04,.85,x))
    move([[-4.3,1.05,6.7],[-.1,1.25,0]],[[-2.7,.85,6.3],[-.1,1.3,0]],x,40)
    cloud(.5+x*.8,{k:.35,color:0xb98a62,rise:.4,w:10})
    punch('Wear it down.',x)
  },
  async split(f,x,t) {
    await show('split',{view:'cut'})
    const pull=t<.8?out(.02,.42,t):1-ease(.86,1.02,t)**2,input=document.querySelector('#separation')
    input.value=100*pull;input.dispatchEvent(new Event('input'))
    const hit=t>1.02?Math.max(0,1-(t-1.02)*4):0
    move([[-4.9,2.5,-8.4],[-1.35,1.35,-.4]],[[-4.1,2.05,-7.2],[-1.5,1.38,-.2]],ease(0,1,x),36,.03*hit,f)
    if(t<.86)punch('Break it.',x);else punch('It still fits.',(t-.98)/1)
  },
  async seeds(f,x) {
    const j=Math.min(5,Math.floor(x*6)),u=x*6-j,[kind,variant,v,seed]=seeds[j]
    await show('seed'+j,cabinet(kind,variant,v,seed));heat.value=0
    const p=cases[kind].forms[variant],e=v3(p.eye).sub(v3(p.aim)).applyAxisAngle(new T.Vector3(0,1,0),.1+u*.05).multiplyScalar(.93-.05*u).add(v3(p.aim))
    look(e.toArray(),p.aim)
    big('Seed '+seed)
  },
  async rewind(f,x) {
    const j=Math.max(0,2-Math.floor(x*3)),names=[['hoodoo','spires',.6],['basalt','causeway',.3],['tsingy','corridor',.6]],[kind,variant,v]=names[2-j]
    if(await show('rewind'+j,cabinet(kind,variant,v)))pieces=null
    const u=x*3-(2-j)
    if(j)rise(1-u,()=>0,1);else rise(0,()=>0,1)
    const p=cases[kind].forms[variant]
    look(p.eye,p.aim,36+8*u)
    const age=START*ease(0,.95,x)
    html+=`<div class="side"></div><div class="age"><b>${Math.round(age)}<small>million years ago</small></b></div>`
    timeline(age)
    fill('#fff6e8',.55*Math.max(0,1-x*7));fill('#07090a',ease(.86,1,x))
  },
  async tsingy(f,x,t) {
    if(await show('tsingy',cabinet('tsingy','corridor',.6)))pieces=null
    rise(t,q=>.1+Math.hypot(q.x,q.z)*.1+noise(q.x)*.15,.75)
    pour(t,ease(.1,.3,t)*(1-ease(1.75,2,t)*.4))
    cloud(t+.1,{k:.4,w:9,d:5,color:0x9a9890})
    move([[-6.6,1.05,7.8],[.4,2.1,0]],[[-3.7,1.5,7.5],[.2,2.25,0]],ease(0,1,x),[44,38],.02*(1-ease(.3,1.1,t)),f)
    place(170,170,'Madagascar','A sea floor. Rain sharpened it later.',x)
    fill('#07090a',1-ease(0,.12,x))
  },
  async elbe(f,x) {
    await show('elbe',{view:'outcrop',rock:'gohrisch',form:'wall',environment:'woodland'})
    renderer.toneMappingExposure=1.5
    move([[-4.1,1.15,6.2],[-.9,1.05,.4]],[[-1.3,.95,5.5],[-.75,1.1,.3]],ease(-.15,1.1,x),[42,42])
    place(90,170,'Saxony','Sand in a shallow sea. Water hollowed it.',x)
  },
  async causeway(f,x,t) {
    if(await show('causeway',cabinet('basalt','causeway',.42)))pieces=null
    rise(t+.1,q=>.02+Math.hypot(q.x-1.2,q.z+1.4)*.1+noise(q.x*3+q.z)*.1,.5)
    heat.value=1.25*(1-ease(.5,1.75,t))
    cloud(t+.1,{k:.8,color:0xd9dde0,w:9,d:7,size:1.3,rise:1.6})
    move([[-4.6,.85,7.4],[.1,.75,0]],[[-6.1,2.15,8.6],[-.1,.75,-.2]],ease(0,1,x),[44,38],.025*(1-ease(.2,1,t)),f)
    place(60,90,'Northern Ireland','Lava cools into columns.',x)
  },
  async spires(f,x) {
    heat.value=0
    if(shown!=='spires'){morph.spires=await keyed('hoodoo','spires',[0,.2,.4,.6,.8,1]);shown='spires'}
    morph.spires(ease(.08,.86,x))
    const a=mix(-.62,-.2,ease(-.1,1.1,x))
    look(orbit([-.4,2.75,0],a,-.1,12.2),[-.4,2.9,0],38)
    place(50,60,'Utah','Mud in a lake. Ice carved the towers.',x)
  },
  async trovants(f,x) {
    if(shown!=='trovants'){morph.trovants=await keyed('concretion','trovant',[0,.17,.33,.5,.67,.83,1]);shown='trovants'}
    morph.trovants(ease(.03,.9,x))
    move([[-2.6,1.1,5.5],[-.15,.8,0]],[[-1.4,1,5],[-.1,.8,0]],ease(0,1,x),36)
    place(6,50,'Romania','Loose sand hardens into lobes.',x)
  },
  async creek(f,x,t) {
    await show('creek',{view:'outcrop',environment:'woodland'})
    const w=world();if(w.userData.phase)w.userData.phase.value=t*1.6
    const eye=new T.CatmullRomCurve3([[-5.3,2,9.8],[-3.9,1.45,6.6],[-1.6,.8,6.2],[1.1,.75,7.7]].map(v3)).getPoint(ease(-.08,1.12,x))
    const aim=new T.CatmullRomCurve3([[-.7,1.6,1.3],[-1.2,1.15,1.6],[-.5,.75,2.4],[.2,.75,2.7]].map(v3)).getPoint(ease(-.08,1.12,x))
    look(eye.toArray(),aim.toArray(),40)
    place(0,6,'A creek in the woods','The wall falls. The water rounds the pieces.',x)
  },
  async walk(f,x,t) {
    if(await show('walk',cabinet('tsingy','corridor',.6))) {
      const {objects}=compile(cabinetPlan(state)),boxes=objects.find(o=>o.colliders).colliders
      morph.cage=add(cage(boxes))
      morph.walk=new T.CatmullRomCurve3(passage(boxes).filter((_,k)=>k%7===0).map(([a,b])=>new T.Vector3(a,1.55,b)))
    }
    const k=mix(.05,.52,x),eye=morph.walk.getPointAt(k),aim=morph.walk.getPointAt(Math.min(1,k+.17))
    look([eye.x,eye.y+.035*Math.sin(t*11),eye.z],[aim.x,1.72,aim.z],66)
    morph.cage.material.opacity=.95*ease(.4,.5,x)
    if(x<.45)punch('Walk through it.',x);else punch('Colliders included.',x-.45)
  },
  async tiers(f,x) {
    const j=Math.min(2,Math.floor(x*3)),lod=['near','mid','far'][j]
    if(await show('tiers'+j,{...cabinet('hoodoo','spires',.75),lod})) {
      const wire=new T.LineSegments(new T.WireframeGeometry(rock.geometry),new T.LineBasicMaterial({color:0xfff0da,transparent:true,opacity:.42,fog:false}))
      wire.scale.setScalar(1.0015);add(wire)
      morph.count=formation({kind:'hoodoo',form:'spires',id:'spires',seed:42,lod,erosion:.75}).triangles
    }
    const a=mix(-.6,-.35,x);look(orbit([0,2.85,0],a,.02,12.6),[0,2.55,0],38)
    big(morph.count.toLocaleString('en-US')+' triangles')
  },
  async code(f,x,t) {
    const fast=t>=1.98,v=fast?.9:.25
    if(await show('code'+v,cabinet('basalt','rosette',v)))pieces=null
    const s=fast?t-1.86:t-.75
    rise(s,q=>.02+Math.hypot(q.x,q.top-3)*.045,.42)
    heat.value=fast?.95*(1-ease(.05,.75,s)):.95*ease(-.05,.02,s)*(1-ease(.2,1,s))
    cloud(s,{k:s>0?.6:0,w:8,d:4})
    look([-7.6,2.3,14.6],[-3.95,2.95,0],38)
    typed(ease(0,.24,x)*.995+.005,v,fast)
  },
  async pack(f,x,t) {
    await everything()
    heat.value=.34*(1-ease(.2,2.6,t))
    const k=out(0,.62,x)
    look(blend([-3.2,1.1,10.4],[-1.6,4.6,25.5],k).map((v,i)=>v+(i===0?.9*x:0)),blend([0,3,-2],[0,8.75,-4],k),mix(44,40,k))
    const a=ease(.16,.27,x),b=ease(.3,.4,x)
    html+=`<div class="pack" style="opacity:${a};transform:translateY(${(1-a)*26}px)"><b>GeoloJS</b><p>Strange stone for Three.js. Grown from a seed.</p></div>
      <div class="link" style="opacity:${b}"><b>github.com/maxliebscher/GeoloJS</b><p>Free and open source · WebGPU + WebGL 2</p></div>`
    fill('#fff6e8',.8*Math.max(0,1-t*5));fill('#07090a',ease(.955,1,x))
  }
}
export async function draw(name,f,frames) {
  html='';rain.visible=false;renderer.toneMappingExposure=1.03
  sun.color.set(name==='pack'?0xffc9a0:0xffebd3)
  for(const s of dust.children)s.visible=false
  await scenes[name](f,f/(frames-1),f/60)
  layer.innerHTML=html
  await new Promise(done=>requestAnimationFrame(()=>{renderer.render(scene,camera);done()}))
}

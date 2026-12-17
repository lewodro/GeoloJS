import * as T from 'three/webgpu'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {mesh} from '../src/three.js'
import {stoneMaterial,weatherTexture} from '../src/webgpu.js'
import {GeologyWorker,RefinementWorker} from '../src/client.js'
import {planLandscaping} from '../src/landscaping-planner.js'
import {makePlan,setting} from './world.js'
import {mossCover} from './moss.js'
import {prepareAggregate} from './ground.js'

const $=q=>document.querySelector(q),params=new URLSearchParams(location.search)
if(['127.0.0.1','localhost'].includes(location.hostname)) {
  const link=$('header a')
  link.href='https://github.com/maxliebscher/threejs-procedural-rocks-cliffs'
  link.textContent='Upstream ↗'
  link.setAttribute('aria-label','Original rocks and cliffs project on GitHub')
}
const state={view:'outcrop',form:'wall',rock:'sandstone',lod:'near',slope:'real',seed:42}
const views={
  outcrop:['01 / STRATIGRAPHY','Bedded cliff, fresh falls and river gravel',[-6.36,2.19,10.82],[-1.2,1.57,1.38]],
  cut:['02 / CROSS SECTION','Bedding through a vertical cut at z = 0 m',[-6,3,-12],[0,1.45,.1]],
  stones:['03 / SPECIMENS','Standing stone, capstone, slab and river cobble',[2.33,2.96,7.99],[-.36,.93,.22]],
  field:['04 / FIELD EDGE','Six runs with a clear farm entrance',[-16,22,33],[-2.25,1,-6]]
}
const names={sandstone:'Red sandstone',limestone:'Limestone',granite:'Granite'}
for(const [key,allowed] of Object.entries({view:Object.keys(views),rock:Object.keys(names),form:['wall','pillar','shelf'],
  lod:['near','mid','far'],slope:['real','steep','level','reverse']})) {
  const value=params.get(key)
  if(allowed.includes(value))state[key]=value
}
if(params.has('seed')&&Number.isSafeInteger(+params.get('seed')))state.seed=+params.get('seed')
const canvas=$('canvas'),stats=$('#stats')
const separation=$('#separation')
if(params.has('pull'))separation.value=params.get('pull')
const renderer=new T.WebGPURenderer({canvas,antialias:true,forceWebGL:params.has('gl')})
const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.05,160)
const controls=new OrbitControls(camera,canvas)
controls.maxPolarAngle=Math.PI*.493
controls.minDistance=.5
controls.maxDistance=70
scene.background=new T.Color(0x9caea7)
scene.fog=new T.FogExp2(0xd2d8ca,.021)
const sun=new T.DirectionalLight(0xfff0de,3.74)
sun.position.set(-7,10,5)
sun.castShadow=true
sun.shadow.mapSize.set(2048,2048)
sun.shadow.normalBias=.006
sun.shadow.bias=-.000015
sun.shadow.autoUpdate=false
scene.add(sun,sun.target,new T.HemisphereLight(0xd2e6ff,0xd7b5a2,1.77))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=1.03
const worker=new GeologyWorker(),materials=new Map(),textures=new Map(),images=new Map()
const weather=weatherTexture()
let world,revision=0,frame=0,last=-Infinity,motion=null,ready=false,completed=0
let section=null
// Exploded view of the same joint at the section plane. Translation only.
// Update the contiguous range for the slice without rebuilding the wall.
function refit() {
  if(!section)return
  const {geometry,range}=section
  const {position,rockPosition}=geometry.attributes
  const start=3*range.vertex,count=3*range.vertices
  const pull=Number(separation.value)*.026
  for(let k=start;k<start+count;k+=3) {
    position.array[k]=rockPosition.array[k]
    position.array[k+1]=rockPosition.array[k+1]
    position.array[k+2]=rockPosition.array[k+2]-pull
  }
  position.clearUpdateRanges()
  position.addUpdateRange(start,count)
  position.needsUpdate=true
  sun.shadow.needsUpdate=true
  invalidate()
}
separation.addEventListener('input',refit)
function invalidate() {
  if(!frame&&ready)frame=requestAnimationFrame(draw)
}
function draw(time) {
  frame=0
  if(time-last<1000/60-.6){invalidate();return}
  last=time
  if(motion) {
    // A queued frame can carry a timestamp earlier than the click.
    // Use the animation clock for both endpoints of the interval.
    motion.start??=time
    const t=Math.min(1,(time-motion.start)/(motion.eye?20100:7600))
    if(motion.eye) {
      const u=t-Math.sin(t*2*Math.PI)*.42/(2*Math.PI)
      motion.eye.getPoint(u,camera.position)
      motion.aim.getPoint(u,controls.target)
    }else{
      const a=.5-.5*Math.cos(t*2*Math.PI)
      camera.position.copy(motion.from).sub(controls.target).applyAxisAngle(new T.Vector3(0,1,0),a*.72).multiplyScalar(1-.48*a).add(controls.target)
    }
    controls.update()
    if(t>=1)stop()
    else invalidate()
  }
  // Keep the inspection volume clear when the framing has to move back
  // on a narrow screen, or the user dollies out to see the entire cut.
  if(scene.fog?.isFog&&state.view!=='outcrop') {
    const span=camera.position.distanceTo(controls.target)
    scene.fog.near=span+.54
    scene.fog.far=span+(state.view==='cut'?10:7)
  }
  renderer.render(scene,camera)
  if(completed&&completed===revision){
    canvas.dataset.ready='true'
    sessionStorage.removeItem('geolo:context-retries')
  }
  const info=renderer.info.render
  canvas.dataset.draws=info.drawCalls
  canvas.dataset.frames=Number(canvas.dataset.frames||0)+1
}
function stop(){motion=null;$('#move').textContent='▷'}
function reset() {
  stop()
  const [,,eye,target]=views[state.view]
  camera.fov=camera.aspect<1.1&&state.view==='field'?45:36
  controls.maxDistance=state.view==='field'?95:70
  camera.updateProjectionMatrix()
  camera.position.fromArray(eye)
  controls.target.fromArray(target)
  if(state.view==='outcrop'&&state.rock==='granite'){
    camera.position.set(-7.49,3.54,13.85)
    controls.target.set(-.55,1.94,.97)
  }
  if(state.rock==='sandstone'&&['outcrop','cut'].includes(state.view)){
    const cut=state.view==='cut'
    if(state.form==='shelf'){
      camera.position.fromArray(cut?[-3,1.98,-7.25]:[-3.14,1.62,7.83])
      controls.target.set(-.23,.86,cut?0:1.04)
    }else if(state.form==='pillar'){
      camera.position.fromArray(cut?[-3.2,2.61,-9.6]:[4.22,2.37,9.25])
      controls.target.set(.1,1.95,.35)
    }
  }
  if(camera.aspect<1.1&&state.view==='field'){
    camera.position.set(-54,54,-.6)
    controls.target.set(-4.15,2.2,-6)
  }else if(camera.aspect<.93&&state.view==='cut'&&state.rock==='sandstone'&&state.form==='wall'){
    camera.position.set(-6.43,3.54,-13.3)
    controls.target.set(-1.86,1.5,-.4)
  }else if(camera.aspect<1.28&&['stones','cut'].includes(state.view)){
    camera.position.sub(controls.target).multiplyScalar(Math.min(3.7,1.38/camera.aspect)).add(controls.target)
  }else if(camera.aspect<1.28) camera.position.sub(controls.target).multiplyScalar(Math.min(2.2,1.28/camera.aspect)).add(controls.target)
  controls.update()
  invalidate()
}
function resize() {
  const portrait=camera.aspect<1.1
  camera.aspect=innerWidth/innerHeight
  if(scene.fog?.isFog&&state.view==='outcrop')scene.fog.near=camera.aspect<1.1?20:12.1
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(1.75,devicePixelRatio))
  renderer.setSize(innerWidth,innerHeight,false)
  if(world&&portrait!==(camera.aspect<1.1))reset()
  invalidate()
}
function loadMaps(rock) {
  const files=['albedo','normal-opengl','roughness'].map(type=>rock+'-'+type+'.webp')
  if(!params.has('synthetic'))files.push('rock_pitted_mossy_disp_1k.jpg','rock_pitted_mossy_nor_gl_1k.jpg')
  if(!textures.has(rock))textures.set(rock,Promise.all(
    files.map(async (name,i)=>{
      if(!images.has(name))images.set(name,new T.TextureLoader().loadAsync('./assets/rock-materials/'+name))
      const tex=await images.get(name)
      if(i===0)tex.colorSpace=T.SRGBColorSpace
      tex.wrapS=tex.wrapT=T.RepeatWrapping
      tex.anisotropy=4
      return tex
    })))
  return textures.get(rock)
}
async function material(rock) {
  if(params.has('raw'))return new T.MeshStandardMaterial({vertexColors:true,roughness:.92})
  const wild=state.view==='outcrop'
  const occlusion=state.view!=='field'&&!params.has('legacy')
  const sourceCoordinates=(wild||state.view==='stones'||(state.view==='cut'&&state.rock==='sandstone'&&state.form==='wall'))&&!params.has('legacy')
  const key=rock+'/'+wild+'/'+occlusion+'/'+sourceCoordinates
  if(!materials.has(key)) materials.set(key,(async()=>{
    const [map,normalMap,roughnessMap,heightMap,detail]=await loadMaps(rock)
    const erosion=detail?{heightMap,normalMap:detail,tile:1,strength:rock==='granite'?.65:1,stochastic:occlusion&&!params.has('repeat')}:null
    return stoneMaterial(rock,{map,normalMap,roughnessMap,weather,erosion,waterline:wild?-.09:null,moss:wild?.87:occlusion?0:.32,debug:params.get('debug'),occlusion,sourceCoordinates,joints:occlusion})
  })())
  return materials.get(key)
}
function dispose(root) {
  if(!root)return
  scene.remove(root)
  root.traverse(m=>{
    if(!m.isMesh)return
    m.geometry.dispose()
    if(!m.userData.shared){m.material.map?.dispose();m.material.dispose()}
  })
}
async function legacy() {
  const centerline=[[-5,-1],[5,-1],[5,1],[-5,1]].map(([x,z])=>({x,z}))
  const plan=planLandscaping({centerline,closed:true,settings:{preset:'cliff',quality:'high',seed:state.seed}})
  const c=await new RefinementWorker().build({plan,terrain:'flat',options:{rockType:state.rock,cellM:.16,targetTriangles:12500}})
  const raw=c.meshes[0]
  raw.colors=new Float32Array(raw.positions.length).fill(.42)
  return {cells:[raw],metrics:{triangles:raw.indices.length/3,drawCalls:1},fines:[]}
}
async function build(home=false) {
  const token=++revision
  worker.cancel()
  delete canvas.dataset.ready
  const {view,rock,lod}=state
  section=null
  $('#refit').hidden=true
  stats.textContent='Building '+lod+'…'
  $('#slope').hidden=view!=='field'
  $('#form').hidden=rock!=='sandstone'||!['outcrop','cut'].includes(view)||params.has('legacy')
  $('#form').value=state.form
  for(const key of ['view','rock']) for(const el of document.querySelectorAll('[data-'+key+']'))
    el.setAttribute('aria-pressed',el.dataset[key]===state[key])
  $('#seed').textContent='Seed '+state.seed+' ↻'
  $('#lod').value=lod;$('#slope').value=state.slope
  const mat=material(rock)
  const gravel=view==='outcrop'?prepareAggregate(rock):null
  const tiers=home&&['outcrop','cut'].includes(view)&&lod!=='far'&&!params.has('legacy')?['far',lod]:[lod]
  for(const tier of tiers) {
    const plan=makePlan({...state,lod:tier})
    plan.joints=view!=='field'&&!params.has('legacy')&&!params.has('raw')
    if(view!=='field')plan.occlusion={groundY:view==='outcrop'?-.15:0,resolution:256,radius:.84,directions:tier==='near'?18:10}
    const t=performance.now()
    const [result,surface,aggregate]=await Promise.all([params.has('legacy')?legacy():worker.build({...plan,revision:token}),mat,gravel])
    if(!result||token!==revision)return
    const elapsed=performance.now()-t
    const slice=view==='cut'&&plan.cliff?.detach&&!params.has('legacy')
    if(slice) {
      // The exploded slab does not touch the studio ground. Remove the
      // placement shadow and preserve even illumination on its cut face.
      result.objects[0].supports=[]
      const {visibility,normals,ranges}=result.cells[0]
      for(let j=0;j<ranges[0].vertices;j++)visibility[j]=.5+.5*normals[3*j+1]
    }
    const next=setting(plan,view,result,weather,aggregate)
    if(view==='outcrop'&&!params.has('debug')&&!params.has('raw')&&!params.has('flatMoss')) {
      const moss=mossCover(plan,result,weather)
      if(moss)next.add(moss)
    }
    for(const cell of result.cells) {
      const m=mesh(cell,surface)
      if(slice) {
        section={geometry:m.geometry,range:cell.ranges[0]}
        $('#refit').hidden=false
        refit()
      }
      m.castShadow=m.receiveShadow=true;m.userData.shared=!params.has('raw')
      next.add(m)
    }
    const field=view==='field'
    const range=field?25:view==='stones'?4.2:9
    Object.assign(sun.shadow.camera,{left:-range,right:range,top:range,bottom:-range,near:.1,far:90})
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.needsUpdate=true
    sun.shadow.radius=view==='stones'?4:2.1
    sun.target.position.set(0,0,field?-6:0)
    sun.position.set(view==='cut'?10:10.4,11,view==='cut'?-9:8.5).multiplyScalar(field?2:1)
    const studio=view==='stones'||view==='cut'
    if(studio)sun.position.x=-6
    scene.fog=view==='outcrop'?new T.Fog(0x9caea9,camera.aspect<1.1?20:12.1,52):field?new T.FogExp2(0xd2d8ca,.005):new T.Fog(0x282e2d,view==='cut'?14:8.46,view==='cut'?23:15)
    scene.background.set(view==='outcrop'?0xdce9ef:studio?0x282e2d:0x333e39)
    dispose(world)
    world=next;scene.add(next)
    if(home&&tier===tiers[0])reset()
    $('#eyebrow').textContent=views[view][0]
    $('h1').textContent=names[rock]
    const captions={shelf:'Thin beds and a projecting ledge',pillar:'An isolated pillar split by steep joints'}
    $('#caption').textContent=slice?'Follow one bed across the break':view!=='outcrop'?views[view][1]:rock==='sandstone'?captions[state.form]??views[view][1]:'Jointed rock, fresh falls and river gravel'
    const {triangles,drawCalls}=result.metrics
    stats.textContent=tier!==lod?'Preview · refining…':triangles.toLocaleString('en-US')+' tris · '+drawCalls+' rock draw'+(drawCalls===1?'':'s')+'\n'+canvas.dataset.backend+' · '+Math.round(elapsed)+' ms'
    invalidate()
    if(tier===lod) {
      completed=token
      canvas.dataset.rockTriangles=triangles
    }
  }
}
function fail(e){stats.textContent=e.message;console.error(e)}
function select(key,value) {
  if(state[key]===value)return
  stop()
  state[key]=value
  build(key==='view'||key==='rock'||key==='seed'||key==='form').catch(fail)
}
for(const key of ['rock','view'])for(const b of document.querySelectorAll('[data-'+key+']'))b.onclick=()=>select(key,b.dataset[key])
for(const key of ['lod','slope','form'])$('#'+key).onchange=e=>select(key,e.target.value)
$('#seed').onclick=()=>select('seed',state.seed+1)
$('#reset').onclick=reset
$('#move').onclick=()=>{
  if(motion){stop();return}
  motion={from:camera.position.clone()}
  if(state.view==='outcrop'&&camera.position.z>4) {
    // Trace the deposit down to the actual slab, across the creek and
    // onto the crushed path. Keep focus and camera on separate splines.
    const path=(start,points)=>new T.CatmullRomCurve3([start.clone(),...points.map(p=>new T.Vector3(...p)),start.clone()])
    motion.eye=path(camera.position,[[-4.7,1.85,8.05],[-3.63,1.42,5.71],[-1.87,.76,5.46],
      [-.41,.65,5.8],[1.51,.59,7.53],[3.23,.86,8.28],[4.1,1.58,9.43],[2.5,2.16,11.5],[-1.75,2.39,11.68]])
    motion.aim=path(controls.target,[[-1.55,1.35,1.46],[-1.62,.75,1.75],[-.62,.08,3.84],
      [1.13,.077,4.87],[2.91,.02,6.52],[3.46,.14,6.29],[2.88,.62,3.83],[.74,1.4,1.44],[-.59,1.56,1.32]])
  }
  $('#move').textContent='Ⅱ'
  invalidate()
}
controls.addEventListener('change',invalidate)
controls.addEventListener('start',stop)
addEventListener('resize',resize)
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault()
  ready=false
  canvas.dataset.lost='true'
  delete canvas.dataset.ready
  worker.cancel()
  const tries=Number(sessionStorage.getItem('geolo:context-retries')||0)
  if(tries>=2){stats.textContent='Graphics unavailable. Reload to retry.';return}
  sessionStorage.setItem('geolo:context-retries',String(tries+1))
  stats.textContent='Restoring graphics…'
  setTimeout(()=>location.reload(),350)
})
async function start(){
  await renderer.init()
  canvas.dataset.backend=renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2'
  resize()
  ready=true
  if(params.has('clean'))document.body.classList.add('clean')
  if(params.has('qa'))window.study={scene,camera,renderer,controls,state,build,reset,invalidate,T,sun,loadMaps,weather,stoneMaterial}
  await build(true)
}
start().catch(fail)

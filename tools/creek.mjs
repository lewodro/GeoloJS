import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {preview} from 'vite'
import {chromium} from 'playwright'

// Measure a fixed tour without the UI, over the complete display pipeline.
// A one-pixel copy synchronizes the result. This time includes CPU work,
// command submission, rendering, conversion and readback. It is not GPU time.
const args=process.argv.slice(2)
const roots=args.filter(s=>!s.startsWith('--'))
if(!roots.length)roots.push('.')
const browser=await chromium.launch({headless:true,channel:'chromium',args:['--enable-unsafe-webgpu','--enable-unsafe-swiftshader']})
const gpu=args.includes('--gpu')
const query=(args.includes('--woodland')?'&environment=woodland':'')+(args.includes('--full')?'&profile=full':'')
const viewport={width:1280,height:720}
const runs=[],targets=[],servers=[]
await mkdir('output',{recursive:true})
try {
  for(const root of roots) {
    const {version}=JSON.parse(await readFile(path.join(root,'package.json')))
    const server=await preview({root:path.resolve(root),configFile:false,base:'./',preview:{host:'127.0.0.1',port:0,open:false}})
    servers.push(server)
    const page=await browser.newPage({viewport,deviceScaleFactor:1})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    {
      await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?qa&clean&'+(gpu?'':'gl')+'&lod=near'+query)
      await page.waitForSelector('canvas[data-ready]',{timeout:180000})
      const sample=await page.evaluate(()=>{
        const {renderer,scene,camera}=study
        const world=scene.children.at(-1),canvas=renderer.domElement
        const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
        const resources=[],arrayBuffers=new Set()
        let bytes=0,rockBytes=0,rocks=0,triangles=0,rockDraws=0
        world.traverse(m=>{
          if(!m.isMesh)return
          const geo=m.geometry
          const n=(geo.index?.count??geo.attributes.position.count)/3*(m.isInstancedMesh?m.count:1)
          triangles+=n
          const isStone=!!m.userData.ranges
          if(isStone){rocks+=n;rockDraws++}
          for(const attribute of [geo.index,...Object.values(geo.attributes)])if(attribute&&!arrayBuffers.has(attribute.array.buffer)) {
            arrayBuffers.add(attribute.array.buffer)
            bytes+=attribute.array.byteLength
            if(isStone)rockBytes+=attribute.array.byteLength
          }
          resources.push([m.name||m.material.type,n])
        })
        // Avoid scheduling interactive frames during the measured sweep.
        const frame=t=>{
          const cam=camera
          cam.position.set(-6.36+4.57*t,2.19-1.42*t,10.82-5.19*t)
          cam.lookAt(-1.2+t,1.57-.84*t,1.38+1.25*t)
          cam.updateMatrixWorld()
          if(world.userData.phase)world.userData.phase.value=t
          renderer.info.reset()
          const start=performance.now()
          renderer.render(scene,cam)
          ctx.drawImage(canvas,640,360,1,1,0,0,1,1)
          ctx.getImageData(0,0,1,1)
          const {triangles,drawCalls}=renderer.info.render
          return [performance.now()-start,triangles,drawCalls]
        }
        for(const t of [0,.5,1,0])frame(t)
        window.traverseCreek=async()=>{
          const times=[]
          frame(0)
          for(let i=0;i<31;i++){
            await new Promise(resolve=>requestAnimationFrame(resolve))
            times.push(frame(i/30))
          }
          return times
        }
        return {backend:canvas.dataset.backend,profile:study.state.profile??'original',environment:study.state.environment??'woodland',
          rocks,rockDraws,rockBytes,triangles,bytes,resources}
      })
      assert.equal(sample.backend,gpu?'WebGPU':'WebGL 2')
      assert.equal(sample.rockDraws,1)
      assert.ok(sample.rocks>1000)
      if(sample.profile==='game')assert.ok(sample.rocks<=30000)
      targets.push({page,errors,version,sample,times:[],passes:[]})
    }
  }
  // Warm both builds before collecting results. Balance which one renders
  // first so launch overhead and power transitions don't favor one version.
  const quantile=(times,k,p)=>+times.map(t=>t[k]).sort((a,b)=>a-b)[Math.ceil(times.length*p)-1].toFixed(2)
  const sweeps=targets.length>1?4:1
  for(let pass=0;pass<sweeps;pass++){
    for(const target of pass%2?[...targets].reverse():targets) {
      await target.page.bringToFront()
      const block=await target.page.evaluate(()=>window.traverseCreek())
      target.times.push(...block)
      target.passes.push(quantile(block,0,.5))
    }
  }
  for(const {version,sample,errors,times,passes} of targets) {
    assert.deepEqual(errors,[])
    const result={version,...sample,submitted:quantile(times,1,.5),drawCalls:quantile(times,2,.5),
      msMedian:quantile(times,0,.5),ms95:quantile(times,0,.95),frames:times.length,passes}
    assert.ok(result.submitted>=sample.rocks)
    runs.push(result)
    console.log(result)
  }
} finally {
  await browser.close()
  await Promise.all(servers.map(server=>server.close()))
}
await writeFile('output/creek-'+(gpu?'gpu':'gl')+(query?'-comparison':'')+'.json',JSON.stringify({viewport,runs},null,2)+'\n')

import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Worker} from 'node:worker_threads'
import {compile,heightAt,waterDistance,formation} from '../src/index.js'
import {GeologyWorker} from '../src/client.js'

const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,a+' is not '+b)
const corners=new Float32Array([0,0,0, 1,0,0, 0,0,1, 1,.24,1])

test('a patch keeps the diagonal of the host mesh',()=>{
  const grid={origin:[0,0],step:[1,1],rows:[[0,0],[0,.24]]}
  near(heightAt(grid,.5,.5),0)
  near(heightAt({positions:corners,indices:[0,2,1,1,2,3]},.5,.5),0)
  near(heightAt({positions:corners,indices:[0,3,1,0,2,3]},.5,.5),.12)
  // Winding does not decide what counts as ground.
  near(heightAt({positions:corners,indices:[0,1,3,0,3,2]},.5,.5),.12)
})

test('patches report holes, borders and broken input',()=>{
  // A 3 x 3 m plane without its middle square.
  const p=[],i=[]
  for(let z=0;z<4;z++)for(let x=0;x<4;x++)p.push(x,.5,z)
  for(let z=0;z<3;z++)for(let x=0;x<3;x++)if(x!==1||z!==1){const a=z*4+x;i.push(a,a+4,a+1,a+1,a+4,a+5)}
  const terrain={positions:p,indices:i}
  assert.ok(Number.isNaN(heightAt(terrain,1.5,1.5)))
  assert.ok(Number.isNaN(heightAt(terrain,-.1,1)))
  near(heightAt(terrain,2.5,.5),.5)
  const put=(x,z,size=[.5,.3,.5])=>compile({terrain,pieces:[{id:'s',x,z,size}]}).objects[0]
  near(put(.5,.5).coverage,1)
  assert.ok(put(1.5,1.1).coverage<.8,'a hole below the stone is reported')
  assert.ok(put(0,.5).coverage<.7,'a footprint beyond the border is reported')
  assert.throws(()=>put(40,1),/No terrain/)
  assert.throws(()=>compile({terrain,formations:[{id:'f',x:50}]}),/No terrain/)
  assert.throws(()=>compile({terrain:{positions:p,indices:[0,1,99]},pieces:[]}),RangeError)
  assert.throws(()=>compile({terrain:{positions:[0,NaN,0,1,0,0,0,0,1],indices:[0,1,2]},pieces:[]}),RangeError)
})

// A narrow roof along Z. No vertex of a wide slab has to sit above it.
const ridge={positions:new Float32Array([-3,0,-3, -.03,0,-3, 0,.2,-3, .03,0,-3, 3,0,-3, -3,0,3, -.03,0,3, 0,.2,3, .03,0,3, 3,0,3]),
  indices:new Uint32Array([0,1,2,3].flatMap(k=>[k,k+5,k+1,k+1,k+5,k+6]))}

test('a slab rests on a ridge between its vertices',()=>{
  const {objects:[slab],cells:[cell]}=compile({terrain:ridge,pieces:[{id:'slab',kind:'slab',size:[2.4,.3,1.6],tilt:0}]})
  assert.ok(slab.supports.length)
  for(const s of slab.supports) {
    near(s.y,heightAt(ridge,s.x,s.z),1e-5)
    assert.ok(Math.abs(s.x)<.031&&s.y>.1,'the witness lies on the ridge')
  }
  let least=Infinity
  for(let k=0;k<cell.positions.length;k+=3)least=Math.min(least,cell.positions[k+1]-heightAt(ridge,cell.positions[k],cell.positions[k+2]))
  assert.ok(least>-1e-5)
})

test('stones on both sides of a shared edge see the same ground',()=>{
  const left={positions:[0,0,0, 1,.1,0, 0,0,1, 1,.3,1],indices:[0,2,1,1,2,3]}
  const right={positions:[1,.1,0, 2,.6,0, 1,.3,1, 2,.2,1],indices:[0,2,1,1,2,3]}
  for(let z=0;z<=1;z+=.05)near(heightAt(left,1,z),heightAt(right,1,z))
  const both={positions:[...left.positions,...right.positions],indices:[...left.indices,...right.indices.map(k=>k+4)]}
  const pieces=[{id:'a',x:.45,z:.5,size:[.5,.3,.4]},{id:'b',x:1.5,z:.5,size:[.5,.3,.4]}]
  const whole=compile({terrain:both,pieces}).objects
  assert.deepEqual(compile({terrain:left,pieces:[pieces[0]]}).objects[0].supports,whole[0].supports)
  assert.deepEqual(compile({terrain:right,pieces:[pieces[1]]}).objects[0].supports,whole[1].supports)
})

test('worker and main thread agree on patches, formations and water',{timeout:60000},async()=>{
  const client=new GeologyWorker(()=>{
    const node=new Worker(new URL('./helpers/web-worker.mjs',import.meta.url),{workerData:{entry:'../../src/worker.js'}})
    const adapter={postMessage:data=>node.postMessage(data),terminate:()=>node.terminate()}
    node.on('message',data=>adapter.onmessage?.({data}))
    node.on('error',error=>adapter.onerror?.({message:error.message,preventDefault(){}}))
    return adapter
  })
  try {
    const input={lod:'mid',terrain:ridge,water:{line:[[-3,.1,0],[3,0,0]]},occlusion:{directions:4},
      formations:[{id:'ball',kind:'concretion',form:'split',x:1.4,size:[.9,.8,.9]}],
      pieces:[{id:'slab',kind:'slab',size:[1.9,.3,1.2],x:-.4,z:-1.4,tilt:0}]}
    const remote=await client.build(input)
    assert.deepEqual(remote,compile(input))
    assert.ok(remote.cells.every(c=>c.waterDistance.length===c.positions.length/3))
  } finally {client.terminate?.()??client.dispose?.()}
})

test('water distance follows a falling reach',()=>{
  // 20 m reach with 0.6 m fall and three stones 5 cm above local water.
  const line=[[0,1,0],[10,.7,0],[20,.4,0]],level=x=>1-.03*x
  const shape=formation({kind:'concretion',form:'whole',lod:'far',size:[.4,.3,.4]}).positions
  const stones=[1,10,19].map(x=>shape.map((v,k)=>k%3===0?v+x:k%3===1?v+level(x)+.05:v))
  const [a,b,c]=stones.map(p=>waterDistance(p,{line}))
  for(let k=0;k<a.length;k++) {
    // The surface tilts below each stone in the same way.
    near(a[k],b[k],1e-4);near(b[k],c[k],1e-4)
  }
  const point=waterDistance(new Float32Array([1,level(1)+.05,0, 10,level(10)+.05,2, 19,level(19)-.02,-3]),{line})
  near(point[0],.05,1e-5);near(point[1],.05,1e-5);near(point[2],-.02,1e-5)
  // A raised stage is one offset on the same buffer.
  const raised=waterDistance(stones[0],{line:line.map(([x,y,z])=>[x,y+.1,z])})
  for(let k=0;k<a.length;k++)near(raised[k],a[k]-.1,1e-5)
})

test('a rotated reach and its up vector give the same distances',()=>{
  const line=[[0,1,0],[8,.8,3],[14,.5,2]],points=new Float32Array([2,1.4,.3, 7,.7,3, 13,2,-1, -2,1,0])
  const s=Math.sin(.7),c=Math.cos(.7),turn=([x,y,z])=>[c*x-s*y,s*x+c*y,z]
  const moved=new Float32Array(points.length)
  for(let k=0;k<points.length;k+=3)moved.set(turn(points.subarray(k,k+3)),k)
  const a=waterDistance(points,{line}),b=waterDistance(moved,{line:line.map(turn),up:turn([0,3,0])})
  for(let k=0;k<a.length;k++)near(a[k],b[k],1e-5)
})

test('a flat pond equals height above the waterline and dry sites have no buffer',()=>{
  const p=new Float32Array([0,.3,0, 4,-.2,9])
  const d=waterDistance(p,{line:[[0,.1,0]]})
  near(d[0],.2);near(d[1],-.3)
  assert.equal(compile({pieces:[{id:'a'}]}).cells[0].waterDistance,undefined)
  for(const line of [[],[[0,1]],[[0,NaN,0]]])assert.throws(()=>waterDistance(p,{line}),RangeError)
  assert.throws(()=>waterDistance(p,{line:[[0,0,0]],up:[0,0,0]}),RangeError)
})

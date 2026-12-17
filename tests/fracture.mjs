import assert from 'node:assert/strict'
import {compile, outcrop, auditMesh} from '../src/index.js'
import {makePlan} from '../demo/world.js'
import {createNoise,createRockNoise} from '../src/landscaping-field.js'
import {mossCover} from '../demo/moss.js'
import {weatherTexture} from '../src/webgpu.js'

const options={rock:'sandstone',view:'outcrop',seed:42}
const v9=createNoise(42),noise=createRockNoise(42)
let mean=0
for(let k=0;k<1024;k++){
  const u=noise.hash3i(k,3,k*7)
  assert.ok(u>=0&&u<1)
  assert.equal(u-.5,v9.hash3i(k,3,k*7))
  mean+=noise.fbm3(k*.37,k*.91,k*.64,3)/1024
}
assert.ok(Math.abs(mean)<.035,'the octave sum must not bias all erosion toward one side')
const weather=weatherTexture(32)
function oriented(a,b,c) {
  return a<b&&a<c?[a,b,c].join(','):b<c?[b,c,a].join(','):[c,a,b].join(',')
}

for(const lod of ['near','mid','far']) {
  const plan=makePlan({...options,lod})
  const result=compile({...plan,pieces:[plan.pieces[0]],occlusion:{directions:4},joints:true})
  const cover=mossCover(plan,result,weather)
  assert.ok(cover&&cover.geometry.index.count>90)
  assert.ok(cover.geometry.attributes.position.array.every(Number.isFinite))
  assert.ok(cover.geometry.attributes.cover.array.every(w=>w>=0&&w<=1))
  cover.geometry.dispose()
  cover.material.dispose()
  assert.equal(result.metrics.drawCalls,1)
  const [stone,bridge,cliff]=result.objects
  assert.deepEqual(new Set(bridge.supports.map(p=>p.base)),new Set([stone.id,null]))
  assert.ok(stone.supports.some(p=>p.base===null))
  assert.ok(stone.audit.signedVolume>.6&&stone.audit.signedVolume<1)
  assert.ok(cliff.audit.signedVolume>0)
  const {positions:p,rockPositions:q,colors,indices:i,exposure,ranges,joints}=result.cells[0]
  const [slab,,wall]=ranges
  for(const range of [wall,slab]) {
    const audit=auditMesh(p,i.subarray(range.start,range.start+range.count))
    assert.equal(audit.boundaryEdges+audit.degenerateTriangles+audit.windingConflicts,0)
    assert.ok(audit.signedVolume>0)
  }
  const key=k=>q.subarray(3*k,3*k+3).join(',')
  const wallIds=new Map(),pairs=new Map()
  for(let k=wall.vertex;k<wall.vertex+wall.vertices;k++)if(!exposure[k])wallIds.set(key(k),k)
  for(let k=slab.vertex;k<slab.vertex+slab.vertices;k++)if(!exposure[k]) {
    const match=wallIds.get(key(k))
    assert.ok(match!==undefined,'each exposed slab vertex has an exact match on the cliff')
    assert.deepEqual(colors.subarray(k*3,k*3+3),colors.subarray(match*3,match*3+3))
    assert.deepEqual(joints.subarray(k*2,k*2+2),joints.subarray(match*2,match*2+2))
    pairs.set(k,match)
  }
  assert.equal(pairs.size,wallIds.size)
  assert.ok(pairs.size>300)
  // Refit in source space. Every internal triangle must have precisely
  // one mate with the same three vertices in the reverse winding.
  const mates=new Set()
  for(let k=wall.start;k<wall.start+wall.count;k+=3) {
    const a=i[k],b=i[k+1],c=i[k+2]
    if(!exposure[a]&&!exposure[b]&&!exposure[c])mates.add(oriented(a,c,b))
  }
  const count=mates.size
  for(let k=slab.start;k<slab.start+slab.count;k+=3) {
    const a=pairs.get(i[k]),b=pairs.get(i[k+1]),c=pairs.get(i[k+2])
    if(a!==undefined&&b!==undefined&&c!==undefined)assert.ok(mates.delete(oriented(a,b,c)))
  }
  assert.equal(mates.size,0)
  assert.ok(count>800)
  console.log('PASS '+lod+' fracture with '+pairs.size+' exact vertex pairs, '+count+' opposing faces and a supported second slab')
}

const {cliff}=makePlan({...options,lod:'far'})
weather.dispose()
const reduced=outcrop({...cliff,lod:'far',targetTriangles:27000})
assert.ok(reduced.reductionAccepted)
const {seam,wallSeam,positions}=reduced.detached
assert.equal(seam.length,wallSeam.length)
for(const [k,v] of seam.entries()) {
  const m=wallSeam[k]
  assert.deepEqual(positions.subarray(3*v,3*v+3),reduced.positions.subarray(3*m,3*m+3))
}
assert.throws(()=>outcrop({detach:{size:[1,0,1]}}),RangeError)
assert.throws(()=>outcrop({lod:'far',detach:{source:[90,1,1],size:[1,.5,1]}}),/misses/)
console.log('PASS reduction locks both halves of the joint')

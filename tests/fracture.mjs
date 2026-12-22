import assert from 'node:assert/strict'
import {compile, outcrop, auditMesh, laminaData, visibleIndices} from '../src/index.js'
import {makePlan} from '../demo/world.js'
import {createNoise,createRockNoise} from '../src/landscaping-field.js'
import {mossCover} from '../demo/moss.js'
import {weatherTexture,laminaTexture} from '../src/webgpu.js'

const ledger=laminaData(128)
assert.deepEqual(ledger,laminaData(128))
assert.notDeepEqual(ledger,laminaData(128,937))
assert.throws(()=>laminaData(63),RangeError)
const detail=laminaTexture(128)
assert.deepEqual(detail.image.data,ledger)
detail.dispose()
for(let q=0;q<ledger.length;q+=4){
  const top=(q+512)%ledger.length,bottom=(q+ledger.length-512)%ledger.length
  const slope=Math.round(255*Math.min(1,Math.max(0,.5+(ledger[bottom+2]-ledger[top+2])/1320)))
  assert.equal(ledger[q+3],slope)
}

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

let crown
for(const profile of ['full','game'])for(const [level,lod] of ['near','mid','far'].entries()) {
  const game=profile==='game'
  const plan=makePlan({...options,lod,profile})
  const result=compile({...plan,pieces:game?plan.pieces:[plan.pieces[0]],occlusion:{directions:4},joints:true})
  const cover=mossCover(plan,result,weather)
  assert.ok(cover&&cover.geometry.index.count>90)
  assert.ok(cover.geometry.attributes.position.array.every(Number.isFinite))
  assert.ok(cover.geometry.attributes.cover.array.every(w=>w>=0&&w<=1))
  cover.geometry.dispose()
  cover.material.dispose()
  assert.equal(result.metrics.drawCalls,1)
  const [stone,bridge]=result.objects,cliff=result.objects.at(-1)
  assert.deepEqual(new Set(bridge.supports.map(p=>p.base)),new Set([stone.id,null]))
  assert.ok(stone.supports.some(p=>p.base===null))
  assert.ok(stone.audit.signedVolume>.6&&stone.audit.signedVolume<1)
  assert.ok(cliff.audit.signedVolume>0)
  const {positions:p,rockPositions:q,colors,indices:i,exposure,ranges,joints}=result.cells[0]
  const slab=ranges[0],wall=ranges.at(-1)
  const draw=visibleIndices(result.cells[0],plan.terrain)
  assert.ok(draw.removedTriangles>0)
  assert.equal(draw.indices.length+draw.removedTriangles*3,i.length)
  assert.equal(draw.ranges.at(-1).start+draw.ranges.at(-1).count,draw.indices.length)
  assert.deepEqual(draw.ranges.map(r=>r.vertex),ranges.map(r=>r.vertex))
  if(lod==='near')assert.ok(wall.count/3<=76000)
  if(game) {
    crown??=cliff.peak
    assert.deepEqual(cliff.peak,crown)
    assert.equal(cliff.top,cliff.peak[1])
    assert.ok(wall.count/3<=[12288,4608,1536][level])
    assert.ok(draw.indices.length/3<=[30000,14000,5500][level])
    assert.ok(result.objects.every(o=>o.supports.length))
    console.log('PASS '+lod+' game rock triangles '+draw.indices.length/3+' drawn, '+i.length/3+' closed, '+wall.count/3+' wall')
  }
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
  assert.ok(pairs.size>(game?50:300))
  // Refit in source space. Every internal triangle must have precisely
  // one mate with the same three vertices in the reverse winding.
  const mates=new Set()
  for(let k=wall.start;k<wall.start+wall.count;k+=3) {
    const a=i[k],b=i[k+1],c=i[k+2]
    if(!exposure[a]&&!exposure[b]&&!exposure[c])mates.add(oriented(a,c,b))
  }
  const count=mates.size
  let ears=0
  for(let k=slab.start;k<slab.start+slab.count;k+=3) {
    const a=pairs.get(i[k]),b=pairs.get(i[k+1]),c=pairs.get(i[k+2])
    if(a===undefined||b===undefined||c===undefined||mates.delete(oriented(a,b,c)))continue
    // An outer face one triangle wide can have all its corners on the rim.
    // It belongs to the skin, so the cliff has no opposite face for it.
    const x=[a,b,c].map(v=>[0,1,2].map(d=>q[3*v+d]))
    const longest=Math.max(...x.map((v,j)=>Math.hypot(...v.map((n,d)=>n-x[(j+1)%3][d]))))
    assert.ok(longest<cliff.cellSize*1.75,'unmatched face is only a rim ear')
    ears++
  }
  assert.ok(ears<=2,'almost every internal face has its opposite')
  assert.equal(mates.size,0)
  assert.ok(count>(game?70:800))
  console.log('PASS '+profile+' '+lod+' fracture with '+pairs.size+' exact vertex pairs, '+count+' opposing faces and a supported second slab')
}

// A game section still has two closed shells. The saw can remove flat
// interior edges, but cannot move the plane or open the shared joint.
let sectionCrest,sectionArea,sectionVolume
for(const [level,lod] of ['near','mid','far'].entries()) {
  const {cliff}=makePlan({...options,view:'cut',lod,profile:'game'})
  const wall=outcrop({...cliff,lod}),slab=wall.detached
  assert.ok(wall.triangles<=[12288,4608,2304][level])
  sectionCrest??=wall.peak
  assert.deepEqual(wall.peak,sectionCrest)
  let area=0
  for(const {positions:p,indices:i,audit,bounds} of [wall,slab]) {
    assert.equal(audit.boundaryEdges+audit.windingConflicts+audit.degenerateTriangles,0)
    assert.ok(audit.signedVolume>0&&Math.abs(bounds.min[2])<1e-6)
    let cap=0
    for(let k=0;k<i.length;k+=3) {
      const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3
      if(Math.max(p[a+2],p[b+2],p[c+2])>1e-6)continue
      const twice=(p[b]-p[a])*(p[c+1]-p[a+1])-(p[c]-p[a])*(p[b+1]-p[a+1])
      assert.ok(twice<0,'cut face points toward negative Z')
      cap-=twice/2
    }
    assert.ok(cap>.1)
    area+=cap
  }
  assert.ok(area>25&&area<50)
  sectionArea??=area
  sectionVolume??=wall.audit.signedVolume
  assert.ok(Math.abs(area/sectionArea-1)<.06)
  assert.ok(Math.abs(wall.audit.signedVolume/sectionVolume-1)<.02)
  assert.ok(slab.seam.length>25)
  for(const [k,v] of slab.seam.entries()) {
    const m=slab.wallSeam[k]
    assert.deepEqual(slab.positions.subarray(3*v,3*v+3),wall.positions.subarray(3*m,3*m+3))
  }
  console.log('PASS '+lod+' game section, '+(wall.triangles+slab.indices.length/3)+' triangles, '+area.toFixed(2)+' m² cut')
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
assert.throws(()=>outcrop({profile:'unknown'}),RangeError)
console.log('PASS reduction locks both halves of the joint')

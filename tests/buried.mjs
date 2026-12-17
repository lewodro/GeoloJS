import assert from 'node:assert/strict'
import {makePlan} from '../demo/world.js'
import {compile} from '../src/index.js'
import {visibleIndices} from '../src/buried.js'

const flat={origin:[0,0],step:[1,1],rows:[[0,0,0],[0,0,0],[0,0,0]]}
const cellFrom=(groups,Index=Uint16Array)=>{
  const positions=[],indices=[],ranges=[]
  for(const group of groups) {
    const start=indices.length,vertex=positions.length/3
    for(const tri of group.triangles)for(const p of tri){positions.push(...p);indices.push(positions.length/3-1)}
    ranges.push({id:group.id,material:group.material,start,count:indices.length-start,vertex,vertices:positions.length/3-vertex})
  }
  return {positions:new Float32Array(positions),indices:new Index(indices),ranges}
}
const triangle=(x0,z0,x1,z1,x2,z2,y0,y1=y0,y2=y0)=>[[x0,y0,z0],[x1,y1,z1],[x2,y2,z2]]

// Two disjoint material ranges, each with a buried and a visible triangle.
const ranged=cellFrom([
  {id:'lower',material:'sandstone',triangles:[triangle(.1,.1,.9,.1,.1,.9,-.2),triangle(.1,.1,.9,.1,.1,.9,.1)]},
  {id:'upper',material:'limestone',triangles:[triangle(.2,.2,.8,.2,.2,.8,-.4),triangle(1.6,.2,2.2,.2,1.6,.8,-.4)]}
],Uint32Array)
const sourceIndices=ranged.indices.slice()
const sourceRanges=ranged.ranges.map(range=>({...range}))
const filtered=visibleIndices(ranged,flat)
assert.ok(filtered.indices instanceof Uint32Array)
assert.equal(filtered.removedTriangles,2)
assert.deepEqual([...filtered.indices],[3,4,5,9,10,11], 'retained triangles keep their source vertex IDs')
assert.deepEqual(filtered.ranges,[
  {...ranged.ranges[0],start:0,count:3},
  {...ranged.ranges[1],start:3,count:3}
])
assert.deepEqual(ranged.indices,sourceIndices,'source indices remain available for physics')
assert.deepEqual(ranged.ranges,sourceRanges,'source ranges remain available for physics')
const uniformRanges=cellFrom([
  {id:'deep-run',material:'sandstone',triangles:[triangle(.1,.1,.9,.1,.1,.9,-.3),triangle(.2,.2,.8,.2,.2,.8,-.25)]},
  {id:'high-run',material:'granite',triangles:[triangle(.1,.1,.9,.1,.1,.9,.2),triangle(.2,.2,.8,.2,.2,.8,.3)]}
])
const uniformResult=visibleIndices(uniformRanges,flat)
assert.equal(uniformResult.removedTriangles,2,'whole-range min/max bounds handle uniformly buried and elevated ranges')
assert.deepEqual(uniformResult.ranges.map(r=>[r.start,r.count]),[[0,0],[0,6]])

const clearanceCell=cellFrom([{id:'clearance',material:'granite',triangles:[
  triangle(.1,.1,.9,.1,.1,.9,-.01),
  triangle(.1,.1,.9,.1,.1,.9,-.02),
  triangle(.1,.1,.9,.1,.1,.9,-.3,-.3,.04)
]}])
const clearanceResult=visibleIndices(clearanceCell,flat)
assert.equal(clearanceResult.removedTriangles,1,'near-surface and crossing facets stay visible')
assert.equal(clearanceResult.indices.length,6)

const steep={origin:[0,0],step:[1,1],rows:[[0,1,2],[0,1,2],[0,1,2]]}
const gradeCell=cellFrom([{id:'grade',material:'sandstone',triangles:[
  triangle(.1,.1,.9,.1,.1,.9,.4),
  triangle(.1,.1,.9,.1,.1,.9,-.5)
]}])
const gradeResult=visibleIndices(gradeCell,steep)
assert.equal(gradeResult.removedTriangles,1,'steeply buried facets cull, facets crossing the grade remain')

const ridge={origin:[0,0],step:[1,1],rows:[[0,0,0],[0,1.5,0],[0,0,0]]}
const valley={origin:[0,0],step:[1,1],rows:[[0,0,0],[0,-1,0],[0,0,0]]}
const spanning=cellFrom([{id:'spanning',material:'granite',triangles:[triangle(0,0,2,0,0,2,-.05)]}])
assert.equal(visibleIndices(spanning,ridge).removedTriangles,1,'ridge-covered facets are buried')
assert.equal(visibleIndices(spanning,valley).removedTriangles,0,'a fold or valley within a multi-cell facet prevents culling')
const wideValley={origin:[0,0],step:[1,1],rows:[[0,0,0,0],[0,-1,-1,0],[0,-1,-1,0],[0,0,0,0]]}
const wide=cellFrom([{id:'wide',material:'granite',triangles:[triangle(0,0,3,0,0,3,-.05)]}])
assert.equal(visibleIndices(wide,wideValley).removedTriangles,0,'uncertain facets spanning many host cells remain available')

const outside=cellFrom([{id:'outside',material:'sandstone',triangles:[
  triangle(-.1,.1,.8,.1,.1,.8,-2),
  triangle(1.2,.1,2.1,.1,1.2,.8,-2)
]}])
assert.equal(visibleIndices(outside,flat).removedTriangles,0,'triangles partly outside the finite grid remain')
const vertical=cellFrom([{id:'vertical',material:'granite',triangles:[
  triangle(.5,.2,.5,.8,.5,.5,-2,-2,-2),
  triangle(.5,.2,.5,.8,.5,.5,-.2,.1,-.2)
]}])
assert.equal(visibleIndices(vertical,flat).removedTriangles,1,'projected-degenerate facets cull only when a node bound proves them buried')
const unchanged=visibleIndices(outside,null)
assert.equal(unchanged.indices,outside.indices)
assert.equal(unchanged.removedTriangles,0)
assert.throws(()=>visibleIndices(outside,flat,{clearance:-1}),RangeError)

// The measured production plan is opt-in so correctness checks stay quick.
if(process.argv.includes('--benchmark')) {
  const plan=makePlan({view:'outcrop',rock:'sandstone',lod:'near',seed:42})
  const compileStart=performance.now()
  const compiled=compile(plan)
  const compileMs=performance.now()-compileStart
  const before=compiled.cells.reduce((sum,c)=>sum+c.indices.length/3,0)
  const cullStart=performance.now()
  const results=compiled.cells.map(c=>visibleIndices(c,plan.terrain))
  const cullMs=performance.now()-cullStart
  const after=results.reduce((sum,r)=>sum+r.indices.length/3,0)
  const removed=results.reduce((sum,r)=>sum+r.removedTriangles,0)
  assert.ok(after<=before)
  assert.equal(removed,before-after)
  for(let c=0;c<compiled.cells.length;c++)assert.equal(results[c].ranges.length,compiled.cells[c].ranges.length)
  console.log(`PASS creek/near: ${before} -> ${after} triangles, removed ${removed}; compile ${compileMs.toFixed(1)} ms, cull ${cullMs.toFixed(1)} ms`)
}

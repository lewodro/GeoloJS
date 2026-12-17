import assert from 'node:assert/strict';
import { outcrop } from '../src/outcrop.js';
import { auditMesh } from '../src/landscaping-field.js';
import {sharpFeatures,thinPatches} from './helpers/weathering.mjs'

const peakCenters = [-4.35, -2.15, 0.25, 2.62, 4.72];

function peakHeights(mesh) {
  return peakCenters.map(center => {
    let height = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i];
      const y = mesh.positions[i + 1];
      if (Math.abs(x - center) < 0.46) height = Math.max(height, y);
    }
    assert.ok(Number.isFinite(height), `No crest vertices near x=${center}`);
    return height;
  });
}

function checkMesh(mesh, label) {
  assert.ok(mesh.positions instanceof Float32Array, `${label}: positions must be Float32Array`);
  assert.ok(mesh.indices instanceof Uint16Array || mesh.indices instanceof Uint32Array, `${label}: indices must be an integer typed array`);
  assert.equal(mesh.positions.length % 3, 0, `${label}: position triples`);
  assert.equal(mesh.indices.length % 3, 0, `${label}: index triples`);
  assert.ok(mesh.positions.length > 0 && mesh.indices.length > 0, `${label}: non-empty surface`);
  for (const value of mesh.positions) assert.ok(Number.isFinite(value), `${label}: finite vertex coordinate`);
  for (const index of mesh.indices) assert.ok(index < mesh.positions.length / 3, `${label}: index in range`);

  const audit = auditMesh(mesh.positions, mesh.indices);
  assert.equal(audit.boundaryEdges, 0, `${label}: closed surface`);
  assert.equal(audit.degenerateTriangles, 0, `${label}: no degenerate triangles`);
  assert.equal(audit.windingConflicts, 0, `${label}: consistent winding`);
  assert.ok(audit.signedVolume > 0, `${label}: positive enclosed volume`);
  assert.equal(mesh.triangles, audit.triangles, `${label}: triangle metric`);
  assert.equal(mesh.audit.boundaryEdges, 0, `${label}: exported audit`);
  const cutWidth = label.includes('/cut') ? 5.6 : 5.8;
  assert.ok(mesh.bounds.min[0] < -cutWidth && mesh.bounds.max[0] > cutWidth, `${label}: full cliff width`);
  assert.ok(mesh.bounds.min[1] < -0.48 && mesh.bounds.max[1] > 3.45, `${label}: full cliff height`);
  assert.ok(mesh.bounds.max[2] > 1.0, `${label}: front face reaches positive z`);
  return audit;
}

const sandstone = {};
for (const lod of ['near', 'mid', 'far']) {
  const mesh = outcrop({ rock: 'sandstone', seed: 42, lod });
  checkMesh(mesh, `sandstone/${lod}`);
  sandstone[lod] = mesh;
  assert.deepEqual(mesh.peak,sandstone.near.peak)
  assert.equal(mesh.peak[1],mesh.bounds.max[1])
  assert.ok(mesh.positions.some((x,i,p)=>i%3===0&&x===mesh.peak[0]&&p[i+1]===mesh.peak[1]&&p[i+2]===mesh.peak[2]))
  assert.equal(mesh.rock, 'sandstone');
  assert.equal(mesh.seed, 42);
  assert.equal(mesh.lod, lod);
  console.log(`PASS sandstone/${lod}: ${mesh.triangles} triangles, ${mesh.cellSize} m cells`);
}

for (const key of ['min', 'max']) {
  assert.ok(Math.abs(sandstone.near.bounds[key][0] - sandstone.far.bounds[key][0]) < 0.15, `shared ${key} x outline`);
  assert.ok(Math.abs(sandstone.near.bounds[key][2] - sandstone.far.bounds[key][2]) < 0.15, `shared ${key} z outline`);
}
const nearPeaks = peakHeights(sandstone.near);
const farPeaks = peakHeights(sandstone.far);
for (let i = 0; i < peakCenters.length; i += 1) {
  assert.ok(Math.abs(nearPeaks[i] - farPeaks[i]) < 0.34, `peak ${i} preserved across LOD`);
}
console.log('PASS common outline and five key peaks across LODs');

for (const rock of ['limestone', 'granite']) {
  const mesh = outcrop({ rock, seed: 42, lod: 'near' });
  checkMesh(mesh, `${rock}/near`);
  assert.equal(mesh.rock, rock);
  console.log(`PASS ${rock}/near: ${mesh.triangles} triangles`);
}

for (const lod of ['near', 'mid', 'far']) {
  const mesh = outcrop({ rock: 'sandstone', seed: 42, lod, cut: true });
  checkMesh(mesh, `sandstone/${lod}/cut`);
  assert.equal(mesh.cut, true);
  assert.ok(Math.abs(mesh.bounds.min[2]) < 1e-6, `${lod}: vertical section uses the shared z=0 plane`);
  let sectionVertices = 0;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    assert.ok(mesh.positions[i + 2] >= mesh.bounds.min[2] - 1e-5, `${lod}: discarded half-space`);
    if (Math.abs(mesh.positions[i + 2]) < 1e-6) sectionVertices += 1;
  }
  assert.ok(sectionVertices > 100, `${lod}: substantial planar cross-section`);
  console.log(`PASS sandstone/${lod}/cut: ${mesh.triangles} triangles, ${sectionVertices} section vertices`);
}

const repeat = outcrop({ rock: 'sandstone', seed: 42, lod: 'far' });
assert.deepEqual(repeat.positions, sandstone.far.positions, 'same inputs produce identical positions');
assert.deepEqual(repeat.indices, sandstone.far.indices, 'same inputs produce identical indices');
const otherSeed = outcrop({ rock: 'sandstone', seed: 43, lod: 'far' });
assert.notDeepEqual(otherSeed.positions, sandstone.far.positions, 'seed changes local geology');
assert.throws(() => outcrop({ rock: 'marble' }), RangeError, 'unsupported rocks fail clearly');
assert.throws(() => outcrop({ lod: 'ultra' }), RangeError, 'unsupported LODs fail clearly');
console.log('PASS deterministic seed behavior and input validation');
const stress=outcrop({seed:937,lod:'mid'})
assert.equal(stress.audit.boundaryEdges+stress.audit.degenerateTriangles+stress.audit.windingConflicts,0)

for(const form of ['shelf','pillar']) {
  const aspect=({bounds:{min,max}})=>(max[0]-min[0])/(max[1]-min[1])
  const samples=['near','mid','far'].map(lod=>outcrop({form,lod}))
  for(const [j,mesh] of samples.entries()){
    assert.equal(mesh.form,form)
    assert.ok(form==='shelf'?aspect(mesh)>2:aspect(mesh)<.9)
    assert.equal(mesh.audit.boundaryEdges+mesh.audit.degenerateTriangles+mesh.audit.windingConflicts,0)
    assert.ok(mesh.audit.signedVolume>0)
    assert.deepEqual(mesh.peak,samples[0].peak)
    assert.equal(mesh.peak[1],mesh.bounds.max[1])
    if(j)assert.ok(mesh.triangles<samples[j-1].triangles)
  }
  const section=outcrop({form,lod:'far',cut:true})
  assert.ok(Math.abs(section.bounds.min[2])<1e-6)
  assert.equal(section.audit.boundaryEdges+section.audit.windingConflicts+section.audit.degenerateTriangles,0)
  console.log('PASS '+form+' retains an exact crest and a closed section')
}
assert.throws(()=>outcrop({form:'missing'}),RangeError)
assert.throws(()=>outcrop({rock:'granite',form:'shelf'}),RangeError)
assert.throws(()=>outcrop({targetTriangles:-5}),RangeError)
const budget=outcrop({lod:'far',targetTriangles:Math.floor(sandstone.far.triangles*.7)})
assert.ok(budget.reductionAccepted&&budget.triangles<=sandstone.far.triangles*.71)
assert.deepEqual(budget.peak,sandstone.far.peak)
assert.equal(budget.bounds.max[1],budget.peak[1])
assert.ok(budget.positions.some((x,i,p)=>i%3===0&&x===budget.peak[0]&&p[i+1]===budget.peak[1]&&p[i+2]===budget.peak[2]))
assert.equal(budget.audit.boundaryEdges+budget.audit.degenerateTriangles+budget.audit.windingConflicts,0)
console.log('PASS explicit cliff budget preserves the highest point')

// Intersect a ray from the viewer along -Z. A dark patch cannot pass
// the alcove test unless there is also a substantial recess in the mesh.
function faceDepth({positions:p,indices:i},x,y) {
  let front=-Infinity
  for(let k=0;k<i.length;k+=3) {
    const a=3*i[k],b=3*i[k+1],c=3*i[k+2]
    const u=p[b]-p[a],v=p[b+1]-p[a+1],r=p[c]-p[a],s=p[c+1]-p[a+1]
    const det=u*s-v*r
    if(Math.abs(det)<1e-12)continue
    const dx=x-p[a],dy=y-p[a+1],B=(s*dx-r*dy)/det,C=(u*dy-v*dx)/det
    if(B>=0&&C>=0&&B+C<=1)front=Math.max(front,(1-B-C)*p[a+2]+B*p[b+2]+C*p[c+2])
  }
  assert.ok(Number.isFinite(front))
  return front
}
// A blunt but wafer-thin shelf and a tall point are different defects.
// Ensure each detector catches its own deliberately bad control.
const plate={
  positions:[0,.5,0,.3,.5,0,.3,.5,.3,0,.5,.3,0,.54,0,.3,.54,0,.3,.54,.3,0,.54,.3],
  indices:[0,1,2,0,2,3,4,6,5,4,7,6],bounds:{min:[0,.5,0],max:[.3,.54,.3]}
}
assert.ok(thinPatches(plate,1)>0)
const needle={
  positions:[0,.4,0,.04,0,0,0,0,.04,-.04,0,0,0,0,-.04,0,-.4,0],
  indices:[0,2,1,0,3,2,0,4,3,0,1,4,5,1,2,5,2,3,5,3,4,5,4,1],cellSize:.078
}
assert.equal(sharpFeatures(needle).tips,2)
for(const form of ['wall','alcove']) {
  const plan={rock:'gohrisch',seed:42,profile:'game',form}
  const target=form==='wall'?[7040,2816,960]:[8960,3584,1216]
  let near
  for(const [j,lod] of ['near','mid','far'].entries()) {
    const mesh=outcrop({...plan,lod})
    near??=mesh
    assert.ok(mesh.reductionAccepted&&mesh.triangles<=target[j])
    assert.deepEqual(mesh.peak,near.peak)
    assert.deepEqual(mesh.bounds,near.bounds)
    assert.ok(Math.abs(mesh.audit.signedVolume/near.audit.signedVolume-1)<.035)
    assert.equal(mesh.audit.boundaryEdges+mesh.audit.windingConflicts+mesh.audit.degenerateTriangles,0)
    assert.ok(mesh.audit.signedVolume>10)
    const shape=sharpFeatures(mesh)
    assert.equal(shape.tips,0,form+' '+lod+' has a prominent needle')
    assert.ok(shape.folds<12,form+' '+lod+' has too many folds above 135 degrees')
    for(const axis of [0,1,2])assert.equal(thinPatches(mesh,axis),0,form+' '+lod+' has an unsupported fin along '+'xyz'[axis])
    if(form==='alcove') {
      assert.ok(mesh.bounds.max[1]>3.6)
      assert.ok(faceDepth(mesh,.26,2.77)-faceDepth(mesh,.26,1.28)>.62)
    }else{
      assert.ok(mesh.bounds.max[0]-mesh.bounds.min[0]>6&&mesh.bounds.max[1]<2.7)
      assert.ok(faceDepth(mesh,-.28,1.62)-faceDepth(mesh,-.28,.84)>.48)
    }
  }
  const cut=outcrop({...plan,lod:'mid',cut:true})
  assert.ok(Math.abs(cut.bounds.min[2])<1e-6&&cut.audit.signedVolume>0)
  assert.equal(cut.audit.boundaryEdges+cut.audit.windingConflicts+cut.audit.degenerateTriangles,0)
  console.log('PASS Gohrisch '+form+' retains an undercut, bounds, summit and closed section')
}
assert.throws(()=>outcrop({rock:'sandstone',form:'alcove'}),RangeError)
assert.throws(()=>outcrop({rock:'gohrisch',form:'pillar'}),RangeError)

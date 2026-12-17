import assert from 'node:assert/strict';
import { outcrop } from '../src/outcrop.js';
import { auditMesh } from '../src/landscaping-field.js';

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

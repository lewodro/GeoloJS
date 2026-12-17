import assert from 'node:assert/strict';
import { outcrop } from '../src/outcrop.js';
import { auditMesh } from '../src/landscaping-field.js';
import { reduceWall } from '../src/reduction.js';

function auditClosed(mesh, label) {
  const audit = auditMesh(mesh.positions, mesh.indices);
  assert.equal(audit.boundaryEdges, 0, `${label}: boundary edges`);
  assert.equal(audit.degenerateTriangles, 0, `${label}: degenerate triangles`);
  assert.equal(audit.windingConflicts, 0, `${label}: winding conflicts`);
  assert.ok(audit.signedVolume > 0, `${label}: signed volume`);
  return audit;
}

function bounds(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let axis = 0; axis < 3; axis += 1) {
    min[axis] = Math.min(min[axis], positions[i + axis]);
    max[axis] = Math.max(max[axis], positions[i + axis]);
  }
  return { min, max };
}

function sampleSurfaceDeviation(sourcePositions, reducedPositions, count = 900) {
  const cell = 0.24;
  const bins = new Map();
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < reducedPositions.length; i += 3) {
    const bucket = key(reducedPositions[i], reducedPositions[i + 1], reducedPositions[i + 2]);
    let list = bins.get(bucket);
    if (!list) bins.set(bucket, list = []);
    list.push(i);
  }
  const distances = [];
  const stride = Math.max(1, Math.floor(sourcePositions.length / 3 / count));
  for (let vertex = 0; vertex < sourcePositions.length / 3; vertex += stride) {
    const o = vertex * 3;
    const x = sourcePositions[o], y = sourcePositions[o + 1], z = sourcePositions[o + 2];
    const ix = Math.floor(x / cell), iy = Math.floor(y / cell), iz = Math.floor(z / cell);
    let best = Infinity;
    for (let dz = -2; dz <= 2; dz += 1) for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const list = bins.get(`${ix + dx},${iy + dy},${iz + dz}`);
      if (!list) continue;
      for (const candidate of list) {
        const qx = reducedPositions[candidate] - x;
        const qy = reducedPositions[candidate + 1] - y;
        const qz = reducedPositions[candidate + 2] - z;
        best = Math.min(best, qx * qx + qy * qy + qz * qz);
      }
    }
    distances.push(Math.sqrt(best));
  }
  distances.sort((a, b) => a - b);
  return {
    p95: distances[Math.floor((distances.length - 1) * 0.95)],
    max: distances.at(-1)
  };
}

const source = outcrop({ rock: 'sandstone', seed: 42, lod: 'near' });
const sourceAudit = source.audit;
assert.equal(sourceAudit.boundaryEdges, 0, 'source is watertight');
assert.equal(sourceAudit.degenerateTriangles, 0, 'source has no degenerate triangles');
assert.equal(sourceAudit.windingConflicts, 0, 'source has consistent winding');
const sourcePositions = Float32Array.from(source.positions);
const sourceIndices = Uint32Array.from(source.indices);
const inputTriangleCount = sourceIndices.length / 3;
const target = Math.floor(inputTriangleCount * 0.40);
const started = performance.now();
const reduced = reduceWall(sourcePositions, sourceIndices, target);
const reductionMs = performance.now() - started;
const reducedAudit = auditClosed(reduced, 'reduced wall');
const reducedTriangleCount = reduced.indices.length / 3;
const reductionRatio = reducedTriangleCount / inputTriangleCount;
const volumeRatio = reducedAudit.signedVolume / sourceAudit.signedVolume;

assert.ok(reduced.positions instanceof Float32Array, 'positions are Float32Array');
assert.ok(reduced.indices instanceof Uint32Array, 'indices are Uint32Array');
assert.ok(reducedTriangleCount <= inputTriangleCount * 0.52, `substantial reduction: ${reducedTriangleCount}/${inputTriangleCount}`);
assert.ok(reducedTriangleCount >= target * 0.72, `conservative lower bound: ${reducedTriangleCount}/${target}`);
assert.ok(volumeRatio > 0.96 && volumeRatio < 1.04, `volume preservation: ${volumeRatio}`);
assert.deepEqual(sourcePositions, source.positions, 'source positions were not mutated');
assert.deepEqual(sourceIndices, source.indices, 'source indices were not mutated');

const beforeBounds = bounds(sourcePositions), afterBounds = bounds(reduced.positions);
for (let axis = 0; axis < 3; axis += 1) {
  assert.ok(Math.abs(beforeBounds.min[axis] - afterBounds.min[axis]) < 0.14, `min bound axis ${axis}`);
  assert.ok(Math.abs(beforeBounds.max[axis] - afterBounds.max[axis]) < 0.14, `max bound axis ${axis}`);
}
const deviation = sampleSurfaceDeviation(sourcePositions, reduced.positions);
assert.ok(deviation.p95 < 0.18, `sampled 95th-percentile vertex deviation ${deviation.p95}`);
assert.ok(deviation.max < 0.42, `sampled maximum vertex deviation ${deviation.max}`);

const noOp = reduceWall(sourcePositions, sourceIndices, inputTriangleCount);
assert.ok(noOp.positions !== sourcePositions && noOp.indices !== sourceIndices, 'no-op result owns independent buffers');
assert.deepEqual(noOp.positions, sourcePositions, 'no-op result preserves positions');
assert.deepEqual(noOp.indices, sourceIndices, 'no-op result preserves topology');

const cutSource = outcrop({ rock: 'sandstone', seed: 42, lod: 'mid', cut: true });
auditClosed(cutSource, 'cut source');
const cutTarget = Math.floor(cutSource.indices.length / 3 * 0.62);
const reducedCut = reduceWall(cutSource.positions, cutSource.indices, cutTarget, { cut: true });
auditClosed(reducedCut, 'cut reduced');
const sourceCutPlane = new Set();
for (let i = 0; i < cutSource.positions.length; i += 3) {
  if (Math.abs(cutSource.positions[i + 2]) < 1e-6) sourceCutPlane.add(`${cutSource.positions[i].toFixed(6)},${cutSource.positions[i + 1].toFixed(6)}`);
}
let preservedCutPlaneVertices = 0;
for (let i = 0; i < reducedCut.positions.length; i += 3) {
  if (Math.abs(reducedCut.positions[i + 2]) < 1e-6) {
    const id = `${reducedCut.positions[i].toFixed(6)},${reducedCut.positions[i + 1].toFixed(6)}`;
    if (sourceCutPlane.has(id)) preservedCutPlaneVertices += 1;
  }
}
assert.ok(sourceCutPlane.size > 100, 'cut fixture has a substantial z=0 section');
assert.equal(preservedCutPlaneVertices, sourceCutPlane.size, 'all cut plane vertices remain in place');

console.log(`PASS dense wall: ${inputTriangleCount} -> ${reducedTriangleCount} triangles (${(100 * (1 - reductionRatio)).toFixed(1)}% removed)`);
console.log(`PASS timing: ${(reductionMs / 1000).toFixed(3)} s; volume ${(100 * volumeRatio).toFixed(2)}%; sampled vertex deviation p95=${deviation.p95.toFixed(3)} m max=${deviation.max.toFixed(3)} m`);
console.log(`PASS cut plane: preserved ${preservedCutPlaneVertices}/${sourceCutPlane.size} z=0 vertices; topology closed`);

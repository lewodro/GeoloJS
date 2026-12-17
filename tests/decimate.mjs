import assert from 'node:assert/strict';
import { outcrop } from '../src/outcrop.js';
import { decimate } from '../src/decimate.js';
import { auditMesh } from '../src/landscaping-field.js';

const ms = () => performance.now();

function auditClosed(mesh, label) {
  const audit = auditMesh(mesh.positions, mesh.indices);
  assert.equal(audit.boundaryEdges, 0, `${label}: boundary edges`);
  assert.equal(audit.degenerateTriangles, 0, `${label}: degenerate triangles`);
  assert.equal(audit.windingConflicts, 0, `${label}: winding conflicts`);
  assert.ok(audit.signedVolume > 0, `${label}: positive volume`);
  return audit;
}

function extrema(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let axis = 0; axis < 3; axis += 1) {
    min[axis] = Math.min(min[axis], positions[i + axis]);
    max[axis] = Math.max(max[axis], positions[i + axis]);
  }
  return { min, max };
}

const pointTriangleDistanceSquared = (p, a, b, c) => {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  let q;
  if (d1 <= 0 && d2 <= 0) q = a;
  else {
    const bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]];
    const d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) q = b;
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        q = [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
      } else {
        const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
        const d5 = dot(ab, cp), d6 = dot(ac, cp);
        if (d6 >= 0 && d5 <= d6) q = c;
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            q = [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
              q = [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w];
            } else {
              const denominator = 1 / (va + vb + vc);
              const v = vb * denominator, w = vc * denominator;
              q = [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
            }
          }
        }
      }
    }
  }
  return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
};

function sampledSurfaceError(sourcePositions, outputPositions, outputIndices, sampleCount = 720) {
  const cell = 0.24;
  const bins = new Map();
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let face = 0; face < outputIndices.length / 3; face += 1) {
    const a = outputIndices[face * 3] * 3, b = outputIndices[face * 3 + 1] * 3, c = outputIndices[face * 3 + 2] * 3;
    const k = key(
      (outputPositions[a] + outputPositions[b] + outputPositions[c]) / 3,
      (outputPositions[a + 1] + outputPositions[b + 1] + outputPositions[c + 1]) / 3,
      (outputPositions[a + 2] + outputPositions[b + 2] + outputPositions[c + 2]) / 3
    );
    let list = bins.get(k);
    if (!list) bins.set(k, list = []);
    list.push(face);
  }
  const sourceCount = sourcePositions.length / 3;
  const stride = Math.max(1, Math.floor(sourceCount / sampleCount));
  const errors = [];
  for (let vertex = 0; vertex < sourceCount; vertex += stride) {
    const o = vertex * 3;
    const p = [sourcePositions[o], sourcePositions[o + 1], sourcePositions[o + 2]];
    const ix = Math.floor(p[0] / cell), iy = Math.floor(p[1] / cell), iz = Math.floor(p[2] / cell);
    let best = Infinity;
    for (let dz = -4; dz <= 4; dz += 1) for (let dy = -4; dy <= 4; dy += 1) for (let dx = -4; dx <= 4; dx += 1) {
      const list = bins.get(`${ix + dx},${iy + dy},${iz + dz}`);
      if (!list) continue;
      for (const face of list) {
        const ia = outputIndices[face * 3] * 3, ib = outputIndices[face * 3 + 1] * 3, ic = outputIndices[face * 3 + 2] * 3;
        best = Math.min(best, pointTriangleDistanceSquared(p,
          [outputPositions[ia], outputPositions[ia + 1], outputPositions[ia + 2]],
          [outputPositions[ib], outputPositions[ib + 1], outputPositions[ib + 2]],
          [outputPositions[ic], outputPositions[ic + 1], outputPositions[ic + 2]]));
      }
    }
    assert.ok(Number.isFinite(best), 'surface search found nearby output faces');
    errors.push(Math.sqrt(best));
  }
  errors.sort((a, b) => a - b);
  return { p95: errors[Math.floor((errors.length - 1) * 0.95)], max: errors.at(-1) };
}

function lockedExtrema(positions) {
  const { min, max } = extrema(positions);
  const ids = [];
  for (let i = 0; i < positions.length / 3; i += 1) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    if (x === min[0] || x === max[0] || y === min[1] || y === max[1] || z === min[2] || z === max[2]) ids.push(i);
  }
  return Uint32Array.from(ids);
}

function runCase({ rock, seed }) {
  const source = outcrop({ rock, seed, lod: 'near', targetTriangles: 0 });
  const inputAudit = source.audit;
  assert.equal(inputAudit.boundaryEdges + inputAudit.degenerateTriangles + inputAudit.windingConflicts, 0, `${rock}/${seed} source topology`);
  const inputTriangles = source.indices.length / 3;
  const target = Math.min(90000, Math.floor(inputTriangles * 0.35));
  const extremeIds = lockedExtrema(source.positions);

  const warmMesh = decimate(source.positions, source.indices, target, { locked: extremeIds });
  const started = ms();
  const output = decimate(source.positions, source.indices, target, { locked: extremeIds });
  const elapsedMs = ms() - started;
  assert.deepEqual(output.positions, warmMesh.positions, `${rock}/${seed} deterministic positions`);
  assert.deepEqual(output.indices, warmMesh.indices, `${rock}/${seed} deterministic indices`);
  assert.deepEqual(output.remap, warmMesh.remap, `${rock}/${seed} deterministic remap`);
  const outputAudit = auditClosed(output, `${rock}/${seed} output`);
  const triangles = output.indices.length / 3;
  assert.ok(triangles <= target * 1.08, `${rock}/${seed} reaches budget: ${triangles}/${target}`);
  assert.ok(triangles >= target * 0.78, `${rock}/${seed} does not overshoot budget: ${triangles}/${target}`);
  assert.ok(output.remap instanceof Int32Array && output.remap.length === source.positions.length / 3, 'original-to-compact remap');
  assert.ok(output.positions instanceof Float32Array && output.indices instanceof Uint32Array, 'typed output buffers');
  const inBounds = extrema(source.positions), outBounds = extrema(output.positions);
  assert.deepEqual(outBounds, inBounds, `${rock}/${seed} preserves all extrema`);
  for (const vertex of extremeIds) {
    const mapped = output.remap[vertex];
    assert.ok(mapped >= 0, `extreme ${vertex} has a remap`);
    assert.deepEqual(output.positions.subarray(mapped * 3, mapped * 3 + 3), source.positions.subarray(vertex * 3, vertex * 3 + 3));
  }
  const volumeRatio = outputAudit.signedVolume / inputAudit.signedVolume;
  const error = sampledSurfaceError(source.positions, output.positions, output.indices);
  assert.ok(volumeRatio > 0.985 && volumeRatio < 1.015, `${rock}/${seed} volume ${volumeRatio}`);
  assert.ok(error.p95 <= 0.01, `${rock}/${seed} sampled p95 surface deviation ${error.p95} m`);
  assert.ok(error.max < 0.06, `${rock}/${seed} sampled max surface deviation ${error.max} m`);
  console.log(`PASS ${rock}/${seed}: ${inputTriangles} -> ${triangles} tris, ${elapsedMs.toFixed(1)} ms, vol ${(100 * volumeRatio).toFixed(3)}%, surface p95 ${error.p95.toFixed(4)} m / max ${error.max.toFixed(4)} m`);
  return { source, output };
}

const cases = [
  runCase({ rock: 'sandstone', seed: 42 }),
  runCase({ rock: 'limestone', seed: 19 }),
  runCase({ rock: 'granite', seed: 73 })
];

const cutSource = outcrop({ rock: 'sandstone', seed: 9, lod: 'far', cut: true, targetTriangles: 0 });
const cutSection = [];
for (let i = 0; i < cutSource.positions.length / 3; i += 1) if (Math.abs(cutSource.positions[i * 3 + 2]) < 1e-6) cutSection.push(i);
const cutResult = decimate(cutSource.positions, cutSource.indices, Math.floor(cutSource.indices.length / 3 * 0.72), { cut: true });
auditClosed(cutResult, 'cut section');
for (const vertex of cutSection) {
  const mapped = cutResult.remap[vertex];
  assert.ok(mapped >= 0, `cut vertex ${vertex} survives`);
  assert.deepEqual(cutResult.positions.subarray(mapped * 3, mapped * 3 + 3), cutSource.positions.subarray(vertex * 3, vertex * 3 + 3));
}

const fractureSource = outcrop({
  rock: 'sandstone', seed: 42, lod: 'far', targetTriangles: 0,
  detach: { id: 'plate', source: [-1.72, 1.48, 0.61], size: [1.67, 0.33, 3.18] }
});
assert.ok(fractureSource.detached, 'fracture fixture contains a released slab');
const fractureIds = fractureSource.detached.wallSeam;
const fractureResult = decimate(fractureSource.positions, fractureSource.indices,
  Math.floor(fractureSource.indices.length / 3 * 0.75), { locked: fractureIds });
auditClosed(fractureResult, 'fracture-preserving wall');
for (const vertex of fractureIds) {
  const mapped = fractureResult.remap[vertex];
  assert.ok(mapped >= 0, `fracture vertex ${vertex} survives`);
  assert.deepEqual(fractureResult.positions.subarray(mapped * 3, mapped * 3 + 3), fractureSource.positions.subarray(vertex * 3, vertex * 3 + 3));
}
console.log(`PASS cut section: ${cutSection.length} plane vertices preserved; fracture seam: ${fractureIds.length} vertices preserved`);

const tiny = {
  positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
  indices: Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3])
};
const untouched = decimate(tiny.positions, tiny.indices, 4);
for (let vertex = 0; vertex < tiny.positions.length / 3; vertex += 1) {
  const mapped = untouched.remap[vertex];
  assert.deepEqual(untouched.positions.subarray(mapped * 3, mapped * 3 + 3), tiny.positions.subarray(vertex * 3, vertex * 3 + 3));
}
for (let i = 0; i < tiny.indices.length; i += 1) assert.equal(untouched.indices[i], untouched.remap[tiny.indices[i]]);
assert.deepEqual(tiny.positions, Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), 'input buffers remain unchanged');
assert.throws(() => decimate(tiny.positions, tiny.indices, 2, { locked: Uint32Array.of(9) }), RangeError);

import assert from 'node:assert/strict';
import { bakeOcclusion } from '../src/occlusion.js';

function quad(y, normalY = 1, halfSize = 2) {
  return {
    positions: new Float32Array([
      -halfSize, y, -halfSize,
      halfSize, y, -halfSize,
      halfSize, y, halfSize,
      -halfSize, y, halfSize,
      0, y, 0
    ]),
    indices: new Uint32Array([0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0]),
    normals: new Float32Array(Array.from({ length: 5 }, () => [0, normalY, 0]).flat())
  };
}

const openUp = quad(2);
const openAccess = bakeOcclusion(openUp);
assert.equal(openAccess.length, 5);
for (const value of openAccess) assert.ok(value > 0.98 && value <= 1, `open upward surface stays bright: ${value}`);

const openDown = quad(2, -1);
const downAccess = bakeOcclusion(openDown);
for (const value of downAccess) assert.ok(value < 0.02, `downward surface receives little sky: ${value}`);

const floorSide = {
  positions: new Float32Array([
    0, 0.05, 0,
    0, 0.05, 0.4,
    0, 0.4, 0
  ]),
  indices: new Uint16Array([0, 1, 2]),
  normals: new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0])
};
const withoutFloor = bakeOcclusion(floorSide, { radius: 1.5 });
const withFloor = bakeOcclusion(floorSide, { radius: 1.5, groundY: 0 });
assert.ok(withFloor[0] < withoutFloor[0] - 0.1, 'ground plane darkens a nearby low vertex');
assert.ok(withFloor[1] < withoutFloor[1] - 0.1, 'ground plane darkens a second nearby low vertex');

const upper = quad(0.45);
const lower = quad(0);
const stacked = {
  positions: new Float32Array([...lower.positions, ...upper.positions]),
  indices: new Uint32Array([
    ...lower.indices,
    ...Array.from(upper.indices, index => index + 5)
  ]),
  normals: new Float32Array([...lower.normals, ...upper.normals])
};
const stackedAccess = bakeOcclusion(stacked, { radius: 1.5, directions: 24 });
const lowerMean = stackedAccess.slice(0, 4).reduce((sum, value) => sum + value, 0) / 4;
const upperMean = stackedAccess.slice(5).reduce((sum, value) => sum + value, 0) / 5;
assert.ok(stackedAccess[4] < 0.55, `upper slab occludes the lower center (${stackedAccess[4]})`);
assert.ok(lowerMean < upperMean - 0.05, `upper slab occludes lower vertices (${lowerMean} < ${upperMean})`);

const repeated = bakeOcclusion(stacked, { radius: 1.5, directions: 24 });
assert.deepEqual(repeated, stackedAccess, 'identical input produces identical accessibility');
for (const value of stackedAccess) assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);

assert.deepEqual(bakeOcclusion({ positions: [], indices: [], normals: [] }), new Float32Array());
assert.throws(() => bakeOcclusion({ positions: [0, 0, 0], indices: [0, 1, 2], normals: [0, 1, 0] }), RangeError);

console.log(`PASS ambient accessibility: open=${openAccess[0]}, downward=${downAccess[0]}, floor=${withoutFloor[0]}->${withFloor[0]}, stacked=${lowerMean}->${upperMean}`);

import assert from 'node:assert/strict'
import {compile} from '../src/index.js'
import {sharpFeatures,thinPatches} from '../tests/helpers/weathering.mjs'

// Closed wall only. Exclude terrain, culling, scatter and optional channels
// so the comparison also works in a process without Three.js installed.
const rows=[]
for(const form of ['wall','alcove'])for(const seed of [42,73,937]) {
  let peak
  for(const lod of ['near','mid','far']) {
    const start=performance.now()
    const {cells:[cell],objects:[rock],metrics}=compile({rock:'gohrisch',seed,lod,cliff:{form,profile:'game'}})
    const ms=+(performance.now()-start).toFixed(1)
    peak??=rock.peak
    assert.deepEqual(rock.peak,peak)
    const audit=rock.audit
    assert.equal(audit.boundaryEdges+audit.degenerateTriangles+audit.windingConflicts,0)
    assert.ok(audit.signedVolume>0)
    const mesh={...cell,cellSize:rock.cellSize,bounds:rock.collision}
    const {tips,folds}=sharpFeatures(mesh)
    const fins=[0,1,2].reduce((n,axis)=>n+thinPatches(mesh,axis),0)
    rows.push({form,seed,lod,ms,...metrics,tips,folds,fins})
  }
}
console.table(rows)
assert.ok(rows.every(row=>!row.tips&&!row.fins&&row.drawCalls===1))

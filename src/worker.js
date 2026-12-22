import {compile} from './index.js'
self.onmessage=({data})=>{
  try {
    const result=compile(data)
    self.postMessage({result},result.cells.flatMap(c=>[c.positions,c.indices,c.colors,c.normals,c.visibility,c.exposure,c.rockPositions,c.joints,c.waterDistance].filter(Boolean).map(a=>a.buffer)))
  } catch(error) {
    self.postMessage({error:error.message})
  }
}

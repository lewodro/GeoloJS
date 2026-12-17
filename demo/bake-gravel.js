import {gravelData} from '../src/gravel.js'

self.onmessage=({data:{rock,grading:[lo,hi]}})=>{
  try {
    const grains=Array.from({length:48},(_,k)=>({material:rock,diameter:lo+(hi-lo)*(k+.5)/48}))
    const result=gravelData(grains,{rock,seed:42,resolution:1024,tile:1.55})
    self.postMessage({result},[result.albedo.buffer,result.normals.buffer])
  }catch(error){self.postMessage({error:error.message})}
}

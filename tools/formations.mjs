import {formation,formations,processOf} from '../src/formations/index.js'

// Closed meshes and triangle budgets over several seeds and process values.
// Name one or more kinds to run them separately.
const kinds=process.argv.slice(2),rows=[]
let failed=0
for(const [kind,type] of Object.entries(formations))for(const form of Object.keys(type.forms)) {
  if(kinds.length&&!kinds.includes(kind))continue
  for(const lod of ['near','mid','far']) {
    let ms=0,degenerate=0,most=0,example=0,error=''
    for(const seed of [42,7,73,937,5])for(const value of [0,.5,1]) {
      const start=performance.now()
      try {
        const f=formation({kind,form,lod,seed,[processOf(kind,form)]:value})
        degenerate+=f.audit.degenerateTriangles
        most=Math.max(most,f.triangles)
        if(seed===42&&value===.5)example=f.triangles
      }catch(e){failed++;error||=seed+'/'+value+' '+e.message.slice(0,70)}
      ms=Math.max(ms,performance.now()-start)
    }
    rows.push({kind,form,lod,triangles:example,most,ms:+ms.toFixed(),degenerate,error})
  }
}
console.table(rows)
if(failed||rows.some(r=>r.degenerate))process.exitCode=1

import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {compile,auditMesh,heightAt} from '../src/index.js'
import {fieldPlan} from '../demo/field.js'

const data=JSON.parse(readFileSync(new URL('../demo/feldrain.json',import.meta.url)))
const directions=Array.from({length:120},(_,i)=>{
  const y=1-2*(i+.5)/120,r=Math.sqrt(1-y*y),a=i*2.399963229728653
  return [r*Math.cos(a),y,r*Math.sin(a)]
})
function support(cell,range,[x,y,z]) {
  let best=-Infinity
  for(let j=range.vertex*3;j<(range.vertex+range.vertices)*3;j+=3)
    best=Math.max(best,cell.positions[j]*x+cell.positions[j+1]*y+cell.positions[j+2]*z)
  return best
}
function quantile(a,p){return a.sort((x,y)=>x-y)[Math.ceil(a.length*p)-1]}

// Intersect a radial ray from the common bounding-box centre with each
// triangle. Unlike a support distance this also sees recessed facets.
function ray(cell,{start,count},[ox,oy,oz],[dx,dy,dz]){
  let best=Infinity
  const {indices:i,positions:p}=cell
  for(let f=start;f<start+count;f+=3) {
    const a=3*i[f],b=3*i[f+1],c=3*i[f+2]
    const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2]
    const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2]
    const X=dy*vz-dz*vy,Y=dz*vx-dx*vz,Z=dx*vy-dy*vx
    const det=ux*X+uy*Y+uz*Z
    if(Math.abs(det)<1e-12) continue
    const x=ox-p[a],y=oy-p[a+1],z=oz-p[a+2]
    const u=(x*X+y*Y+z*Z)/det
    if(u<0||u>1)continue
    const A=y*uz-z*uy,B=z*ux-x*uz,C=x*uy-y*ux
    const v=(dx*A+dy*B+dz*C)/det
    if(v<0||u+v>1)continue
    const t=(vx*A+vy*B+vz*C)/det
    if(t>0&&t<best)best=t
  }
  assert.ok(Number.isFinite(best),'Missing surface crossing')
  return best
}
const table=[]
for(const variant of ['real','level','steep','reverse']) {
  const plan=fieldPlan(data,variant)
  // Both signs preserve the supplied samples on the run axis at z = -6.
  if(variant==='steep'||variant==='reverse'){
    const g=data.heightGrid
    for(const j of [0,g.rows.length-1]){
      const z=g.origin[1]+g.spacing[1]*j
      for(const [k,h] of g.rows[j].entries())
        assert.ok(Math.abs(plan.terrain.rows[j][k]-h-(variant==='steep'?.32:-.32)*(z+6))<1e-10)
    }
  }
  let near,centres,nearRays
  for(const lod of ['near','mid','far']) {
    const input={...plan,lod}
    let result=compile(input)
    const times=[]
    for(let run=0;run<7;run++) {
      const start=performance.now()
      result=compile(input)
      times.push(performance.now()-start)
    }
    const {objects,cells:[cell],metrics}=result
    const errors=[],tops=[],radial=[]
    near??=cell
    centres??=objects.map(o=>o.collision.min.map((v,k)=>(v+o.collision.max[k])/2))
    nearRays??=near.ranges.map((range,j)=>directions.map(dir=>ray(near,range,centres[j],dir)))
    assert.equal(metrics.drawCalls,1)
    assert.equal(objects.length,plan.pieces.length)
    for(const [j,range] of cell.ranges.entries()) {
      const {start,count}=range
      const audit=auditMesh(cell.positions,cell.indices.subarray(start,start+count))
      assert.ok(!audit.boundaryEdges&&!audit.degenerateTriangles&&!audit.windingConflicts&&audit.signedVolume>0,range.id+' '+JSON.stringify(audit))
      assert.equal(range.id,near.ranges[j].id)
      const obj=objects[j]
      assert.ok(obj.supports.length)
      for(const q of obj.supports) assert.ok(Math.abs(q.y+plan.pieces[j].embed-heightAt(plan.terrain,q.x,q.z))<.00001)
      assert.ok(obj.footprint.every(([x])=>x<data.keepClear.x[0])||obj.footprint.every(([x])=>x>data.keepClear.x[1]))
      for(const dir of directions) errors.push(Math.abs(support(near,near.ranges[j],dir)-support(cell,range,dir)))
      directions.forEach((dir,k)=>radial.push(Math.abs(nearRays[j][k]-ray(cell,range,centres[j],dir))))
      tops.push(Math.abs(support(near,near.ranges[j],[0,1,0])-support(cell,range,[0,1,0])))
    }
    table.push({variant,lod,stones:objects.length,ms:+quantile(times,.5).toFixed(2),...metrics,
      directions:errors.length,p95cm:+(100*quantile(errors,.95)).toFixed(3),ray95cm:+(100*quantile(radial,.95)).toFixed(3),maxTopCm:+(100*Math.max(...tops)).toFixed(3)})
  }
}
console.table(table)
mkdirSync('output',{recursive:true})
writeFileSync('output/feldrain.json',JSON.stringify({units:'metres',node:process.version,measuredRuns:7,table},null,2)+'\n')
if(process.argv.includes('--check')) for(const row of table) {
  assert.ok(row.p95cm<=2.14)
  assert.ok(row.ray95cm<=2.14)
  assert.ok(row.maxTopCm<=.1)
  assert.equal(row.directions,8760)
  assert.ok(row.triangles<=(row.lod==='far'?3080:23360))
}

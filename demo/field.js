import {stream} from '../src/geology.js'

export function fieldPlan(data,variant='real',offset=0) {
  const {heightGrid:g,keepClear:{x:[x0,x1],z:[z0,z1]}}=data
  const grade=variant==='steep'?.32:variant==='reverse'?-.32:0
  const terrain={origin:g.origin,step:g.spacing,rows:g.rows.map((row,j)=>row.map(h=>
    variant==='level'?0:h+grade*(g.origin[1]+j*g.spacing[1]+6)))}
  const exclude=[[[x0,z0],[x1,z0],[x1,z1],[x0,z1]]]
  const pieces=[]
  for(const run of data.runs) {
    const {points,width,height,sizeVariation,spacing}=run
    const arc=[0]
    for(let i=1;i<points.length;i++) arc.push(arc.at(-1)+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]))
    const length=arc.at(-1),n=Math.round(length/spacing)
    for(let i=0;i<n;i++) {
      const id=run.id+'/'+i,seed=run.seed+offset,r=stream(seed,id,'scatter')
      const d=(i+.5+(r()-.5)*.38+.112*Math.sin(1.63*i+run.seed))*length/n
      const k=arc.findIndex(s=>s>d),a=points[k-1],b=points[k],t=(d-arc[k-1])/(arc[k]-arc[k-1])
      const scale=1+(r()-.5)*sizeVariation*.85
      const size=[spacing*(.66+r()*.22)*scale,height*(.48+r()*.55)*scale,width*(.37+r()*.3)*scale]
      const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t+(r()-.5)*width*.68
      const clearance=Math.max(x0-x,x-x1)
      const fit=Math.min(1,clearance/(.52*Math.hypot(...size)))
      for(let axis=0;axis<3;axis++) size[axis]*=fit
      pieces.push({id,seed,x,z,size,kind:'field',yaw:Math.atan2(b[1]-a[1],b[0]-a[0])+(r()-.5)*1.1,
        tilt:(r()-.5)*.55,weathering:.13+r()*.5,age:r(),embed:size[1]*(.15+.19*r()),mask:true})
    }
  }
  return {terrain,pieces,exclude}
}

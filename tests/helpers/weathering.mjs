// Orthographic rays through the final triangle soup. Sort every hit,
// including the far side of the arch, to recover *solid* intervals.
// A round nose is always thin at its tangent. Flag a blade only if the
// same thin layer persists across a square, including all 4 corners.
export function thinPatches({positions:p,indices:i,bounds:{min,max}},axis) {
  const pitch=.018,u=axis===0?1:0,v=axis===2?1:2
  const x0=min[u]+.431*pitch,y0=min[v]+.733*pitch
  const width=Math.ceil((max[u]-min[u])/pitch),height=Math.ceil((max[v]-min[v])/pitch)
  const hits=new Array(width*height)
  for(let f=0;f<i.length;f+=3) {
    const a=3*i[f],b=3*i[f+1],c=3*i[f+2]
    const x=p[a+u],y=p[a+v],B=p[b+u]-x,D=p[b+v]-y,C=p[c+u]-x,E=p[c+v]-y
    const det=B*E-C*D
    if(Math.abs(det)<1e-12)continue
    const left=Math.ceil((x+Math.min(0,B,C)-x0)/pitch),right=Math.floor((x+Math.max(0,B,C)-x0)/pitch)
    const bottom=Math.ceil((y+Math.min(0,D,E)-y0)/pitch),top=Math.floor((y+Math.max(0,D,E)-y0)/pitch)
    for(let j=bottom;j<=top;j++)for(let k=left;k<=right;k++) {
      const X=x0+pitch*k-x,Y=y0+pitch*j-y
      const beta=(X*E-Y*C)/det,gamma=(Y*B-X*D)/det
      if(beta>=0&&gamma>=0&&beta+gamma<=1)
        (hits[k+j*width]??=[]).push((1-beta-gamma)*p[a+axis]+beta*p[b+axis]+gamma*p[c+axis])
    }
  }
  const thin=new Array(hits.length)
  for(let k=0;k<hits.length;k++){
    const r=hits[k]
    if(!r||r.length%2)continue
    r.sort((a,b)=>a-b)
    for(let s=0;s<r.length;s+=2) {
      const thickness=r[s+1]-r[s],mid=(r[s]+r[s+1])*.5
      const y=axis===1?mid:axis===0?x0+(k%width)*pitch:y0+Math.floor(k/width)*pitch
      if(y>.03&&thickness>.0005&&thickness<.1)(thin[k]??=[]).push(mid)
    }
  }
  let patches=0
  for(let j=2;j<height-2;j++)for(let k=2;k<width-2;k++) {
    const a=k+j*width
    if(!thin[a])continue
    check:for(const mid of thin[a]){
      for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++) {
        const tolerance=.016+Math.max(Math.abs(x),Math.abs(y))*pitch*.84
        if(!thin[a+x+y*width]?.some(h=>Math.abs(h-mid)<tolerance))continue check
      }
      patches++
    }
  }
  return patches
}

// Independent metric for a point and a fold. The normal of a vertex is
// the sum of its unnormalised face normals. The angle deficit alone would
// also flag a small convex corner at an otherwise sound broken edge.
export function sharpFeatures({positions:p,indices:i,cellSize:cell}) {
  const n=p.length/3,angles=new Float64Array(n),sums=new Float64Array(p.length)
  const edges=new Map(),rings=Array.from({length:n},()=>[]),sliver=new Uint8Array(n)
  let folds=0,tips=0
  for(let f=0;f<i.length;f+=3) {
    const a=i[f]*3,b=i[f+1]*3,c=i[f+2]*3
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
    const X=y*w-z*v,Y=z*u-x*w,Z=x*v-y*u,s=Math.hypot(X,Y,Z)
    const dot=x*u+y*v+z*w,l=x*x+y*y+z*z,m=u*u+v*v+w*w
    const A=Math.atan2(s,dot),B=Math.atan2(s,l-dot)
    const flat=Math.sqrt(3)*s<.02*(l+m-dot)
    for(let j=0;j<3;j++){
      const id=i[f+j],other=i[f+(j+1)%3]
      angles[id]+=j===0?A:j===1?B:Math.PI-A-B
      sums[3*id]+=X;sums[3*id+1]+=Y;sums[3*id+2]+=Z
      rings[id].push(other)
      if(flat)sliver[id]=1
      const key=Math.min(id,other)*n+Math.max(id,other),back=edges.get(key)
      if(!back)edges.set(key,{X,Y,Z,s,flat})
      else if(!flat&&!back.flat&&X*back.X+Y*back.Y+Z*back.Z<=-Math.SQRT1_2*s*back.s) {
        const r=id*3,t=other*3
        if(Math.hypot(p[r]-p[t],p[r+1]-p[t+1],p[r+2]-p[t+2])>=cell*.18)folds++
      }
    }
  }
  for(let v=0;v<n;v++) {
    if(sliver[v]||2*Math.PI-angles[v]<1.2)continue
    const a=3*v,X=sums[a],Y=sums[a+1],Z=sums[a+2]
    let projection=0
    const lengths=rings[v].map(id=>{
      const b=3*id,x=p[a]-p[b],y=p[a+1]-p[b+1],z=p[a+2]-p[b+2]
      projection+=x*X+y*Y+z*Z
      return Math.hypot(x,y,z)
    }).sort((a,b)=>a-b)
    const d=lengths.length,median=(lengths[(d-1)>>1]+lengths[d>>1])*.5
    const height=projection/(Math.hypot(X,Y,Z)*d)
    if(lengths[0]>=median*.08&&median>=cell*.3&&height>=Math.max(.02,cell*.75,median*.8))tips++
  }
  return {tips,folds}
}

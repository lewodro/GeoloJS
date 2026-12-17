import * as T from 'three/webgpu'
import {stream} from '../src/geology.js'

// Draw one branched spray into the cutout atlas. Every leaf belongs to a
// petiole, every petiole to a twig. No downloaded forest imagery is used.
function spray(fern=false) {
  const size=512,canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d'),r=stream(66,'canopy',fern?'fern':'leaf')
  ctx.lineCap='round'
  function leaf(x,y,angle,length,width) {
    ctx.save()
    ctx.translate(x,y);ctx.rotate(angle)
    const v=Math.floor(112+r()*140)
    ctx.fillStyle='rgb('+v+','+v+','+v+')'
    ctx.beginPath();ctx.moveTo(0,0)
    ctx.quadraticCurveTo(length*.5,-width,length,0)
    ctx.quadraticCurveTo(length*.47,width*.86,0,0)
    ctx.fill()
    ctx.restore()
  }
  function twig(x,y,angle,length,level) {
    const n=fern?20:5
    ctx.strokeStyle=level?'#8a8067':'#898473'
    ctx.lineWidth=fern?3:level*1.35+1
    for(let i=0;i<n;i++) {
      const t=(i+1)/n,side=i%2?1:-1
      angle+=(r()-.5)*(fern?.036:.13)
      ctx.beginPath();ctx.moveTo(x,y)
      x+=Math.cos(angle)*length/n;y+=Math.sin(angle)*length/n
      ctx.lineTo(x,y);ctx.stroke()
      const a=angle+side*(.57+r()*.65)
      if(fern) {
        const extent=154*(1-t**1.85)*(.8+r()*.25)
        for(let sign of [1,-1]){
          const A=angle+sign*(1.17-.33*t)
          for(let k=0;k<11;k++) {
            const X=x+Math.cos(A)*extent*k/11,Y=y+Math.sin(A)*extent*k/11
            leaf(X,Y,A+.41,extent*(.33-.16*k/11),7)
            leaf(X,Y,A-.43,extent*(.33-.16*k/11),7)
          }
        }
      } else if(level) twig(x,y,a,length*(.5+r()*.29)*(1-.33*t),level-1)
      else {
        leaf(x,y,a,9+r()*21,5+r()*11)
        leaf(x,y,2*angle-a,9+r()*19,6+r()*10)
      }
    }
  }
  if(fern)twig(256,510,-Math.PI/2,485,0)
  else for(let j=0;j<3;j++)twig(256,508,-1.55+(j-1)*.46,219+r()*25,2)
  const map=new T.CanvasTexture(canvas)
  map.anisotropy=4
  return map
}

function buffers(){
  const p=[],i=[],c=[],uv=[]
  const vertex=(x,y,z,tint,u,v)=>{
    p.push(x,y,z);uv.push(u,v);c.push(tint.r,tint.g,tint.b)
  }
  return {p,i,vertex,mesh(props,shadow) {
    const geo=new T.BufferGeometry()
    for(const [key,data,n] of [['position',p,3],['color',c,3],['uv',uv,2]])geo.setAttribute(key,new T.Float32BufferAttribute(data,n))
    geo.setIndex(i);geo.computeVertexNormals()
    const m=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.98,side:T.DoubleSide,...props}))
    m.receiveShadow=true;m.castShadow=shadow
    return m
  }}
}
// Project a metric lattice onto the actual growth triangles, retaining
// the uppermost eligible surface. The lattice key survives a change of LOD.
export function ledges(result) {
  const cliff=result.objects?.find(o=>o.id==='cliff')
  if(!cliff)return []
  const {indices,positions:p,ranges}=result.cells.find(c=>c.key===cliff.cell)
  const {start}=ranges.find(r=>r.id===cliff.id)
  const step=.19,sites=new Map()
  for(const index of cliff.growth) {
    const m=start+3*index,a=3*indices[m],b=3*indices[m+1],c=3*indices[m+2]
    const ax=p[a],az=p[a+2],bx=p[b],bz=p[b+2],cx=p[c],cz=p[c+2]
    const x0=Math.ceil(Math.min(ax,bx,cx)/step),x1=Math.floor(Math.max(ax,bx,cx)/step)
    const z0=Math.ceil(Math.min(az,bz,cz)/step),z1=Math.floor(Math.max(az,bz,cz)/step)
    const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax)
    if(Math.abs(det)<1e-10)continue
    for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){
      const x=i*step,z=j*step
      const u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det
      const v=((z-az)*(bx-ax)-(x-ax)*(bz-az))/det
      if(u<0||v<0||u+v>1)continue
      const y=p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1])
      const key=i+','+j
      if(y>.23&&y>(sites.get(key)?.y??0))sites.set(key,{key,x,y,z})
    }
  }
  return [...sites.values()]
}

export function woodland(seed,height,river,trail,result) {
  const r=stream(seed,'ravine','trees'),wood=buffers(),foliage=buffers(),ferns=buffers()
  const V=T.Vector3,up=new V(0,1,0),group=new T.Group()
  function twig(start,end,r0,r1,color,segments) {
    const d=end.clone().sub(start).normalize(),side=new V().crossVectors(d,Math.abs(d.y)<.9?up:new V(1,0,0)).normalize()
    const axis=new V().crossVectors(d,side)
    let k=wood.p.length/3
    for(let j=0;j<segments;j++){
      const a=j*6.283185/segments
      const dir=side.clone().multiplyScalar(Math.cos(a)).addScaledVector(axis,Math.sin(a))
      const A=start.clone().addScaledVector(dir,r0),B=end.clone().addScaledVector(dir,r1)
      const tone=color.clone().multiplyScalar(.62+.52*r())
      wood.vertex(A.x,A.y,A.z,tone,0,0);wood.vertex(B.x,B.y,B.z,tone,0,1)
      const m=k+2*j,n=k+2*((j+1)%segments)
      wood.i.push(m,n,m+1,n,n+1,m+1)
    }
  }
  function frond(buf,origin,angle,width,length,lift,droop,tint,steps=2) {
    const dx=Math.cos(angle),dz=Math.sin(angle)
    const first=buf.p.length/3
    for(let j=0;j<=steps;j++) {
      const t=j/steps
      const x=origin.x+dx*length*t,z=origin.z+dz*length*t,y=origin.y+lift*t-droop*t*t
      const color=tint.clone().multiplyScalar(.43+.83*t)
      buf.vertex(x+dz*width,y,z-dx*width,color,0,t)
      buf.vertex(x-dz*width,y,z+dx*width,color,1,t)
      const a=first+j*2
      if(j)buf.i.push(a-2,a-1,a,a,a-1,a+1)
    }
  }
  const trees=[]
  for(let n=0;n<165;n++){
    const x=(r()-.5)*53,z=-3.1-r()*19
    trees.push([x,z])
  }
  for(let n=0;n<44;n++)trees.push([(n%2?1:-1)*(13.5+r()*8),-3+r()*6])
  for(const [x,z] of trees){
    const near=Math.abs(x)<10&&z>-8
    const Y=height(x,z)-.35, H=4.2+r()*8.8
    const radius=H*(.011+.017*r()),leanX=(r()-.5)*1.25,leanZ=(r()-.5)*1.5
    const bark=new T.Color(0x443329).multiplyScalar(.49+r()*.87)
    const green=new T.Color().setHSL(.175+r()*.076,.34+r()*.34,.118+r()*.156)
    let o=new V(x,Y,z)
    for(let k=0;k<5;k++){
      const t=(k+1)/5
      const end=new V(x+leanX*t+(r()-.5)*radius,Y+H*t,z+leanZ*t+(r()-.5)*radius)
      twig(o,end,radius*(1.2-t),radius*Math.max(.055,1-t),bark,near?8:4)
      if(k>=1){
        const branches=near?3:2
        for(let b=0;b<branches;b++){
          const a=(b+r()*.67)/branches*6.28+k*1.78,span=H*(.07+r()*.21)*(1.36-t)
          const base=o.clone().lerp(end,(b+r())/branches)
          const tip=base.clone().add(new V(Math.cos(a)*span,H*(.04+r()*.11),Math.sin(a)*span))
          twig(base,tip,radius*.34,radius*.041,bark,3)
          for(let q=0;q<(near?6:3);q++){
            const angle=a+q*2.39
            const length=(.84+r()*.93)*(near?1:1.75)
            const color=green.clone().multiplyScalar((.68+r())*(.62+t*.61))
            frond(foliage,tip,angle,length*.78,length*.85,length*(.6+r()),length*.43,color,1)
          }
        }
      }
      o=end
    }
  }
  // Bracken at the rock toe and along the high-water mark.
  for(let j=0;j<235;j++){
    const x=(r()-.5)*17,z=1.2+r()*5.45
    if(Math.abs(z-river(x))<1.06||Math.abs(z-trail(x))<.8)continue
    const size=.16+.64*r()**2
    const o=new V(x,height(x,z)-.018,z)
    const tint=new T.Color().setHSL(.18+r()*.09,.36+r()*.35,.105+r()*.107)
    for(let k=0;k<9;k++){
      const a=k*2.39+r()*.4,f=size*(.5+.6*r())
      frond(ferns,o,a,f*.28,f*.87,f*(.93+r()*.63),f*.96,tint,5)
    }
  }
  for(const {key,x,y,z} of ledges(result)) {
    const rand=stream(seed,key,'ledge')
    const patch=Math.sin(x*3.4+z*2.7)*.34+Math.cos(z*5.9-x*.9)*.26+Math.sin(z*1.62+x*.83)*.21
    if(rand()>.15+patch*.65)continue
    const o=new V(x,y-.023,z),fern=rand()<.49
    const color=new T.Color().setHSL(.176+.088*rand(),.46+rand()*.28,.154+rand()*.116)
    const size=.092+rand()**2*.26
    for(let j=0;j<(fern?6:5);j++) {
      const L=size*(.67+rand()*.58)
      frond(fern?ferns:foliage,o,j*2.4+rand()*.6,L*(fern?.24:.5),L*.7,
        L*(.85+rand()*.77),L*(fern?.88:.51),color,fern?4:2)
    }
  }
  const hedge=stream(seed,'ravine','understory')
  for(let j=0;j<390;j++){
    const x=(hedge()-.5)*34,z=-8+hedge()*11
    if(Math.abs(x)<6.25&&z>-2.25)continue
    const o=new V(x,height(x,z)-.06,z),span=.24+hedge()**2*1.18
    const tint=new T.Color().setHSL(.15+.11*hedge(),.39+hedge()*.32,.07+.14*hedge())
    for(let k=0;k<8;k++){
      const L=span*(.61+hedge()*.76)
      frond(foliage,o,k*2.39+hedge()*.8,L*.65,L*.83,L*(.8+hedge()*.68),L*.35,tint)
    }
  }
  group.add(wood.mesh({},true),foliage.mesh({map:spray(),alphaTest:.43},true),ferns.mesh({map:spray(true),alphaTest:.4},true))
  return group
}

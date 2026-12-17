import {stream} from './geology.js'

// A periodic 0.72 m patch. The cavities are negative relief in a continuous
// sand matrix. Larger losses expose fresh quartz around a broken rim.
// Linear RG stores the tangent normal, B the relief and A the surviving rim.
export function sandstonePores(size=512,seed=217) {
  if(!Number.isInteger(size)||size<64||size>2048)throw RangeError('Choose a pore tile size from 64 to 2048')
  const rand=stream(seed,'sandstone','granular-disintegration')
  const byte=v=>Math.min(255,Math.max(0,Math.round(v*255)))
  const n=size*size,relief=new Float32Array(n),rim=new Float32Array(n)
  const data=new Uint8Array(n*4)
  const mm=size/720
  const lattice=Float32Array.from({length:128*128},()=>rand()-.5)
  function noise(x,y,period) {
    const a=Math.floor(x),b=Math.floor(y),mask=period-1
    const u=x-a,v=y-b,i=a&mask,j=(a+1)&mask,s=(b&mask)*128,t=((b+1)&mask)*128
    return ((1-u)*lattice[s+i]+u*lattice[s+j])*(1-v)+((1-u)*lattice[t+i]+u*lattice[t+j])*v
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const u=x/size,v=y/size
    const grit=rand()-.5
    relief[x+size*y]=.077*noise(32*u,32*v,32)+.157*noise(128*u,128*v,128)+.136*grit
  }
  function pit(cx,cy,radius,aspect,angle,depth) {
    const r=radius*mm
    if(r<.47)return
    const cr=Math.cos(angle)/r,sr=Math.sin(angle)/r,m=Math.ceil(r*1.52)
    const ix=Math.floor(cx),iy=Math.floor(cy)
    for(let y=iy-m;y<=iy+m;y++)for(let x=ix-m;x<=ix+m;x++) {
      const px=x-cx,py=y-cy
      const u=px*cr+py*sr,v=(py*cr-px*sr)/aspect
      const d=u*u+v*v
      if(d>2.18)continue
      const k=(x+size)%size+((y+size)%size)*size
      const a=d+.37*noise(x*32/size,y*32/size,32)+.39*noise(x*128/size,y*128/size,128)+.49*relief[k]
      if(a>1.43)continue
      const edge=Math.max(0,1-Math.abs(a-1.024)*3.2)
      const floor=Math.min(1,Math.max(0,1-a))
      relief[k]+=depth*(.12*edge-floor*(1.54-.54*floor))
      rim[k]=Math.max(rim[k],edge)
    }
  }
  // Daughter pits break the rims of a few large cavities. A separate
  // population of pinholes fills the gaps without a regular cellular grid.
  for(let j=0;j<54;j++) {
    const x=rand()*size,y=rand()*size,r=7+rand()**1.7*16,angle=(rand()-.5)*1.36
    pit(x,y,r,.52+.37*rand(),angle,.24+.19*rand())
    for(let k=0;k<8;k++){
      const a=rand()*6.2832,d=r*mm*(.71+rand())
      pit(x+Math.cos(a)*d,y+Math.sin(a)*d*.74,1.1+rand()**2*r*.51,.51+rand()*.41,a,.11+rand()*.24)
    }
  }
  for(let i=0;i<4200;i++) {
    const x=rand()*size,y=rand()*size
    if(noise(x*8/size,y*8/size,8)<-.21)continue
    pit(x,y,.76+rand()**5*5.7,.53+rand()*.46,rand()*3.1416,.087+rand()*.192)
  }
  for(let y=0,k=0;y<size;y++)for(let x=0;x<size;x++,k++) {
    const dx=(relief[(x+size-1)%size+y*size]-relief[(x+1)%size+y*size])*3.29*mm
    const dy=(relief[x+((y+size-1)%size)*size]-relief[x+((y+1)%size)*size])*3.29*mm
    const inv=.5/Math.sqrt(1+dx*dx+dy*dy)
    data[k*4]=byte(.5+dx*inv)
    data[k*4+1]=byte(.5+dy*inv)
    data[k*4+2]=byte(.524+relief[k]+.135*rim[k])
    data[k*4+3]=byte(rim[k])
  }
  return data
}

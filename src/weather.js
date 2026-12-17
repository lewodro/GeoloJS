import {stream} from './geology.js'

// Periodic multiscale fields for sheltered mineral stains, lichen margins,
// individual grains and fine lamination. Bytes are linear, not sRGB.
export function weatherData(size=512,seed=357) {
  if(!Number.isInteger(size)||size<16||size>4096)throw RangeError('Choose a texture size from 16 to 4096')
  const result=new Uint8Array(size*size*4)
  const rand=stream(seed,'sand','weather')
  const lattice=Float32Array.from({length:256*256},()=>rand()-.5)
  function noise(x,z,period) {
    const i=Math.floor(x),j=Math.floor(z),k=period-1
    const a=x-i,b=z-j,u=a*a*(3-2*a),v=b*b*(3-2*b)
    const p=(j&k)*256,q=((j+1)&k)*256,l=i&k,r=(i+1)&k
    return (lattice[p+l]*(1-u)+lattice[p+r]*u)*(1-v)+(lattice[q+l]*(1-u)+lattice[q+r]*u)*v
  }
  const byte=v=>Math.min(255,Math.max(0,Math.round(v*255)))
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=i/size,v=j/size,m=4*(i+j*size)
    let sum=0,gain=.74,ridge=0
    const x=u+.045*noise(4*u+1,4*v,4),y=v+.047*noise(4*u,4*v+2,4)
    for(let n=4;n<=256;n*=2) {
      const t=noise(x*n+23.4,y*n+16.1,n)
      sum+=gain*t
      ridge+=gain*(.19-Math.abs(t))
      gain*=.71
    }
    const grain=rand()-.5
    result[m]=byte(.5+sum+.083*grain)
    result[m+1]=byte(.47+ridge*1.35+.19*grain)
    result[m+2]=byte(.5+grain*.7+noise(u*128,v*128,128)*.46)
    const h=v+.002*sum+.006*noise(4*u,4*v,4)
    result[m+3]=byte(.5+noise(h*256+21,h*256+7,256)*.74+noise(h*32,h*32+4,32)*.6+.1*grain)
  }
  return result
}

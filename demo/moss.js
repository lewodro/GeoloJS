import * as T from 'three/webgpu'
import {attribute,positionWorld,cameraPosition,normalWorldGeometry,cameraViewMatrix,texture,mix,vec3,smoothstep} from 'three/tsl'
import {createRockNoise} from '../src/landscaping-field.js'
import {heightAt} from '../src/index.js'

const clamp=x=>Math.min(1,Math.max(0,x))

// Contour the habitat on the actual rock triangles. A shared cut vertex
// sinks each margin into the parent surface. Interior cushions can reach
// about two centimetres in height above an older, shaded ledge.
export function mossCover(plan,result,weather) {
  const pos=[],weight=[],indices=[]
  const noise=createRockNoise(plan.seed*7919+71)
  for(const cell of result.cells) {
    const {positions:p,normals:n,visibility,exposure,joints,indices:i}=cell
    if(!visibility||!exposure)continue
    const count=p.length/3,score=new Float32Array(count).fill(-1)
    const reuse=new Map()
    for(const range of cell.ranges) {
      if(range.vertices<250)continue
      const end=range.vertex+range.vertices
      for(let v=range.vertex;v<end;v++) {
        const k=3*v,x=p[k],y=p[k+1],z=p[k+2],up=n[k+1]
        if(exposure[v]<135||up<-.09||y<.025||y<heightAt(plan.terrain,x,z))continue
        const large=noise.fbm3(x*1.1,y*1.32,z*1.26,3)
        const fine=noise.fbm3(x*6.4,y*6.3,z*6.9,2)
        const sheltered=(up+1)*.5-visibility[v]
        const shade=clamp(.42-.54*n[k]-.45*n[k+2])
        const nearWater=clamp(1.2-y)*clamp(z-.63)
        const seep=joints?clamp(1-Math.abs(joints[2*v])/.145)*joints[2*v+1]:0
        score[v]=.58*large+.197*fine+.41*up+.27*sheltered+.143*shade+.148*nearWater+
          .13*seep+.23*(exposure[v]/255-.86)-.624
      }
      function point(a,b=a) {
        const key=a===b?a:count+Math.min(a,b)*count+Math.max(a,b)
        if(reuse.has(key))return reuse.get(key)
        const w=a===b?clamp(score[a]*4.3):0
        const height=.023*w*(1.46-.46*w)-.0018
        const t=a===b?0:score[a]/(score[a]-score[b])
        const index=weight.length
        for(let j=0;j<3;j++){
          const u=3*a+j,v=3*b+j
          pos.push(p[u]+(p[v]-p[u])*t+(n[u]+(n[v]-n[u])*t)*height)
        }
        weight.push(w)
        reuse.set(key,index)
        return index
      }
      for(let k=range.start;k<range.start+range.count;k+=3) {
        if(score[i[k]]<=0&&score[i[k+1]]<=0&&score[i[k+2]]<=0)continue
        const face=[]
        for(let j=0;j<3;j++){
          const a=i[k+j],b=i[k+(j+1)%3]
          if(score[a]>0)face.push(point(a))
          if((score[a]>0)!==(score[b]>0))face.push(point(a,b))
        }
        indices.push(face[0],face[1],face[2])
        if(face.length===4)indices.push(face[2],face[3],face[0])
      }
    }
  }
  if(!indices.length)return null
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('cover',new T.Float32BufferAttribute(weight,1))
  g.setIndex(indices)
  g.computeVertexNormals()
  const material=new T.MeshStandardNodeMaterial({roughness:1,alphaTest:.19,alphaToCoverage:true})
  const h=attribute('cover','float'),n=normalWorldGeometry.normalize()
  const weights=n.abs().pow(3)
  const sum=weights.x.add(weights.y).add(weights.z)
  const sample=scale=>texture(weather,positionWorld.zy.mul(scale)).mul(weights.x)
    .add(texture(weather,positionWorld.xz.mul(scale)).mul(weights.y))
    .add(texture(weather,positionWorld.xy.mul(scale)).mul(weights.z)).div(sum)
  const broad=sample(1.21),tuft=sample(5.36)
  const rim=n.dot(cameraPosition.sub(positionWorld).normalize()).abs().oneMinus().pow(3.2)
  const hue=broad.r.mul(.48).add(tuft.g.mul(.35)).add(tuft.b.mul(.17))
  const green=mix(vec3(.008,.015,.003),vec3(.098,.121,.023),smoothstep(.31,.67,hue))
  const bronze=mix(green,vec3(.113,.087,.032),smoothstep(.49,.74,broad.g.add(tuft.r.sub(.5).mul(.43))))
  const light=smoothstep(.05,.49,h).mul(.46).add(.54)
  const shade=broad.g.mul(.91).add(tuft.r.mul(.83)).add(.18)
  material.colorNode=bronze.mul(light).mul(shade).add(vec3(.053,.072,.026).mul(rim).mul(light))
  material.opacityNode=h.mul(1.33).add(broad.g.sub(.5).mul(.83)).add(tuft.r.sub(.5).mul(1.29)).clamp(0,1)
  const detail=vec3(tuft.r,tuft.b,broad.g).sub(.5).mul(.83)
  material.normalNode=cameraViewMatrix.transformDirection(n.add(detail).normalize())
  const moss=new T.Mesh(g,material)
  moss.name='Ledge moss'
  moss.castShadow=moss.receiveShadow=true
  return moss
}

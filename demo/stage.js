import * as T from 'three/webgpu'
import {positionWorld,vec3,smoothstep,mix} from 'three/tsl'

// Quiet cut contours behind the measured terrain. Each level has a flat
// top, a shaded riser and a slight return at the edge, like stacked board.
// All levels share one mesh. Nothing here enters the geology buffers.
export function studyTerrain(){
  const p=[],indices=[],rgb=[]
  function quad(a,b,c,d,top,base=top){
    const j=p.length/3
    p.push(...a,...b,...c,...d)
    for(const light of [base,base,top,top])rgb.push(.183*light,.212*light,.232*light)
    indices.push(j,j+1,j+2,j+2,j+3,j)
  }
  const sites=[[-32,-.5],[-18,1.4],[-14,-.27],[-7,-1.62],[-2,-1.3],[6,-.36],[12,1.54],[17,.18],[23,1.68],[32,2.4]]
  for(let k=0;k<5;k++){
    const at=j=>{
      const [x,z]=sites[j]
      const a=x+.64*Math.sin(k*.74+j*.71)
      const h=4.94+k*.68
      const edge=.66*z-8.91-k*1.81+.69*Math.sin(.53*k+j*.87)
      return [a,h,edge]
    }
    for(let j=0;j<sites.length-1;j++){
      const a=at(j),b=at(j+1),[x,h,z]=a,[X,,Z]=b
      const lower=k?h-.74:-.65
      quad([x,lower,z],[X,lower,Z],b,a,.87,.61)
      quad(a,b,[X,h,Z-4],[x,h,z-4],.97)
    }
  }
  // The far plane prevents a visible edge when orbiting behind the study.
  quad([-100,-.65,100],[100,-.65,100],[100,-.65,-100],[-100,-.65,-100],.98)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.setIndex(indices);geometry.computeVertexNormals()
  const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
  const m=new T.Mesh(geometry,mat)
  m.name='Sectioned hillside'
  return m
}

// A subdued horizon behind the scale model. It stays in the scene's
// linear working space and passes through the same exposure as the rock.
export function studySky(){
  const sphere=new T.SphereGeometry(88,16,8)
  const sky=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false})
  const low=vec3(.276,.338,.392),high=vec3(.065,.086,.117)
  sky.colorNode=mix(low,high,smoothstep(1,38,positionWorld.y))
  const dome=new T.Mesh(sphere,sky)
  dome.name='Studio horizon'
  dome.renderOrder=10
  return dome
}

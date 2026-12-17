import {MeshStandardNodeMaterial,DataTexture,RepeatWrapping,LinearMipmapLinearFilter,LinearFilter} from 'three/webgpu'
import {vec2,vec3,vec4,texture,positionWorld,normalWorldGeometry,cameraPosition,cameraViewMatrix,attribute,mix,smoothstep,float,dFdx,dFdy} from 'three/tsl'
import {lithologies} from './geology.js'
import {weatherData} from './weather.js'

export function weatherTexture(size=512,seed=357) {
  const field=new DataTexture(weatherData(size,seed),size,size)
  field.wrapS=field.wrapT=RepeatWrapping
  field.generateMipmaps=true
  field.minFilter=LinearMipmapLinearFilter
  field.magFilter=LinearFilter
  field.needsUpdate=true
  return field
}

function frame(p) {
  const u=dFdx(p).normalize(),n=u.cross(dFdy(p)).normalize()
  return [u,n.cross(u),n]
}
function rotate(v,from,to) {
  return to[0].mul(from[0].dot(v)).add(to[1].mul(from[1].dot(v))).add(to[2].mul(from[2].dot(v)))
}

// Three offset samples on a triangular lattice. The normal and erosion
// height share every offset, barycentric weight and pre-offset mip gradient.
function rockDetail(uv,material) {
  const sample=(t,du,dv)=>{
    const fetch=map=>du?texture(map,t).grad(du,dv):texture(map,t)
    return vec3(fetch(material.normalMap).xy,fetch(material.heightMap).r)
  }
  if(!material.stochastic)return sample(uv)
  const p=vec2(uv.x.sub(uv.y.mul(.57735027)),uv.y.mul(1.15470054)).mul(1.35)
  const f=p.fract(),upper=f.x.add(f.y).floor()
  const origin=p.floor().add(upper),dir=upper.mul(-2).add(1)
  const w=f.sub(upper).abs()
  const a=vec3(w.x.add(w.y).oneMinus().max(0),w.x,w.y).pow(3.1)
  const weights=a.div(a.x.add(a.y).add(a.z))
  const du=dFdx(uv),dv=dFdy(uv)
  const patch=id=>{
    const h=id.mul(vec2(.4117,.3617)).add(id.yx.mul(vec2(.2561,.1203))).fract()
    const offset=h.add(2.73).mul(h.yx.add(6.39)).fract()
    return sample(uv.add(offset),du,dv)
  }
  return patch(origin).mul(weights.x)
    .add(patch(origin.add(vec2(dir,0))).mul(weights.y))
    .add(patch(origin.add(vec2(0,dir))).mul(weights.z))
}

// Same graph for WebGPU and Three's WebGL 2 fallback. Maps are caller-owned.
export function stoneMaterial(rock,{
  map,normalMap,roughnessMap,tile=lithologies[rock].tile,strength=.87,weather,erosion,
  waterline=null,moss=0,debug,occlusion=false,sourceCoordinates=false,joints=false
}={}) {
  const mat=new MeshStandardNodeMaterial()
  const world=positionWorld,n=normalWorldGeometry.normalize()
  const p=sourceCoordinates?attribute('rockPosition','vec3'):world
  const stoneFrame=sourceCoordinates?frame(p):null,worldFrame=sourceCoordinates?frame(world):null
  const stoneNormal=sourceCoordinates?rotate(n,worldFrame,stoneFrame):n
  const h=p.y.sub(p.x.mul(.085)).add(p.z.mul(.04))
    .add(p.x.mul(.82).add(p.z.mul(.63)).sin().mul(.035))
    .add(p.x.mul(2.4).sub(p.z.mul(.71)).sin().mul(.011))
  const bedding=h.add(h.mul(3.1).add(p.x.mul(.79)).add(p.z.mul(.66)).sin().mul(.022))
    .add(p.x.mul(2.2).add(p.z.mul(1.41)).sin().mul(.014))
  const y=rock==='sandstone'?bedding:p.y
  const coords=[vec3(p.z,y,p.x).xy.div(tile),p.xz.div(tile),vec3(p.x,y,p.z).xy.div(tile)]
  const powers=stoneNormal.abs().pow(4),w=powers.div(powers.dot(vec3(1)))
  const blend=(a,b,c)=>a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z))
  const sample=m=>coords.map(uv=>texture(m,uv))
  let color=attribute('color','vec3')
  if(map) {
    const albedo=blend(...sample(map)).rgb
    const modulation=rock==='sandstone'?
      mix(vec3(albedo.r.mul(1.25).add(.43)),albedo.mul(1.82).add(.36),.37):
      rock==='granite'?albedo.mul(1.61).add(.37):albedo.mul(2.18).add(.17)
    color=color.mul(modulation)
  }
  const visibility=occlusion?attribute('visibility','float'):float(1)
  const age=occlusion?attribute('rockExposure','float'):float(1)
  let rough=roughnessMap?blend(...sample(roughnessMap)).g.mul(.4).add(.53):float(.86)
  let wet=float(0),matte=float(0),crust=float(0),variation=float(.5),bump=vec3(0)
  let exposed=float(0),poresNormal=vec3(0)
  let fissure=float(0),seep=float(0)
  if(joints&&rock!=='granite') {
    const trace=attribute('jointTrace','vec2')
    const etch=weather?texture(weather,vec2(p.x.add(p.z.mul(.37)),y).mul(1.34)).r:float(.5)
    const offset=trace.x.add(etch.sub(.5).mul(.014))
    const radius=trace.y.mul(.0048).add(.0007)
    const pixel=dFdx(trace.x).abs().add(dFdy(trace.x).abs()).max(.0003)
    // Integrate a subpixel hairline over the local pixel footprint.
    const edge=radius.add(pixel.mul(.53))
    const coverage=smoothstep(radius.sub(pixel.mul(.53)),edge,offset.abs()).oneMinus()
    fissure=coverage.mul(trace.y).mul(radius.mul(2).div(pixel).min(1)).mul(age.mul(.64).add(.36))
    seep=smoothstep(.011,.102,offset.abs()).oneMinus().mul(trace.y).mul(age)
    const margin=smoothstep(.003,.012,offset.abs()).mul(smoothstep(.012,.036,offset.abs()).oneMinus()).mul(trace.y)
    color=color.mul(vec3(.33,.51,.64).mul(margin).add(1))
    color=color.mul(fissure.mul(-.91).add(1)).mul(seep.mul(-.43).add(1))
  }
  if(erosion) {
    const repeat=erosion.tile??1
    if(!Number.isFinite(repeat)||repeat<=0)throw RangeError('Choose a positive erosion tile size in metres')
    // Surface erosion has its own metric scale. Use undistorted rock space
    // across bedding boundaries, with a slow spatial warp to suppress tiling.
    const q=p.add(p.yzx.mul(2.07).add(p.zxy.mul(.97)).sin().mul(.058))
    const uv=[q.zy.div(repeat),q.xz.div(repeat),q.xy.div(repeat)]
    const samples=uv.map(t=>rockDetail(t,erosion))
    const depth=blend(...samples).z
    const pit=smoothstep(.15,.43,depth).oneMinus()
    exposed=age.mul(.56).add(.19).mul(erosion.strength??1)
    const [a,b,c]=samples.map(t=>t.xy.mul(2).sub(1))
    poresNormal=blend(vec3(0,a.y,a.x),vec3(b.x,0,b.y),vec3(c.x,c.y,0))
    color=color.mul(depth.sub(.51).mul(.44).sub(pit.mul(.4)).mul(exposed).add(1))
  }
  if(weather) {
    // Independent horizontal and dip coordinates prevent the virtual
    // sediment from shearing when a wall turns through a fracture.
    const weatherAt=(uv)=>texture(weather,uv)
    const large=weatherAt(vec2(p.x.add(p.z.mul(.57)),p.y.mul(.57).add(p.z.mul(.37))).mul(.157))
    const medium=blend(...coords.map(uv=>weatherAt(uv.mul(.57))))
    const small=blend(...coords.map(uv=>weatherAt(uv.mul(2.81))))
    variation=medium.r.mul(.43).add(large.r.mul(.37)).add(small.r.mul(.20))
    const pores=small.b.sub(.5)
    const spalls=smoothstep(.55,.74,medium.g.add(pores.mul(.2)))
    // Sampled slopes stay stable across 2x2 pixel quads at grazing angles.
    // Differencing high-frequency heights in screen space leaves a grid.
    bump=vec3(medium.g,medium.r,small.r).sub(.5).mul(.17)
    const runoff=weatherAt(vec2(world.x.add(world.z.mul(.65)).mul(.46),world.y.mul(.048))).r
    const film=runoff.mul(.56).add(large.r.mul(.31)).add(medium.r.mul(.13))
    const streak=smoothstep(.51,.76,film.add(seep.mul(.14))).mul(n.y.abs().oneMinus()).mul(age)
    color=color.mul(variation.mul(.72).add(.66)).mul(streak.mul(-.35).add(1))
    color=color.mul(pores.mul(.32).add(1)).mul(spalls.mul(-.175).add(1))
    if(rock==='sandstone') {
      const lamina=weatherAt(vec2(p.x.add(p.z.mul(.83)).mul(.27),y.mul(.82).add(medium.r.mul(.071)))).a
      const mica=smoothstep(.45,.72,lamina.add(small.g.sub(.5).mul(.29)))
      const strike=p.x.add(p.z.mul(.6))
      // Inclined sets of fine laminae end against gently scoured beds.
      // The sediment coordinate crosses the exposed fracture unchanged.
      const beddingTilt=strike.mul(.77).add(y.mul(1.19)).sin().mul(.194)
      const crossBed=y.add(beddingTilt).add(medium.r.sub(.5).mul(.034))
      const silt=weatherAt(vec2(strike.mul(.16),crossBed.mul(.58))).a
      const beddingEdge=smoothstep(.57,.742,silt.add(small.g.sub(.5).mul(.16)))
      const patch=smoothstep(.27,.65,large.g.mul(.59).add(variation.mul(.41)))
      const boundary=y.mul(1.77).add(strike.mul(.81).sin().mul(.066)).fract()
      const sets=smoothstep(.04,.11,boundary).mul(smoothstep(.68,.95,boundary).oneMinus())
      const lamella=beddingEdge.mul(patch).mul(sets)
      color=color.mul(lamina.mul(.41).add(.795)).mul(silt.sub(.5).mul(sets).mul(.55).add(1))
      const laminaSlope=silt.sub(.5).mul(.41).mul(sets).add(lamina.sub(.5).mul(.17))
      bump=bump.add(vec3(-.085,1,.04).mul(laminaSlope).mul(stoneNormal.y.abs().oneMinus()))
      color=mix(color,color.mul(vec3(1.11,1.3,1.38)),mica.mul(.63))
      color=mix(color,color.mul(vec3(1.15,1.52,1.75)),lamella)
      const wash=smoothstep(.4,.68,film.add(pores.mul(.112))).mul(age).mul(.54)
      color=mix(color,color.mul(vec3(.47,.665,.89)),wash)
    }
    if(rock==='granite') {
      // Separate centimetre-scale oxidation from feldspar and dark mica.
      // Mipmapped crystal noise keeps distant corestones free of speckle.
      const minerals=blend(...coords.map(uv=>weatherAt(uv.mul(1.09))))
      const quartz=smoothstep(.64,.84,minerals.b.add(pores.mul(.23)))
      const mica=smoothstep(.63,.82,small.b.add(minerals.g.sub(.5).mul(.39)))
      const veins=smoothstep(.487,.506,medium.r).mul(smoothstep(.515,.54,medium.r).oneMinus())
      const quartzVein=veins.mul(smoothstep(.52,.67,large.g))
      const rust=smoothstep(.53,.71,variation.add(large.g.sub(.5).mul(.29)))
      color=mix(color,color.mul(vec3(1.19,.87,.61)),rust)
      color=color.mul(mica.mul(-.65).add(1)).add(vec3(.21,.195,.179).mul(quartz)).add(vec3(.11,.105,.094).mul(quartzVein))
      rough=rough.sub(quartz.mul(.175)).sub(mica.mul(.086))
    }
    if(rock==='limestone') {
      const veins=weatherAt(vec2(p.x.add(p.z.mul(.69)).mul(.46),bedding.mul(.561).add(medium.r.mul(.025)))).a
      const seams=smoothstep(.57,.76,veins.add(small.g.sub(.5).mul(.32))).mul(smoothstep(.24,.57,large.r))
      const soot=smoothstep(.44,.67,film.add(pores.mul(.135))).mul(age)
      color=color.mul(seams.mul(-.27).add(1)).mul(soot.mul(-.36).add(1))
      const oxidation=smoothstep(.56,.74,large.g.mul(.61).add(medium.r.mul(.39)))
      color=mix(color,color.mul(vec3(.98,.74,.57)),oxidation)
      bump=bump.add(vec3(-.085,1,.04).mul(veins.sub(.5).mul(.24)))
    }
    if(waterline!==null){
      wet=smoothstep(-.05,.26,world.y.sub(waterline).add(medium.r.sub(.5).mul(.16))).oneMinus()
      color=color.mul(wet.mul(-.42).add(1))
      rough=mix(rough,float(.23),wet)
    }
    const exposure=smoothstep(.18,.92,n.y)
    const bank=waterline===null?float(0):smoothstep(.15,1.17,world.y.sub(waterline)).oneMinus()
    const source=variation.mul(.76).add(exposure.mul(.215)).add(visibility.oneMinus().mul(.084))
      .add(bank.mul(.167)).add(large.g.sub(.5).mul(.31)).add(seep.mul(.066))
    const eroded=source.add(pores.mul(.1)).add(small.g.sub(.5).mul(.26))
    matte=smoothstep(.598,.708,eroded).mul(moss).mul(wet.oneMinus()).mul(age.mul(1.23).min(1))
    crust=smoothstep(.645,.736,medium.r.mul(.33).add(small.r.mul(.34)).add(large.g.mul(.33)).add(pores.mul(.17))).mul(moss).mul(wet.oneMinus()).mul(age)
    const lichen=vec3(.44,.411,.283).mul(small.g.mul(1.2).add(.47))
    color=mix(color,lichen,crust.mul(.43))
    const mossColor=mix(vec3(.009,.021,.005),vec3(.084,.145,.022),smoothstep(.24,.81,small.g.add(pores.mul(.44))))
    const grazing=n.dot(cameraPosition.sub(world).normalize()).abs().oneMinus().clamp(0,1).pow(3)
    // Fine shoots resolve as height variation nearby. A soft grazing
    // response remains when those heights collapse to one filtered sample.
    const fleece=mossColor.mul(large.g.add(.37)).add(vec3(.105,.142,.051).mul(grazing))
    color=mix(color,fleece,matte)
    bump=bump.add(vec3(small.r,pores.add(.5),small.g).sub(.5).mul(matte.mul(.32).add(crust.mul(.17))))
    rough=mix(rough,float(.98),matte)
  }
  if(rock==='sandstone') {
    const oxidized=smoothstep(.42,.68,variation.add(y.mul(12.4).sin().mul(.09)))
    color=mix(color.mul(vec3(.77,.91,1.14)),color.mul(vec3(1.03,1.01,.92)),oxidized)
  }
  mat.colorNode=color.mul(visibility.mul(.245).add(.81))
  if(occlusion)mat.aoNode=visibility.mul(.71).add(.29)
  mat.roughnessNode=rough.clamp(.18,1)
  const diagnostic={moisture:wet,lichen:crust,moss:matte,roughness:rough,accessibility:visibility,grain:variation,joints:fissure.add(seep.mul(.4))}
  if(diagnostic[debug]) mat.outputNode=vec4(vec3(diagnostic[debug]),1)
  mat.roughness=lithologies[rock].roughness
  if(normalMap||erosion||weather) {
    let detail=poresNormal.mul(exposed.mul(1.13)).add(bump)
    if(normalMap){
      const [x,y,z]=sample(normalMap).map(t=>t.xy.mul(2).sub(1).mul(strength))
      detail=detail.add(blend(vec3(0,x.y,x.x),vec3(y.x,0,y.y),vec3(z.x,z.y,0)).mul(exposed.mul(-.65).add(1)))
    }
    const perturb=sourceCoordinates?rotate(detail,stoneFrame,worldFrame):detail
    const tangent=perturb.sub(n.mul(perturb.dot(n)))
    const shaded=n.add(tangent.mul(matte.mul(-.5).add(1)))
    mat.normalNode=cameraViewMatrix.transformDirection(shaded.normalize())
  }
  return mat
}

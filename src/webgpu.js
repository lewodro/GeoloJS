import {MeshStandardNodeMaterial,DataTexture,RepeatWrapping,LinearMipmapLinearFilter,LinearFilter} from 'three/webgpu'
import {vec2,vec3,vec4,texture,positionWorld,normalWorldGeometry,cameraPosition,cameraViewMatrix,attribute,mix,smoothstep,float,dFdx,dFdy} from 'three/tsl'
import {lithologies} from './geology.js'
import {weatherData} from './weather.js'
import {laminaData} from './laminae.js'
import {sandstonePores} from './sandstone-pores.js'

export function weatherTexture(size=512,seed=357) {
  return periodic(weatherData(size,seed),size)
}

export function laminaTexture(size=768,seed=421) {
  return periodic(laminaData(size,seed),size)
}

export function sandstonePoreTexture(size=512,seed=217) {
  const map=periodic(sandstonePores(size,seed),size)
  map.userData.sandstoneRims=true
  return map
}

function periodic(bytes,size) {
  const field=new DataTexture(bytes,size,size)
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
    if(material.normalHeight)return fetch(material.normalHeight)
    return vec4(fetch(material.normalMap).xy,fetch(material.heightMap).r,0)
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
  map,normalMap,roughnessMap,normalRoughness,tile=lithologies[rock].tile,strength=.87,weather,erosion,laminae,formation='wall',faceScan=false,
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
  const elbe=rock==='gohrisch'
  const y=elbe?p.y.sub(p.x.mul(.045)).add(p.z.mul(.023))
    .add(p.x.mul(1.7).sub(p.z.mul(.51)).sin().mul(.037))
    .add(p.x.mul(3.9).add(p.z.mul(.93)).sin().mul(.011)):rock==='sandstone'?bedding:p.y
  const coords=[vec3(p.z,y,p.x).xy.div(tile),p.xz.div(tile),vec3(p.x,y,p.z).xy.div(tile)]
  const powers=stoneNormal.abs().pow(elbe?3.2:4),w=powers.div(powers.dot(vec3(1)))
  const blend=(a,b,c)=>a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z))
  const sample=m=>coords.map(uv=>texture(m,uv))
  let color=attribute('color','vec3')
  if(map) {
    const albedo=blend(...sample(map)).rgb
    // The optional face scan is a dark iron-rich stone. Normalize channels
    // against its mean in linear space before reapplying local iron content.
    const modulation=elbe&&faceScan?vec3(albedo.r.mul(5.58).add(.368).clamp(.43,1.62)):
      faceScan?albedo.mul(vec3(4.77,8.48,11.67)).add(vec3(.396,.476,.58)).clamp(.32,2.12):rock==='sandstone'?
      mix(vec3(albedo.r.mul(1.25).add(.43)),albedo.mul(1.82).add(.36),.37):
      rock==='granite'?albedo.mul(1.61).add(.37):albedo.mul(2.18).add(.17)
    color=color.mul(modulation)
  }
  const visibility=occlusion?attribute('visibility','float'):float(1)
  const age=occlusion?attribute('rockExposure','float'):float(1)
  // Only tangent X and Y enter the perturbation. With packed maps the
  // third channel carries the scalar at the same UV and mip level.
  const normalSamples=normalRoughness||normalMap?sample(normalRoughness??normalMap):null
  const roughness=normalRoughness?blend(...normalSamples).b:roughnessMap?blend(...sample(roughnessMap)).g:null
  let rough=roughness?roughness.mul(.4).add(.53):float(.86)
  let wet=float(0),matte=float(0),crust=float(0),variation=float(.5),bump=vec3(0)
  let exposed=float(0),poresNormal=vec3(0),freshRim=float(0),pocket=float(0)
  let fissure=float(0),seep=float(0)
  if(joints&&rock!=='granite') {
    const trace=attribute('jointTrace','vec2')
    const etch=weather?texture(weather,vec2(p.x.add(p.z.mul(.37)),y).mul(1.34)).r:float(.5)
    const offset=trace.x.add(etch.sub(.5).mul(.023))
    const radius=trace.y.mul(.0059).add(.0007)
    const pixel=dFdx(trace.x).abs().add(dFdy(trace.x).abs()).max(.0003)
    // Integrate a subpixel hairline over the local pixel footprint.
    const edge=radius.add(pixel.mul(.53))
    const coverage=smoothstep(radius.sub(pixel.mul(.53)),edge,offset.abs()).oneMinus()
    fissure=coverage.mul(trace.y).mul(radius.mul(2).div(pixel).min(1)).mul(age.mul(.64).add(.36))
    seep=smoothstep(.011,.102,offset.abs()).oneMinus().mul(trace.y).mul(age)
    const margin=smoothstep(.003,.012,offset.abs()).mul(smoothstep(.012,.036,offset.abs()).oneMinus()).mul(trace.y)
    color=color.mul(vec3(.33,.51,.64).mul(margin).add(1))
    color=color.mul(fissure.mul(-.94).add(1)).mul(seep.mul(-.49).add(1))
  }
  if(erosion) {
    const repeat=erosion.tile??1
    if(!Number.isFinite(repeat)||repeat<=0)throw RangeError('Choose a positive erosion tile size in metres')
    // Surface erosion has its own metric scale. Use undistorted rock space
    // across bedding boundaries, with a slow spatial warp to suppress tiling.
    const q=p.add(p.yzx.mul(2.07).add(p.zxy.mul(.97)).sin().mul(elbe?vec3(.096,.028,.072):.058))
    const uv=[q.zy.div(repeat),q.xz.div(repeat),q.xy.div(repeat)]
    const samples=uv.map(t=>rockDetail(t,erosion))
    const detail=blend(...samples)
    const depth=detail.z
    const pit=smoothstep(.15,.43,depth).oneMinus()
    if(elbe&&erosion.normalHeight?.userData?.sandstoneRims) {
      freshRim=detail.a
      pocket=pit
    }
    exposed=age.mul(.56).add(.19).mul(erosion.strength??1)
    const [a,b,c]=samples.map(t=>t.xy.mul(2).sub(1))
    poresNormal=blend(vec3(0,a.y,a.x),vec3(b.x,0,b.y),vec3(c.x,c.y,0))
    const wear=elbe?depth.sub(.51).mul(1.28).sub(pit.mul(.235)).clamp(-.76,.59):
      depth.sub(.51).mul(.44).sub(pit.mul(.4))
    color=color.mul(wear.mul(exposed).add(1))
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
    color=color.mul(variation.mul(.58).add(.77)).mul(streak.mul(-.36).add(1))
    color=color.mul(pores.mul(.32).add(1)).mul(spalls.mul(-.175).add(1))
    if(rock==='sandstone') {
      const strike=p.x.add(p.z.mul(.6))
      const ledge=formation==='shelf'
      const tor=formation==='pillar'
      const weathering=age.mul(.81).add(.075)
      // The pale bar is thickest at the toe and thins down-dip. Its base
      // cuts diagonally across the ferruginous cross-bed sets above it.
      const u=p.x.add(p.z.mul(.46))
      const level=y.sub(u.mul(.82).add(.65).sin().mul(ledge?.114:.048))
        .add(large.r.sub(.5).mul(.039)).add(small.g.sub(.5).mul(.011))
      const band=y.add(y.mul(1.91).add(u.mul(.71)).sin().mul(ledge?.126:.061))
        .sub(p.x.mul(ledge?.057:.018)).add(medium.r.sub(.5).mul(.036))
      const patch=smoothstep(.235,.71,large.g.mul(.59).add(variation.mul(.41)))
      const crest=level.sub(u.mul(.64).sin().mul(.105))
      const bar=ledge?smoothstep(.435,.894,crest.add(u.mul(.081)).sub(pores.mul(.059))).oneMinus():
        smoothstep(.032,.225,crest.sub(2.61).abs().add(medium.r.sub(.5).mul(.16))).oneMinus().mul(patch)
      const facing=stoneNormal.y.abs().oneMinus().clamp(0,1)
      const crossUV=vec2(strike.mul(.324).add(y.mul(.039)),band.mul(.648))
      const record=laminae?texture(laminae,crossUV):null
      const silt=record?record.b:weatherAt(crossUV).a
      const lightGrains=record?record.r:silt.mul(.5)
      const iron=record?record.g:silt.oneMinus().mul(.4)
      const strata=patch.mul(.53).add(ledge?1.09:tor?.45:.74).mul(facing.mul(.65).add(.35))
      const relief=record?record.a.sub(.5):silt.sub(.5)
      const bleached=lightGrains.mul(strata).add(bar.mul(ledge?.92:.37)).mul(.94)
        .add(small.g.sub(.5).mul(.12)).clamp(0,1)
      const ferric=iron.mul(strata).mul(1.27).clamp(0,1)
      const fleck=smoothstep(.62,.85,small.b.add(small.g.sub(.49).mul(.28)))
      const patchy=smoothstep(.295,.68,film.add(pores.mul(.112)).add(seep.mul(.077)))
      const blackening=smoothstep(.51,.76,film.add(large.r.sub(.5).mul(.21)).add(spalls.mul(.061)))
        .mul(facing).mul(weathering)
      color=color.mul(vec3(1.01,1.003,.94))
      const quartz=color.mul(vec3(1.26,1.94,2.32)).add(vec3(.085,.07,.049))
      color=mix(color,quartz,bleached)
      color=mix(color,color.mul(vec3(.76,.415,.194)),ferric.mul(.87))
      color=color.mul(silt.sub(.48).mul(strata).mul(.81).add(1))
      color=color.mul(fleck.mul(-.29).add(1))
      color=mix(color,color.mul(vec3(.53,.758,.97)),patchy.mul(weathering).mul(tor?.32:.61))
      color=mix(color,color.mul(vec3(.38,.47,.54)),blackening.mul(.68))
      // Salt and iron move along the open pores at inclined contacts.
      // The pale rind ends in a dark, broken lip where it has flaked off.
      const rind=large.r.mul(.43).add(medium.g.mul(.38)).add(small.r.mul(.19))
        .add(fleck.mul(.036)).add(pores.mul(.061)).sub(silt.sub(.5).mul(.087))
        .add(level.mul(8.27).sin().mul(.047)).add(seep.mul(.069))
      const veil=smoothstep(.555,.638,rind).mul(weathering).mul(tor?.49:.93)
      const rim=smoothstep(.548,.566,rind).mul(smoothstep(.566,.584,rind).oneMinus()).mul(weathering)
      const ash=color.mul(vec3(.74,1.23,1.53)).add(vec3(.079,.094,.107))
      color=mix(color,ash,veil).mul(rim.mul(-.17).add(1))
      const line=level.sub(band.mul(.18)).add(medium.r.sub(.5).mul(.021))
      const seam=smoothstep(.016,.047,line.sub(ledge?.41:1.021).abs()).oneMinus().mul(patch)
      color=mix(color,color.mul(vec3(1.39,1.71,1.94)),seam)
      bump=bump.add(vec3(-.085,1,.04).mul(relief).mul(strata).mul(.93))
    }
    if(elbe) {
      // Grey-black case hardening survives on exposed noses. Breaches
      // reveal a chalky, more porous interior with small rusty margins.
      const ledges=formation!=='alcove'
      const mature=age.mul(1.18).clamp(0,1)
      const cliffFace=smoothstep(.22,.85,stoneNormal.y.abs()).oneMinus()
      const drift=medium.r.sub(.5).mul(.093).add(small.r.sub(.5).mul(.041))
      const h=y.add(drift).add(large.g.sub(.5).mul(.11))
      const throat=ledges?h:h.sub(p.x.mul(.82)).add(p.x.mul(p.x).mul(.119)).sub(1.19)
      const channel=smoothstep(.017,.197,throat.sub(1.35).abs()).oneMinus()
      const recess=ledges?smoothstep(.018,.138,h.sub(1.03).abs()).oneMinus()
        .max(smoothstep(.035,.197,h.sub(.598).abs()).oneMinus()):float(0)
      const roughPatch=medium.g.mul(.47).add(small.r.mul(.26)).add(small.g.mul(.27))
      const breakUp=roughPatch.sub(.5).mul(.43).add(pores.mul(.107)).sub(freshRim.mul(.067))
      // The dry left cheek sheds its dark rind in scales. In the
      // sheltered interior iron stains the exposed sand and the breaks
      // in the crust. All masks follow the stone through a rigid move.
      const cheek=ledges?float(0):smoothstep(-1.18,-.21,p.x.add(drift.mul(1.8))).oneMinus()
        .mul(smoothstep(.36,1.93,h)).mul(smoothstep(.26,.86,p.z))
      const sheltered=ledges?float(0):smoothstep(.15,.98,p.z).oneMinus()
        .mul(smoothstep(.31,.9,h)).mul(smoothstep(2.17,2.88,h).oneMinus())
      const capRock=ledges?float(0):smoothstep(-.46,1.05,p.x.add(drift))
        .mul(smoothstep(1.21,2.95,h)).mul(sheltered.oneMinus())
      const soot=film.mul(.39).add(large.r.mul(.32)).add(medium.r.mul(.29))
        .add(seep.mul(.141)).add(channel.mul(ledges?.247:.176)).add(recess.mul(.094))
        .add(smoothstep(-.73,.02,stoneNormal.y).oneMinus().mul(.086))
        .sub(cheek.mul(.284)).sub(sheltered.mul(.09)).add(capRock.mul(.242))
        .add(breakUp).add(ledges?-.009:.019)
      const skin=smoothstep(.474,.625,soot).mul(mature)
      const dark=vec3(.187,.211,.251).mul(variation.mul(.54).add(.731))
      const shell=vec3(.855,.923,.945).mul(medium.r.mul(.38).add(.81))
      const bare=vec3(1.46,1.36,1.17)
      const worn=mix(bare,mix(shell,dark,skin),mature)
      const bleach=smoothstep(.562,.71,medium.r.mul(.42).add(large.g.mul(.36))
        .add(small.r.mul(.22)).add(breakUp).add(visibility.mul(.101))
        .add(ledges?smoothstep(.056,.2,h.sub(1.25).abs()).oneMinus().mul(.18):cheek.mul(.065)))
        .mul(skin.mul(-.91).add(1)).mul(mature)
      const rust=smoothstep(.418,.587,medium.g.mul(.78).add(large.r.mul(.22)).add(pores.mul(.14)))
        .mul(smoothstep(.014,.128,h.sub(.704).abs()).oneMinus().mul(ledges?.66:.03)
          .max(seep.mul(.78)).max(sheltered.mul(.38))).mul(mature)
      const quartz=smoothstep(.62,.85,small.b.add(spalls.mul(.145))).mul(bleach.add(.19))
      const record=weatherAt(vec2(p.x.add(p.z.mul(.67)).mul(.27),h.mul(.526))).a
      const bedding=record.sub(.5).mul(ledges?.7:.35).mul(cliffFace)
      const speckle=small.b.sub(.49).mul(.86).add(small.g.sub(.5).mul(.33))
      const cap=ledges?float(0):smoothstep(2.4,3.5,h).mul(smoothstep(-1.38,.67,p.x).oneMinus())
      const foot=ledges?smoothstep(.03,1.17,h).oneMinus().mul(.39):
        smoothstep(.33,1.04,h).oneMinus().mul(smoothstep(1.15,1.8,p.z)).mul(.46)
      const crownWash=mix(vec3(1),vec3(1.47,1.19,.876),cap.max(cheek.mul(.54)).max(sheltered.mul(.71)).mul(mature))
      color=color.mul(mix(worn,vec3(1.63,1.81,1.93),bleach.max(foot))).mul(crownWash)
        .mul(mix(vec3(1),vec3(1.31,.685,.307),rust))
        .mul(quartz.mul(.71).add(1)).mul(bedding.add(1)).mul(speckle.add(1))
      // Alpha stores the broken perimeter in the same mip chain as
      // height and slope. This keeps small chips from flashing at distance.
      const flaking=smoothstep(.322,.635,roughPatch.add(cheek.mul(.22)).add(sheltered.mul(.18)))
        .mul(mature)
      const rim=freshRim.mul(flaking).mul(smoothstep(.417,.676,small.r.add(pores.mul(.21))))
      color=mix(color,color.mul(vec3(1.34,1.3,1.17)).add(vec3(.031,.024,.016)),rim)
      color=color.mul(pocket.mul(flaking).mul(-.325).add(1))
      const ironFront=smoothstep(.423,.535,roughPatch.add(pocket.mul(.175)))
        .mul(smoothstep(.488,.573,soot).oneMinus()).mul(1.12).clamp(0,1)
        .mul(mature).mul(seep.max(sheltered.mul(.48)).max(recess.mul(.37)))
      color=mix(color,color.mul(vec3(1.62,1.013,.762)),ironFront)
      poresNormal=poresNormal.mul(flaking.mul(.63).add(.86))
      // Short, crumbling shelves at the fine interbeds. Only the
      // sandstone face carries the stain and its shallow relief.
      if(ledges){
        const shoulder=y.add(p.x.mul(2.07).sin().mul(.024)).add(drift.mul(.34))
        const beds=shoulder.mul(13.13).add(shoulder.mul(12.1).sin().mul(.38)).add(medium.r.mul(.29)).fract()
        const groove=smoothstep(.175,.34,beds).mul(smoothstep(.34,.63,beds).oneMinus())
          .mul(cliffFace).mul(mature).mul(smoothstep(.34,.59,roughPatch))
        color=color.mul(vec3(.354,.39,.455).mul(groove).oneMinus())
        bump=bump.add(vec3(-.045,1,.023).mul(groove).mul(.42))
      }
      rough=rough.add(.123).sub(skin.mul(.076))
      bump=bump.add(vec3(-.045,1,.023).mul(bedding).mul(.86))
        .add(vec3(small.g,small.b,small.r).sub(.5).mul(.39))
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
    const source=variation.mul(.73).add(exposure.mul(.194)).add(visibility.oneMinus().mul(.071))
      .add(bank.mul(elbe?.064:.235)).add(large.g.sub(.5).mul(.31)).add(seep.mul(.045))
    const eroded=source.add(pores.mul(.1)).add(small.g.sub(.5).mul(.26))
    matte=smoothstep(elbe?.613:.598,elbe?.754:.708,eroded).mul(moss).mul(wet.oneMinus()).mul(age.mul(1.23).min(1))
    crust=smoothstep(.645,.736,medium.r.mul(.33).add(small.r.mul(.34)).add(large.g.mul(.33)).add(pores.mul(.17))).mul(moss).mul(wet.oneMinus()).mul(age)
    const lichen=(elbe?vec3(.225,.227,.157):vec3(.44,.411,.283)).mul(small.g.mul(1.2).add(.47))
    color=mix(color,lichen,crust.mul(.43))
    const mossColor=mix(elbe?vec3(.018,.021,.009):vec3(.008,.015,.003),
      elbe?vec3(.115,.139,.058):vec3(.089,.136,.021),smoothstep(.24,.81,small.g.add(pores.mul(.44))))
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
  mat.colorNode=color.mul(elbe?visibility.mul(.364).add(.758):visibility.mul(.202).add(.84))
  if(occlusion)mat.aoNode=visibility.mul(.64).add(.36)
  mat.roughnessNode=rough.clamp(.18,1)
  const diagnostic={moisture:wet,lichen:crust,moss:matte,roughness:rough,accessibility:visibility,grain:variation,joints:fissure.add(seep.mul(.4))}
  if(diagnostic[debug]) mat.outputNode=vec4(vec3(diagnostic[debug]),1)
  mat.roughness=lithologies[rock].roughness
  if(normalSamples||erosion||weather) {
    let detail=poresNormal.mul(exposed.mul(1.13)).add(bump)
    if(normalSamples){
      const [x,y,z]=normalSamples.map(t=>t.xy.mul(2).sub(1).mul(strength))
      detail=detail.add(blend(vec3(0,x.y,x.x),vec3(y.x,0,y.y),vec3(z.x,z.y,0)).mul(exposed.mul(elbe?-.22:-.65).add(1)))
    }
    const perturb=sourceCoordinates?rotate(detail,stoneFrame,worldFrame):detail
    const tangent=perturb.sub(n.mul(perturb.dot(n)))
    const shaded=n.add(tangent.mul(matte.mul(-.5).add(1)))
    mat.normalNode=cameraViewMatrix.transformDirection(shaded.normalize())
  }
  return mat
}

import { compile, Corridor, outcrop, visibleIndices, elbeBed, sandstonePores, type Input } from 'geolojs'
import { mesh,gravelTexture,gravelCoverage,gravelMaps } from 'geolojs/three'
import { stoneMaterial, weatherTexture, laminaTexture, sandstonePoreTexture } from 'geolojs/webgpu'
import { GeologyWorker } from 'geolojs/client'
const plan:Input={revision:1,sections:[{id:'bank',line:[[0,0],[4,2]],width:1,kind:'chip'}]}
const result=compile(plan)
gravelMaps(result.fines,{resolution:128})
gravelCoverage(result.fines,{origin:[0,0],span:[2,4],resolution:[128,256]}).dispose()
const wall=outcrop({detach:{id:'plate',source:[-1.72,1.48,.61],size:[1.67,.33,3.18],x:1,z:2}})
outcrop({profile:'game',form:'pillar',lod:'mid',reduction:'quadric'})
outcrop({rock:'gohrisch',profile:'game',form:'alcove',lod:'near'})
const height:number=elbeBed(1,2,3)
const pores:Uint8Array=sandstonePores(256)
stoneMaterial('gohrisch',{formation:'alcove',erosion:{normalHeight:sandstonePoreTexture(),tile:.72}})
if (wall.detached) wall.detached.wallSeam.forEach(i=>wall.positions[i*3])
new Corridor().update(plan)
const material=stoneMaterial('sandstone',{map:gravelTexture(result.fines),laminae:laminaTexture(512),formation:'pillar'})
const packed=gravelTexture(result.fines)
stoneMaterial('granite',{normalRoughness:packed,erosion:{normalHeight:packed}})
stoneMaterial('granite',{normalMap:packed,roughnessMap:packed,erosion:{heightMap:packed,normalMap:packed}})
if(plan.terrain)for(const cell of result.cells)mesh({...cell,...visibleIndices(cell,plan.terrain)},material)
for(const batch of result.cells)mesh(batch,material)
new GeologyWorker().build(plan).then(result=>result?.metrics.triangles)
const detail=compile({pieces:[{id:'bench',source:[1,2.4,.7],segments:16,detailCap:'mid'}],
  cliff:{form:'shelf',targetTriangles:30000},joints:true,occlusion:{groundY:0,radius:1}})
for (const cell of detail.cells) {
  const weather=weatherTexture(64)
  mesh(cell,stoneMaterial(cell.material,{weather,joints:!!cell.joints,sourceCoordinates:!!cell.rockPositions,occlusion:!!cell.visibility}))
}

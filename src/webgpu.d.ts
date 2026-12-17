import type {MeshStandardNodeMaterial,Texture} from 'three/webgpu'
import type {Rock} from './index.js'
export function weatherTexture(size?:number,seed?:number):Texture
export interface StoneMaterialOptions {
  map?:Texture
  normalMap?:Texture
  roughnessMap?:Texture
  tile?:number
  strength?:number
  weather?:Texture
  erosion?:{heightMap:Texture;normalMap:Texture;tile?:number;strength?:number;stochastic?:boolean}|null
  waterline?:number|null
  moss?:number
  occlusion?:boolean
  joints?:boolean
  sourceCoordinates?:boolean
  debug?:'moisture'|'moss'|'lichen'|'roughness'|'grain'|'accessibility'|'joints'
}
export function stoneMaterial(rock:Rock,options?:StoneMaterialOptions):MeshStandardNodeMaterial

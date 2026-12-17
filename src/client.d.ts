import type {Input,Result} from './index.js'
export class RefinementWorker {
  constructor(factory?:()=>Worker)
  cancel():void
  build(input:unknown):Promise<unknown>
}
export class GeologyWorker extends RefinementWorker {
  revision:number
  build(input:Input):Promise<Result|null>
}

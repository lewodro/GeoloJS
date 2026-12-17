import {RefinementWorker} from './refinement-worker.js'
export {RefinementWorker}
export class GeologyWorker extends RefinementWorker {
  constructor(factory=()=>new Worker(new URL('./worker.js',import.meta.url),{type:'module'})) {
    super(factory)
    this.revision=-Infinity
  }
  build(input={}) {
    const revision=input.revision??0
    if(!Number.isSafeInteger(revision))return Promise.reject(new TypeError('Revision must be an integer'))
    if(revision<this.revision) return Promise.resolve(null)
    this.revision=revision
    return super.build(input)
  }
}

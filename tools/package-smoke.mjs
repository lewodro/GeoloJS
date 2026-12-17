import {execFileSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,rmSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'

// Pack through npm's own JS entrypoint, including on Windows.
const root=resolve('output')
mkdirSync(root,{recursive:true})
const [pkg]=JSON.parse(execFileSync(process.execPath,[process.env.npm_execpath,'pack','--json','--pack-destination',root],{encoding:'utf8'}))
assert.ok(pkg.files.every(f=>f.path.startsWith('src/')||['LICENSE','README.md','package.json','THIRD_PARTY.md'].includes(f.path)))
const dir=mkdtempSync(join(root,'audit-'))
try {
  execFileSync('tar',['-xzf',join(root,pkg.filename),'-C',dir])
  const base=join(dir,'package')
  const metadata=JSON.parse(readFileSync(join(base,'package.json'),'utf8'))
  assert.ok(!metadata.dependencies)
  for(const path of Object.values(metadata.exports))if(!path.includes('*'))readFileSync(join(base,path))
  const hooks=registerHooks({resolve(specifier,context,next) {
    if(specifier==='three'||specifier.startsWith('three/'))throw Error('Renderer dependency in core')
    return next(specifier,context)
  }})
  const {compile}=await import(pathToFileURL(join(base,metadata.main)))
  assert.equal(compile({pieces:[{id:'sample'}]}).metrics.triangles,320)
  hooks.deregister()
  console.log('PASS',pkg.filename,pkg.size,'packed bytes,',pkg.files.length,'files, standalone CPU import')
} finally {
  rmSync(dir,{recursive:true,force:true})
}

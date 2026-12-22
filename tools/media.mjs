// node tools/media.mjs   Captures the README gallery from a fresh build.
import {spawnSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {preview} from 'vite'
const list={}
for(const [kind,forms] of Object.entries({basalt:['organ','rosette','causeway'],concretion:['split','trovant'],hoodoo:['spires','goblins','chimneys','mushroom'],tsingy:['corridor','maze','blade']}))
  for(const form of forms)list[form]='kind='+kind+'&variant='+form
Object.assign(list,{creek:'environment=woodland',section:'view=cut',gohrisch:'rock=gohrisch&environment=woodland',granite:'rock=granite&environment=woodland'})
const only=process.argv.slice(2),work='output/media',server=await preview({preview:{host:'127.0.0.1',port:0,open:false},logLevel:'error'})
mkdirSync(work,{recursive:true})
const browser=await chromium.launch({channel:'chromium',args:['--enable-unsafe-webgpu']})
const page=await browser.newPage({viewport:{width:1200,height:720}})
for(const [name,query] of Object.entries(list)) {
  if(only.length&&!only.includes(name))continue
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?qa&clean&'+query)
  await page.waitForSelector('canvas[data-ready]',{timeout:60000})
  // A little closer than the demo, which leaves room for its controls.
  await page.evaluate(k=>{const {camera,controls,invalidate}=study;camera.position.sub(controls.target).multiplyScalar(k).add(controls.target);controls.update();invalidate()},query.startsWith('kind')?.84:.93)
  await page.waitForTimeout(500)
  await page.screenshot({path:work+'/'+name+'.png'})
  spawnSync('ffmpeg',['-v','error','-y','-i',work+'/'+name+'.png','-vf','scale=960:-2:flags=lanczos','-c:v','libwebp','-quality','84','docs/media/'+name+'.webp'],{stdio:'inherit'})
  console.log(name)
}
process.exit()

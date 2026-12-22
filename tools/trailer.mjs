// Films public/GeoloJS-Launch.mp4 from the demo. Needs ffmpeg on the path.
// node tools/trailer.mjs                 the film, 1920x1080 at 60 frames
// node tools/trailer.mjs sheet [shots]   four pictures of each shot
// node tools/trailer.mjs shots a,b       film only these shots again
// node tools/trailer.mjs join            sound and encoding from kept frames
import {spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,readdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {fps,frames,seconds,shots} from './story.mjs'

const [mode='all',names]=process.argv.slice(2),only=names?.split(','),sheet=mode==='sheet'
const work='output/'+(sheet?'film-sheet':'film'),size=sheet?{width:960,height:540}:{width:1920,height:1080}
mkdirSync(work,{recursive:true})
const ff=args=>{if(spawnSync('ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-y',...args],{stdio:'inherit'}).status)throw Error('ffmpeg failed')}
if(mode!=='join') {
  const server=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null},optimizeDeps:{include:['three/webgpu','three/tsl','three/addons/controls/OrbitControls.js']}})
  await server.listen()
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/?qa&clean&kind=hoodoo&variant=mushroom&lod=far'
  const queue=shots.filter(s=>!only||only.includes(s.name)).sort((a,b)=>b.frames-a.frames)
  let failed=false
  await Promise.all(Array.from({length:Math.min(queue.length,Number(process.env.LANES)||2)},async()=>{
    const browser=await chromium.launch({channel:'chromium',args:['--enable-unsafe-webgpu']})
    const page=await browser.newPage({viewport:size})
    page.on('pageerror',e=>{failed=true;console.error(e.message)})
    page.on('console',m=>{if(m.type()==='error'){failed=true;console.error(m.text().slice(0,900))}})
    await page.goto(url)
    await page.waitForSelector('canvas[data-ready]',{timeout:60000})
    await page.evaluate(async()=>{window.film=await import('/tools/film.js')})
    for(let s;s=queue.shift();) {
      const t=Date.now(),picks=[.1,.38,.68,.95].map(k=>Math.round(k*(s.frames-1)))
      try {
        // Shadows and mipmaps of a new scene settle after its first picture.
        await page.evaluate(([n,m])=>window.film.draw(n,0,m),[s.name,s.frames])
        await page.screenshot({type:'jpeg'})
        for(let f=0;f<s.frames;f++) {
          if(sheet&&!picks.includes(f))continue
          await page.evaluate(([n,f,m])=>window.film.draw(n,f,m),[s.name,f,s.frames])
          await page.screenshot({path:work+'/'+(sheet?s.name+'-'+picks.indexOf(f):String(s.from+f).padStart(5,'0'))+'.jpg',type:'jpeg',quality:sheet?88:97})
        }
        console.log(s.name,s.frames,((Date.now()-t)/1000).toFixed(1)+' s')
      }catch(e){failed=true;console.error(s.name,e.message.slice(0,500))}
    }
    browser.close().catch(()=>{})
  }))
  if(sheet)for(const s of shots)if((!only||only.includes(s.name))&&existsSync(work+'/'+s.name+'-3.jpg'))
    ff(['-i',work+'/'+s.name+'-%d.jpg','-vf','tile=2x2','-frames:v','1','-q:v','3',work+'/sheet-'+s.name+'.jpg'])
  if(failed)process.exit(1)
}
if(mode==='all'||mode==='join') {
  const kept=readdirSync(work).filter(f=>/^\d{5}\.jpg$/.test(f)&&+f.slice(0,5)<frames).length
  if(kept!==frames)throw Error('Expected '+frames+' frames, found '+kept)
  if(spawnSync(process.execPath,['tools/score.mjs','output/score.wav'],{stdio:'inherit'}).status)throw Error('No sound')
  ff(['-framerate',String(fps),'-i',work+'/%05d.jpg','-i','output/score.wav','-t',String(seconds),'-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-c:v','libx264','-preset','slow','-crf','21','-maxrate','8M','-bufsize','16M','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:a','aac','-b:a','224k','-movflags','+faststart','-metadata','title=GeoloJS','public/GeoloJS-Launch.mp4'])
}
process.exit()

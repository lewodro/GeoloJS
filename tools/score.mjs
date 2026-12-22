// node tools/score.mjs [out.wav]
// Synthesizes the sound of the launch film: struck stone, drums, rain and
// rumble. No samples.
import {writeFileSync} from 'node:fs'
import {beats,cue} from './story.mjs'
const SR=48000,B=SR/2,N=Math.ceil((beats+2)*B),TAU=Math.PI*2
const L=new Float32Array(N),R=new Float32Array(N),HL=new Float32Array(N),HR=new Float32Array(N),duck=new Float32Array(N).fill(1)
let seed=11
const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1}
const hz=n=>440*2**((n-69)/12)
// Add a voice at a beat. `room` is the share sent to the hall.
function put(at,sec,gain,pan,room,voice,ducked=false) {
  const s=Math.round(at*B),n=Math.min(Math.round(sec*SR),N-s),l=gain*Math.cos((pan+1)*Math.PI/4),r=gain*Math.sin((pan+1)*Math.PI/4)
  for(let i=0;i<n;i++) {
    const k=s+i,x=voice(i/SR)*Math.min(1,(n-i)/400)
    if(k<0)continue
    const y=ducked?x*duck[k]:x
    L[k]+=y*l;R[k]+=y*r;HL[k]+=y*l*room;HR[k]+=y*r*room
  }
}
const band=(f,q)=>{let a=0,b=0;return(x,g=f)=>{const w=2*Math.sin(Math.PI*Math.min(g,10500)/SR);a+=w*b;b+=w*(x-a-q*b);return b}}
const fade=(t,sec,a,b)=>Math.min(1,t/a)*Math.min(1,Math.max(0,sec-t)/b)

function kick(at,g=1) {
  let p=0
  put(at,.5,1.15*g,0,.04,t=>{p+=TAU*(43+165*Math.exp(-t*36))/SR;return Math.tanh(1.9*Math.sin(p)*Math.exp(-t*7.5))+.22*rnd()*Math.exp(-t*380)})
  const s=Math.round(at*B)
  for(let i=0;i<SR*.28&&s+i<N;i++)duck[s+i]=Math.min(duck[s+i],.34+.66*(i/(SR*.28))**.7)
}
function drum(at,g=1,f=74,pan=0) {
  let p=0;const n=band(f*7,.6)
  put(at,.7,.8*g,pan,.32,t=>{p+=TAU*f*(1+.55*Math.exp(-t*30))/SR;return Math.tanh(1.5*(Math.sin(p)+.4*Math.sin(1.59*p))*Math.exp(-t*7))+n(rnd())*.8*Math.exp(-t*34)})
}
// Two stones knocked together, and a slab that lands.
const knock=(at,g=1,f=1700,pan=0)=>{const n=band(f,.16),m=band(f*2.3,.2);put(at,.14,.95*g,pan,.22,t=>{const x=rnd()*Math.exp(-t*170);return n(x)*1.5+m(x)*.9})}
const shaker=(at,g=1,pan=.3)=>{const n=band(7800,.9);put(at,.07,.2*g,pan,.06,t=>n(rnd())*Math.exp(-t*68)*Math.min(1,t*500))}
function boom(at,g=1) {
  let p=0;const n=band(130,.7)
  put(at,3,.95*g,0,.4,t=>{p+=TAU*(30+68*Math.exp(-t*8))/SR;return Math.tanh(1.7*Math.sin(p))*Math.exp(-t*1.6)+n(rnd())*1.3*Math.exp(-t*3.2)})
}
function crackle(at,sec,g=1,rate=60) {
  for(let t=0;t<sec;t+=(.35+Math.abs(rnd()))/rate)knock(at+t*2,g*(.25+.75*Math.abs(rnd())),1100+2400*Math.abs(rnd()),rnd()*.8)
}
const grind=(at,sec,g=1)=>{const n=band(340,.5),m=band(1500,.6);let s=0;put(at,sec,.75*g,-.15,.25,t=>{s+=(Math.abs(rnd())-s)*.004;const x=rnd()*(s>.5?1.5:.5);return(n(x)*1.1+m(x)*.32)*fade(t,sec,.04,.06)})}
const sweep=(at,sec,from,to,g=1)=>{const n=band(from,.4);put(at,sec,.4*g,0,.3,t=>{const k=t/sec;return n(rnd(),from*(to/from)**k)*k*k})}
const wind=(at,sec,g=1)=>{const n=band(500,.3);put(at,sec,.2*g,.1,.35,t=>n(rnd(),420+260*Math.sin(t*2.7)+140*Math.sin(t*7))*fade(t,sec,.3,.4))}
const rumble=(at,sec,g=1)=>{const n=band(62,.5),m=band(190,.8);put(at,sec,1.5*g,0,.2,t=>(n(rnd())+m(rnd())*.35)*fade(t,sec,.05,.5))}
const water=(at,sec,g=1)=>{const n=band(900,.5),m=band(2600,.7);put(at,sec,.12*g,.2,.2,t=>(n(rnd(),800+300*Math.sin(t*9)*Math.sin(t*3.1))+m(rnd())*.5)*fade(t,sec,.25,.4))}
function rainfall(at,sec,g=1) {
  const n=band(5200,1.1);put(at,sec,.12*g,0,.12,t=>n(rnd())*fade(t,sec,.3,.4))
  for(let t=.1;t<sec-.1;t+=.03+.05*Math.abs(rnd()))put(at+t*2,.03,.1*g*Math.abs(rnd()),rnd(),.3,u=>Math.sin(TAU*(1800+1500*Math.exp(-u*90))*u)*Math.exp(-u*160))
}
// Lithophone. Overtones of a free bar, dry and short like slate.
const stone=(at,note,g=1,pan=0,ring=1)=>{
  const f=hz(note)
  put(at,1.5*ring,.38*g,pan,.42,t=>Math.sin(TAU*f*t)*Math.exp(-t*4.2/ring)+.42*Math.sin(TAU*f*2.756*t)*Math.exp(-t*11/ring)+.17*Math.sin(TAU*f*5.404*t)*Math.exp(-t*24)+.3*rnd()*Math.exp(-t*650))
}
const bass=(at,note,long,g=1)=>{const f=hz(note),sec=long/2;let p=0,low=0;put(at,sec,.33*g,0,0,t=>{p=(p+f/SR)%1;low+=(p*2-1-low)*(.018+.11*Math.exp(-t*10));return Math.tanh(low*2.4+.75*Math.sin(TAU*p))*fade(t,sec,.005,.03)},true)}
function pad(at,long,notes,g=1,open=.045) {
  const sec=long/2+.35
  for(const [i,note] of notes.entries())for(const d of [-1,1]) {
    const f=hz(note)*(1+d*.0024);let p=(i*.37+d*.2+1)%1,a=0,b=0
    put(at,sec,.058*g,d*.7,.3,t=>{p=(p+f/SR)%1;a+=(p*2-1-a)*open;b+=(a-b)*open*1.6;return b*fade(t,sec,.09,.35)},true)
  }
}
const chord={Dm:[38,57,62,65],Bb:[34,58,62,65],F:[41,57,60,65],C:[36,55,60,64],Gm:[43,58,62,67],A:[33,57,61,64],D:[38,57,62,66]}
const tune={Dm:[74,69,77,74],Bb:[74,70,77,74],F:[72,69,77,72],C:[72,67,76,72],Gm:[74,70,79,74],A:[73,69,76,73],D:[74,69,78,74]}
// One bar of the engine: four on the floor, stone on two and four.
function drive(from,to,{g=1,busy=true}={}) {
  for(let b=from;b<to-.01;b++) {
    kick(b,g);if(Math.round(b-from)%2){knock(b,1.15*g,1350);knock(b+.015,.8*g,2300,.2);drum(b,.4*g,118,-.2)}
    if(busy)for(const k of [0,.25,.5,.75])shaker(b+k,k===.5?1:.45,.4-k*.9)
    if(busy){drum(b+.75,.33*g,92,.45);if(Math.round(b-from)%2===0)drum(b+.5,.26*g,110,-.5)}
  }
}
function song(from,to,name,{g=1,melody=1,up=0,open=.05}={}) {
  const [r,...notes]=chord[name]
  pad(from,to-from,notes,1.15*g,open)
  for(let b=from;b<to-.01;b+=.5)bass(b,r+((b-from)*2%4===3?12:0),.47,g)
  if(melody)for(let k=0;k<(to-from)*2;k++)stone(from+k*.5,tune[name][k%4]+up+(k%8===6?5:0),.8*melody,k%2?.4:-.4)
}

// Cold open. The first sound falls on the first frame.
{const a=cue('erupt')
  boom(a,1.15);rumble(a,2.3,1);crackle(a,.95,.55,38);kick(a,1.2);[.5,1,1.25,1.5,1.75].forEach((k,i)=>drum(a+k,.7+.1*i,66+9*i,i%2?.4:-.4))
  boom(a+2,1);drive(a+2,a+4);song(a+2,a+4,'Dm',{melody:1})}
{const a=cue('crack');drive(a,a+2);song(a,a+2,'Bb');crackle(a,.7,1,26);knock(a,1.8,900)}
{const a=cue('wear');drive(a,a+2);song(a,a+2,'F');wind(a,1,1.6)}
{const a=cue('split')
  kick(a);grind(a,.42,1.25);boom(a,.6);song(a,a+1.6,'C',{melody:0});drum(a+1,.8,70);sweep(a+1,.5,300,5200,1)
  boom(a+2.02,1.3);kick(a+2.02,1.2);knock(a+2.02,2.2,760);knock(a+2.04,1.5,1500,.2);drum(a+2.5,.6,82,.4);drum(a+2.75,.7,96,-.4)}
{const a=cue('seeds');[62,65,69,74,77,81].forEach((n,k)=>{kick(a+k*.5,.9);knock(a+k*.5,1.2,1200+260*k,k%2?.4:-.4);stone(a+k*.5,n,1.3,k%2?.3:-.3);stone(a+k*.5,n+12,.5);bass(a+k*.5,33+k%2*12,.4)});pad(a,3,[57,61,64],1.2,.07);sweep(a+1,1,400,8000,.8)}
// Rewind: the tape runs backwards into a short silence.
{const a=cue('rewind');let p=0;put(a,.92,.17,0,.25,t=>{p+=(1500*Math.exp(-t*2.6)+70)/SR;return Math.sin(TAU*p+2.2*Math.sin(TAU*p*.5))*(.4+.6*(Math.sin(TAU*(26-20*t)*t)>0))});sweep(a,.8,7000,180,1.1);crackle(a,.7,.5,30)}
// The journey begins nearly empty and gains a layer in each place.
{const a=cue('tsingy');boom(a,1.1);rainfall(a,2.1,1);rumble(a,1.2,.6);pad(a,4,[50,57,62],1.4,.03);[0,1.5,2,3.5].forEach(k=>drum(a+k,.9,62));[[0,74],[.75,69],[1.5,77],[2,76],[2.75,72],[3.25,69]].forEach(([k,n],i)=>stone(a+k,n,1.25,i%2?.4:-.4,1.6))}
{const a=cue('elbe');drum(a,1,62);for(let k=0;k<3;k++){kick(a+k,.8);for(const u of [.5,.75])shaker(a+k+u,.7)}song(a,a+3,'Bb',{melody:.8,g:.85,open:.035});for(const k of [.25,1.25,2.25])knock(a+k,.6,2600,.5)}
{const a=cue('causeway');boom(a,1.3);rumble(a,1.7,1.15);const n=band(4300,1);put(a+.5,1.5,.15,.2,.2,t=>n(rnd())*fade(t,1.5,.2,.8));drive(a,a+4,{busy:false});song(a,a+4,'Gm',{melody:.85});crackle(a+.2,1.1,.4,24)}
{const a=cue('spires');drive(a,a+4);song(a,a+2,'Dm',{up:0});song(a+2,a+4,'F',{up:0});wind(a,2,1);for(let k=0;k<4;k++)stone(a+k,[81,79,77,76][k],.6,.6)}
{const a=cue('trovants');drive(a,a+3);song(a,a+3,'C',{melody:.7});for(const [i,k] of [.25,.9,1.5,2.1].entries()){let p=0;put(a+k,.3,.4,i%2?.3:-.3,.25,t=>{p+=TAU*(120+40*i+260*t)/SR;return Math.sin(p)*Math.exp(-t*11)})}}
// Today: the drums leave, the stream remains.
{const a=cue('creek');water(a,2.6,2);pad(a,3,[58,62,65,69],1.4,.04);pad(a+3,2,[57,61,64,67],1.4,.05);bass(a,34,2.8,.7);bass(a+3,33,1.9,.8);[[0,77],[.5,74],[1,70],[1.5,74],[2,81],[2.75,79],[3,76],[3.5,73],[4,69]].forEach(([k,n],i)=>stone(a+k,n,1.1,i%2?.4:-.4,1.7));knock(a+.06,1,700);sweep(a+3,1,300,8000,1);[4,4.25,4.5,4.75].forEach((k,i)=>drum(a+k,.6+.15*i,70+12*i,i%2?.4:-.4))}
{const a=cue('walk');boom(a,1.1);drive(a,a+4);song(a,a+2,'Dm');song(a+2,a+4,'Bb');[79,82,86].forEach((n,i)=>stone(a+1.6+i*.09,n,.8,.2*i))}
{const a=cue('tiers');[0,1,2].forEach(k=>{kick(a+k,1.1);knock(a+k,1.7,1900-420*k);stone(a+k,[81,74,69][k],1.4);drum(a+k+.5,.5,96-14*k,.3);drum(a+k+.75,.6,84-12*k,-.3)});pad(a,3,[60,65,69],1.2,.06);for(let b=0;b<3;b+=.5)bass(a+b,41,.45)}
{const a=cue('code');for(let k=0;k<26;k++)knock(a+k*.056+rnd()*.012,.3,3300+600*rnd(),rnd()*.4);pad(a,1.5,[55,60,64],1,.035);sweep(a+.7,.4,400,6000,.6)
  boom(a+1.5,1);rumble(a+1.5,1,.6);drive(a+1.5,a+3.5);song(a+1.5,a+3.5,'C');knock(a+3.6,1,3000);boom(a+3.75,1);song(a+3.75,a+6,'A',{melody:1.1,open:.08});drive(a+4,a+6);for(let k=0;k<8;k++)drum(a+5+k*.125,.3+.07*k,70+8*k,k%2?.5:-.5);sweep(a+4.4,.8,400,9000,1)}
{const a=cue('pack');boom(a,1.5);kick(a,1.3);rumble(a,1.4,.6);pad(a,8.4,[50,57,62,66,69],1.9,.055);bass(a,38,7,.8);[[0,74],[.5,78],[1,81],[1.5,86],[2.5,81],[3,85],[3.5,86],[5,78],[5.5,81],[6,86]].forEach(([k,n],i)=>stone(a+k,n,1.25-.05*i,i%2?.4:-.4,2.2));for(const k of [2,4])drum(a+k,.8,58);knock(a+3,1.4,900);knock(a+8.2,.9,1500,.2);knock(a+8.45,.6,1800,.4)}

// Hall: damped combs and two diffusers per side.
function hall(x,shift) {
  const out=new Float32Array(N)
  for(const d of [1557,1617,1491,1422,1277,1356,1188,1116]) {
    const buf=new Float32Array(d+shift);let p=0,low=0
    for(let i=0;i<N;i++){const y=buf[p];low=y*.7+low*.3;buf[p]=x[i]+low*.855;if(++p===buf.length)p=0;out[i]+=y*.11}
  }
  for(const d of [556,225]) {
    const buf=new Float32Array(d+shift);let p=0
    for(let i=0;i<N;i++){const y=buf[p],z=out[i];buf[p]=z+y*.5;out[i]=y-z*.5;if(++p===buf.length)p=0}
  }
  return out
}
const wl=hall(HL,0),wr=hall(HR,23),gaps=[cue('tsingy'),cue('pack')]
let peak=0
for(let i=0;i<N;i++) {
  const b=i/B;let k=Math.min(1,Math.max(0,(beats-b)/1.4))
  for(const g of gaps)if(b>g-.16&&b<g)k*=Math.max(.02,1-(b-g+.16)*20)
  L[i]=Math.tanh((L[i]+wl[i]*.8)*.6)*k;R[i]=Math.tanh((R[i]+wr[i]*.8)*.6)*k
  peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]))
}
const len=Math.round(beats*B),data=Buffer.alloc(44+len*4),file=process.argv[2]??'output/score.wav'
data.write('RIFF',0);data.writeUInt32LE(36+len*4,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(2,22)
data.writeUInt32LE(SR,24);data.writeUInt32LE(SR*4,28);data.writeUInt16LE(4,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(len*4,40)
for(let i=0;i<len;i++){data.writeInt16LE(Math.round(L[i]/peak*25500),44+i*4);data.writeInt16LE(Math.round(R[i]/peak*25500),46+i*4)}
writeFileSync(file,data);console.log(file,beats/2+' s')

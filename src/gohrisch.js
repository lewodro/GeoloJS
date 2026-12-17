import {elbeBed,stream} from './geology.js'
import {clamp,createRockNoise,smax,smin} from './landscaping-field.js'

const ramp=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)}
const ridge=(x,w)=>1-ramp(0,w,Math.abs(x))

// Different joint sets expose the low bench and the sheltered inner face.
// Aperture, termination and lean persist through the partings in the bed.
function joints(seed,alcove) {
  const rand=stream(seed,'gohrisch','joints')
  const rows=alcove?
    [[-1.42,.09,.16,.031,2.54,.23],[-.51,-.08,-.14,.026,3.55,.29],[1.26,.24,.13,.051,2.76,.39]]:
    [[-2.37,.28,.14,.027,.88,.24],[-.86,-.25,-.17,.067,.18,.69],
      [.73,.14,.065,.039,.41,.42],[1.79,-.26,-.12,.084,.46,.91],[2.65,.17,.13,.02,1.08,.24]]
  return rows.map(([x,strike,lean,gap,toe,depth])=>({
    x:x+.24*(rand()-.5),strike:strike+.18*(rand()-.5),lean:lean+.068*(rand()-.5),
    gap:gap*(.75+.5*rand()),toe:toe+.23*(rand()-.5),depth:depth*(.87+.28*rand())
  }))
}
const across=(x,y,z,j,warp)=>x-j.x+j.strike*(z-.83)+j.lean*(y-1.14)+.071*warp
const warpAt=(noise,x,y,z)=>noise.fbm3(x*1.53+3,y*1.82,z*1.35,2)

export function elbeTraces(positions,seed,form) {
  const planes=joints(seed,form==='alcove')
  const noise=createRockNoise(seed*977+13)
  const out=new Float32Array(2*positions.length/3)
  for(let k=0,v=0;k<positions.length;k+=3,v+=2) {
    const x=positions[k],y=positions[k+1],z=positions[k+2]
    const warp=warpAt(noise,x,y,z)
    let index=0,dist=Infinity
    for(let n=0;n<planes.length;n++) {
      const d=across(x,y,z,planes[n],warp)
      if(Math.abs(d)<Math.abs(dist)){dist=d;index=n}
    }
    const j=planes[index]
    out[v]=index%2?-dist:dist
    out[v+1]=ramp(j.toe-.21,j.toe+.25,y+.11*warp)*ramp(-.25,.25,z)*(.41+5*j.gap)
  }
  return out
}

// Oblique, partly coalescing hollows. The centre coordinate of a pocket
// lies near the former face. A second generation cuts into the exposed
// rear wall. Each record describes an ellipsoid followed by its rise and
// the horizontal drift of its roof.
function recesses(seed,alcove) {
  const random=stream(seed,'gohrisch','recession')
  const main=alcove?[
    [.29,1.42,1.36,.86,.814,.936,.43,.17],
    [.73,1.61,1.14,.523,.764,.692,.11,-.07],
    [-.54,1.18,1.08,.392,.489,.483,.41,.11],
    [-.19,1.16,.57,.154,.401,.38,.16,.29],
    [.31,1.07,.45,.245,.37,.45,-.03,.08],
    [.53,1.39,.47,.136,.325,.31,.15,-.17],
    [.91,1.65,.52,.172,.34,.381,.28,-.04],
    [.43,1.97,.61,.189,.233,.382,-.23,-.06],
    [-.44,1.13,.67,.118,.24,.307,.32,.11],
    [-1.12,.87,.98,.14,.36,.48,.15,.25],
    [-.85,1.22,.93,.153,.249,.36,.39,-.07],
    [-1.41,2.42,1.21,.18,.203,.37,.36,-.16],
    [-1.13,3.07,1.18,.219,.193,.33,-.3,.12],
    [-.53,3.13,1.25,.515,.218,.32,-.27,-.11],
    [.12,3.15,1.26,.413,.18,.402,.42,.03],
    [-.15,3.68,1.44,.68,.145,.284,.1,.03],
    [-1.53,3.22,.89,.206,.177,.394,.2,.11],
    [1.66,1.91,.54,.232,.55,.44,.14,.25],
    [-1.06,1.88,1.19,.137,.233,.289,.24,.163],
    [-1.28,1.29,1.14,.128,.296,.243,.15,.097],
    [-.84,1.49,1.16,.172,.302,.401,.26,.241]
  ]:[
    [-.28,.83,.94,.75,.386,.688,.11,-.25],
    [-.57,.96,.53,.37,.186,.52,-.16,-.06],
    [1.41,.84,1.12,.41,.24,.44,-.18,.19],
    [-2.46,.86,1.14,.23,.12,.34,.01,.1],
    [-1.73,.95,1.16,.26,.12,.35,.17,.11],
    [2.41,.72,1.19,.47,.18,.48,.16,-.05],
    [1.32,.56,1.04,.51,.22,.51,.061,.14],
    [-1.76,.73,1.21,.53,.124,.458,-.06,-.07],
    [-2.26,1.34,1.1,.496,.09,.38,-.04,.06]
  ]
  // Short runs of smaller pits follow the same diagonal as their parent.
  // They fade into the surface, leaving a broken lip between recesses.
  const lips=alcove?[[-1.49,1.74,1.19,.67,7],[.05,2.7,1.22,.47,5],[-1.09,2.89,1.22,.17,6],
    [-1.59,2.72,1.03,.12,3],[.03,1.68,.26,.52,3],[1.09,.88,.83,.65,4]]:
    [[-2.66,.92,1.02,.04,5],[.81,1.07,1.10,-.04,4],[-1.98,.83,1.14,.03,4]]
  for(const [x,y,z,rise,n] of lips)for(let k=0;k<n;k++){
    const u=(k+.4*random())*.167
    const radius=.064+.084*random()
    main.push([x+u,y+u*rise+.17*(random()-.5),z+.146*(random()-.5),
      radius,radius*(.66+random()*.72),.14+random()*.18,rise,.08])
  }
  return main.map(([x,y,z,rx,ry,rz,rise,lean],i)=>{
    const scale=1+(random()-.5)*(i<3?.12:.29)
    return {x:x+.113*(random()-.5),y:y+.114*(random()-.5),z,
      rx:rx*scale,ry:ry*scale,rz:rz*(.93+.14*random()),rise,lean,
      smooth:Math.min(.234,rx*.48),scale:Math.min(rx,ry,rz)*scale}
  })
}

function honeycomb(d,pockets,x,y,z) {
  for(const p of pockets) {
    const dy=y-p.y-(x-p.x)*p.rise
    if(Math.abs(dy)>p.ry+.42)continue
    const u=(x-p.x-dy*p.lean)/p.rx,v=dy/p.ry,w=(z-p.z)/p.rz
    const r=u*u+v*v+w*w
    // At two radii the pocket can no longer reach the zero surface,
    // even accounting for the rounding width of the junction.
    if(r>4)continue
    const hollow=(1-Math.sqrt(r))*p.scale
    d=smax(d,hollow,p.smooth)
  }
  return d
}

export function gohrischField(seed,noise,cut,form) {
  const alcove=form==='alcove',planes=joints(seed,alcove),scoops=recesses(seed,alcove)
  const random=stream(seed,'gohrisch','silhouette')
  const bias=(random()-.5)*.24,tilt=(random()-.5)*.09
  const shoulder=.86+.27*random(),notch=-.89+(random()-.5)*.41
  const gap=.24+.39*random(),lean=(random()-.5)*.156
  const hollowRise=.64+.51*random(),tiltBack=.041+.12*random()
  return {
    rounded:true,
    column(x,z) {
      const wash=noise.fbm2(x*.94+3,z*.79,3)
      const u=x+.19*z+.093*wash
      const outer=alcove?1.84:3.17
      const footprint=Math.max(Math.abs(x)-outer-.41,-z-1.65,z-1.86)
      const crown=alcove?4.12+bias-.114*x+tilt*z-tiltBack*z+.182*wash-
        .56*ramp(1.09,2.13,Math.abs(u-.08))-gap*.27*ridge(u-.86,.57):
        1.94+bias+.051*x+tilt*x-.104*z+.159*wash+
        .162*ridge(u+2.06,1.11)+.192*ridge(u-1.84,.69)-
        gap*.535*ridge(u-notch,.76)-.235*ramp(2.62,3.3,Math.abs(u))
      const face=alcove?1.23-.04*x+.097*Math.sin(1.91*x+.97)+.084*wash:
        1.03+.111*Math.cos(2.42*x-.22)+.094*Math.sin(x*4.38+1)+.11*wash
      const pockets=scoops.filter(p=>Math.abs(x-p.x)<p.rx*1.68+.54&&Math.abs(z-p.z)<p.rz*1.69+.38)
      const bed=elbeBed(x,0,z)
      return {crown,face,footprint,pockets,bed,wash}
    },
    sample(x,y,z,c) {
      // The unbroken rear and foot enclose the rock. The only internal
      // surfaces retained are the explicit cut and a requested fracture.
      if(y>c.crown+.53||y<-.68||c.footprint>.22)
        return Math.max(c.footprint,y-c.crown,-.456-y,cut?-z:-10)
      const warp=warpAt(noise,x,y,z)
      const broad=noise.fbm3(x*1.18-.7,y*1.23+1.6,z*1.13,3)
      const pore=noise.fbm3(x*4.17,y*4.62,z*4.07,2)
      const level=y+c.bed+.047*warp+.014*pore
      const X=x+.113*warp+.047*pore+lean*(y-1.42),Y=y+.128*broad+.037*pore,Z=z+.105*broad-.069*warp
      const h=level+.031*Math.sin(3.88*x+z*.91)
      const top=y-c.crown+.084*broad+.046*pore
      const back=(alcove?-1.49:-1.17)-z+.19*c.wash+.14*broad+.059*pore
      let front=c.face
      let side,d
      if(alcove) {
        // A projecting cornice, a long sloping runnel and a flared foot
        // frame the deeper chamber. The runnel only traverses the front.
        const band=Y-hollowRise*X+.119*X*X+.047*Math.sin(5.43*X+.28)
        const reach=ramp(-1.95,-1.44,x)*ramp(1.8,.46,x)
        const channel=reach*ridge(band-2.54,.379+.074*ramp(-1.5,.4,X))
        const brow=reach*ridge(band-2.97,.43)
        front+=.07*brow-.16*channel+.117*ridge(Y-3.66+.16*x,.47)
          -.29*ridge(Y-2.54,.8)*ramp(.38,1.63,x)+.16*ridge(h-.35,.71)
          +.059*Math.sin(3.2*X+1.48*Y)+.027*Math.sin(9.4*Y+3.46*X)
        side=Math.abs(X+.104*z+.037*y)-1.81+.19*ramp(2.59,4.35,y)
          +.153*ridge(y-2.52,.71)+.082*z+.061*Math.sin(2.88*z+1.74*Y)
        const trunk=smax(side,z-front,.54)
        d=smax(smax(trunk,back,.49),top,.52)
      } else {
        const cove=ridge(X+.24,1.08)
        const step=ramp(-1.25,-.71,X)*ramp(1.94,1.55,X)
        const flute=level-.09*Math.sin(1.59*x)-.05*warp
        front+=.162*ridge(flute-.29,.46)+.162*ridge(flute-1.26,.35)+.139*ridge(level-1.58,.25)
          +.071*ridge(h-1.83,.4)-.079*ramp(1.71,2.28,level)
          -.089*ridge(flute-.62,.208)-.114*ridge(h-1.05,.209)-.082*ridge(level-1.44,.14)
          -.09*ridge(level-1.62,.095)*ramp(.7,1.98,x)
          -.37*cove*ridge(level-.78,.68)-.21*step*ridge(level-.75,.39)
          +.13*Math.sin(X*1.58+y*.54)+.089*ridge(X-1.04,.53)
        side=Math.abs(X+.141*z-.047*y)-3.104+.18*ramp(.36,1.4,z)+.041*warp
        // A more resistant pair of ledges survives on opposite banks of
        // the break. Thick sandstone below rounds into a narrower shoe.
        const slab=ramp(-1.16,-1.7,X)+ramp(.44,.96,X)
        front+=slab*(.154*ridge(h-1.215,.218)-.101*ridge(h-.843,.302))
          +.157*ridge(h-.214,.417)*ramp(-.74,-1.62,X)
        d=smax(smax(side,z-front,.365),back,.44)
        d=smax(d,top,.28)
      }
      d+=(alcove?.12:.106)*broad+.074*pore+.028*noise.fbm3(x*8.9,y*10.1,z*9.41,1)
      if(!alcove&&z>.25) {
        const ledge=level-1.35+.051*Math.cos(1.6*X)+.023*broad
        const toe=level-.59-.067*Math.sin(1.57*x)-.034*X
        const depth=.739+.136*Math.sin(1.91*x+.37)+.067*broad
        d=smax(d,Math.min(.051-Math.abs(ledge),z-depth),.092)
        d=smax(d,Math.min(.047-Math.abs(toe),z-depth-.051),.081)
      }
      for(const j of planes) {
        const offset=across(x,y,z,j,warp)
        if(Math.abs(offset)>.55)continue
        const tip=y-j.toe+.2*broad
        const width=j.gap+.022*warp+.049*ramp(-.3,1.18,tip)+.045*ramp(-.35,.18,top)
        const lip=width-Math.abs(offset+.022*pore)
        const opening=smin(lip,Math.min(tip,z-.88+j.depth*shoulder-.157*broad),.074)
        d=smax(d,opening,.071)
      }
      if(z>-.96&&c.pockets.length)d=honeycomb(d,c.pockets,X,Y,Z)
      if(alcove&&y<1.46) {
        // A broad ramp of intact stone leads up to the rear of the chamber.
        const apron=(Math.sqrt(((X+.18)/1.33)**2+((Y-.06+.18*z)/.845)**2+((Z-.83)/1.43)**2)-1)*.77
        d=smin(d,apron+.037*pore,.22)
      }
      d=smax(d,-.456-y,.052)
      return cut?Math.max(-z,d):d
    }
  }
}

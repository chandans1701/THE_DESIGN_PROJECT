import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* Decorative landing scene only. Never used on the translator page. */
export function startScene({canvas, story, chaps, prog, reduced, onFail}){
const L_=[];let stopped=false;
const on=(t,f,o)=>{window.addEventListener(t,f,o);L_.push(()=>window.removeEventListener(t,f,o));};
const don=(t,f,o)=>{document.addEventListener(t,f,o);L_.push(()=>document.removeEventListener(t,f,o));};


const isMobile=innerWidth<768||matchMedia('(pointer:coarse)').matches;

let renderer;
try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:!isMobile,alpha:false,powerPreference:'high-performance'});
}catch(e){onFail&&onFail();return ()=>{};}
renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile?1.25:1.75));
renderer.setSize(innerWidth,innerHeight,false);
renderer.autoClear=false;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.05;
renderer.outputColorSpace=THREE.SRGBColorSpace;

/* ---------- background shader (light fields, grain, cursor trail) ---------- */
const TRAIL=14;
const bgScene=new THREE.Scene(), bgCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const bgU={uTime:{value:0},uRes:{value:new THREE.Vector2(innerWidth,innerHeight)},uMouse:{value:new THREE.Vector2(.7,.5)},
  uTrail:{value:Array.from({length:TRAIL},()=>new THREE.Vector3(0,0,0))},uIntensity:{value:1},uScroll:{value:0}};
const bgMat=new THREE.ShaderMaterial({uniforms:bgU,depthWrite:false,depthTest:false,
vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
fragmentShader:`precision highp float;varying vec2 vUv;
uniform float uTime,uIntensity,uScroll;uniform vec2 uRes,uMouse;uniform vec3 uTrail[${TRAIL}];
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*n(p);p=m*p;a*=.5;}return v;}
void main(){
  vec2 uv=vUv;float asp=uRes.x/uRes.y;vec2 p=vec2(uv.x*asp,uv.y);
  float t=uTime*.035;
  vec2 q=vec2(fbm(p*1.3+vec2(t,-t*.6)),fbm(p*1.3+vec2(-t*.7,t)+5.2));
  float f=fbm(p*1.6+q*1.8+vec2(0.,uScroll*.6));
  vec3 black=vec3(0.),teal=vec3(.027,.078,.086),cyan=vec3(0.,.898,1.),ice=vec3(.404,.961,1.);
  vec3 col=mix(black,teal,smoothstep(.25,.85,f));
  float light=smoothstep(.62,.98,f+q.x*.25);
  col+=cyan*light*.11*uIntensity;
  // soft key light, follows cursor slightly
  vec2 m=vec2(uMouse.x*asp,uMouse.y);
  col+=cyan*.06*uIntensity*exp(-3.2*dot(p-m,p-m));
  // cursor trail (fluid-like ribbon)
  float tr=0.;for(int i=0;i<${TRAIL};i++){vec3 s=uTrail[i];vec2 d=p-vec2(s.x*asp,s.y);d+=.012*vec2(n(d*30.+uTime),n(d*30.-uTime));tr+=s.z*exp(-dot(d,d)*900.);}
  col+=mix(cyan,ice,.35)*min(tr,1.)*.22*uIntensity;
  // vignette
  vec2 c=uv-.5;col*=1.-dot(c,c)*1.1;
  // grain
  col+=(h(uv*uRes+fract(uTime)*100.)-.5)*.045;
  gl_FragColor=vec4(max(col,0.),1.);
}`});
bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),bgMat));

/* ---------- main scene ---------- */
const scene=new THREE.Scene();
const cam=new THREE.PerspectiveCamera(32,innerWidth/innerHeight,.1,100);
cam.position.set(0,0,11);
const pmrem=new THREE.PMREMGenerator(renderer);
scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;

const key=new THREE.DirectionalLight(0xF0FFFF,.6);key.position.set(-3,4,6);scene.add(key);
const rimA=new THREE.PointLight(0x00E5FF,40,20,2);rimA.position.set(3.5,1.5,-2.5);scene.add(rimA);
const rimB=new THREE.PointLight(0x67F5FF,22,20,2);rimB.position.set(-3,-2,-2);scene.add(rimB);

/* 21 landmarks, MediaPipe Hands order: wrist, thumb(1-4), index(5-8), middle(9-12), ring(13-16), pinky(17-20) */
const L=[
 [0,-1.62,0],
 [-.46,-1.12,.12],[-.86,-.66,.24],[-1.12,-.2,.32],[-1.3,.18,.36],
 [-.47,.2,.02],[-.53,.86,.08],[-.56,1.26,.13],[-.57,1.58,.18],
 [-.14,.28,.02],[-.15,1.0,.07],[-.16,1.46,.12],[-.16,1.82,.17],
 [.19,.22,.02],[.23,.9,.07],[.25,1.3,.12],[.26,1.62,.16],
 [.5,.06,.02],[.59,.6,.07],[.63,.93,.11],[.65,1.2,.14]
].map(a=>new THREE.Vector3(...a));
const BONES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
const rad=i=>{ if(i===0)return .3; if(i<=4)return .17-(i-1)*.012; const f=Math.floor((i-5)/4),j=(i-5)%4; const base=[.13,.135,.125,.11][f]; return base-j*.011; };

const SEG=isMobile?10:18;
const parts=[];
function capsule(a,b,r){
  const d=new THREE.Vector3().subVectors(b,a),len=d.length();
  const g=new THREE.CapsuleGeometry(r,len,6,SEG);
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5),q,new THREE.Vector3(1,1,1)));
  parts.push(g);
}
// fingers
[[1,2],[2,3],[3,4],[5,6],[6,7],[7,8],[9,10],[10,11],[11,12],[13,14],[14,15],[15,16],[17,18],[18,19],[19,20]].forEach(([a,b])=>capsule(L[a],L[b],(rad(a)+rad(b))/2));
// palm volume
const palm=new THREE.SphereGeometry(1,SEG*2,SEG);palm.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(.0,-.5,0),new THREE.Quaternion(),new THREE.Vector3(.62,.95,.24)));parts.push(palm);
capsule(L[5],L[17],.16);capsule(L[0],L[5],.2);capsule(L[0],L[17],.2);capsule(L[0],L[9],.22);capsule(L[0],L[1],.22);capsule(L[1],L[5],.17);
capsule(L[0],new THREE.Vector3(0,-2.5,-.05),.33);
const handGeo=mergeGeometries(parts.map(g=>{const n=g.toNonIndexed();n.deleteAttribute('uv');return n;}),false);
handGeo.computeVertexNormals();

const hand=new THREE.Group();scene.add(hand);
const glass=new THREE.MeshPhysicalMaterial({color:0x9ff8ff,metalness:.55,roughness:.16,transmission:isMobile?0:.55,thickness:1.1,ior:1.45,
  iridescence:1,iridescenceIOR:1.35,iridescenceThicknessRange:[180,520],clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1.25,transparent:true,opacity:1,
  sheen:.6,sheenColor:new THREE.Color(0x00E5FF)});
const solid=new THREE.Mesh(handGeo,glass);hand.add(solid);
const wire=new THREE.Mesh(handGeo,new THREE.MeshBasicMaterial({color:0x00E5FF,wireframe:true,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));
wire.scale.setScalar(1.002);hand.add(wire);

// landmark joints
const jointMat=new THREE.MeshBasicMaterial({color:0x67F5FF,transparent:true,opacity:0,depthTest:false});
const joints=new THREE.InstancedMesh(new THREE.SphereGeometry(.055,12,8),jointMat,21);
const tmp=new THREE.Object3D();L.forEach((p,i)=>{tmp.position.copy(p).add(new THREE.Vector3(0,0,.22));tmp.scale.setScalar(i%4===0?1.45:1);tmp.updateMatrix();joints.setMatrixAt(i,tmp.matrix)});
joints.renderOrder=10;hand.add(joints);
// skeleton with data pulses
const lp=[],lt=[];BONES.forEach(([a,b])=>{lp.push(...L[a].toArray(),...L[b].toArray());lp[lp.length-1]+=.22;lp[lp.length-4]+=.22;lt.push(0,1)});
const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.Float32BufferAttribute(lp,3));lg.setAttribute('aT',new THREE.Float32BufferAttribute(lt,1));
const lineU={uTime:{value:0},uOp:{value:0},uPulse:{value:0}};
const lines=new THREE.LineSegments(lg,new THREE.ShaderMaterial({uniforms:lineU,transparent:true,depthTest:false,blending:THREE.AdditiveBlending,
 vertexShader:`attribute float aT;varying float vT;void main(){vT=aT;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform float uTime,uOp,uPulse;varying float vT;void main(){float p=pow(fract(vT-uTime*.9),8.)*uPulse;vec3 c=mix(vec3(0.,.9,1.),vec3(.94,1.,1.),p);gl_FragColor=vec4(c,uOp*(.55+p));}`}));
lines.renderOrder=11;hand.add(lines);
// scan plane
const scan=new THREE.Mesh(new THREE.PlaneGeometry(3.6,.025),new THREE.MeshBasicMaterial({color:0x00E5FF,transparent:true,opacity:0,depthTest:false,blending:THREE.AdditiveBlending}));
scan.position.z=.5;scan.renderOrder=12;hand.add(scan);
const scanGlow=new THREE.Mesh(new THREE.PlaneGeometry(3.6,.5),new THREE.ShaderMaterial({transparent:true,depthTest:false,blending:THREE.AdditiveBlending,uniforms:{uOp:{value:0}},
 vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform float uOp;varying vec2 vUv;void main(){float a=smoothstep(0.,1.,vUv.y)*(1.-smoothstep(.0,.5,abs(vUv.x-.5)-.25));gl_FragColor=vec4(0.,.9,1.,a*.18*uOp);}`}));
scanGlow.position.z=.5;scanGlow.renderOrder=12;hand.add(scanGlow);

/* ---------- particles: deterministic hand samples -> "HELLO" ---------- */
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const N=isMobile?3200:9000;
const R=rng(1701);
const segs=[...BONES.filter(([a,b])=>!(a===0&&(b===5||b===17))),[0,9]].map(([a,b])=>({a:L[a],b:L[b],r:(rad(a)+rad(b))/2,len:L[a].distanceTo(L[b])}));
const totalLen=segs.reduce((s,x)=>s+x.len,0);
const aHand=new Float32Array(N*3),aText=new Float32Array(N*3),aSeed=new Float32Array(N);
for(let i=0;i<N;i++){
  let p;
  if(R()<.34){ // palm ellipsoid surface
    const u=R()*Math.PI*2,v=Math.acos(2*R()-1);p=new THREE.Vector3(Math.sin(v)*Math.cos(u)*.62,-.5+Math.cos(v)*.95,Math.sin(v)*Math.sin(u)*.24);
  }else{
    let k=R()*totalLen,s=segs[0];for(const x of segs){if(k<x.len){s=x;break}k-=x.len;}
    const t=R();p=s.a.clone().lerp(s.b,t);const dir=new THREE.Vector3(R()-.5,R()-.5,R()-.5).normalize().multiplyScalar(s.r);p.add(dir);
  }
  aHand.set([p.x,p.y,p.z],i*3);aSeed[i]=R();
}
const pGeo=new THREE.BufferGeometry();
pGeo.setAttribute('position',new THREE.BufferAttribute(aHand,3));
pGeo.setAttribute('aText',new THREE.BufferAttribute(aText,3));
pGeo.setAttribute('aSeed',new THREE.BufferAttribute(aSeed,1));
const pU={uTime:{value:0},uMix:{value:0},uOp:{value:0},uHand:{value:new THREE.Matrix4()},uSize:{value:(isMobile?26:30)*renderer.getPixelRatio()}};
const pts=new THREE.Points(pGeo,new THREE.ShaderMaterial({uniforms:pU,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
vertexShader:`attribute vec3 aText;attribute float aSeed;uniform float uTime,uMix,uSize;uniform mat4 uHand;varying float vA;varying float vM;
void main(){
  vec3 hp=(uHand*vec4(position,1.)).xyz;
  float m=smoothstep(aSeed*.4,aSeed*.4+.6,uMix);
  float arc=sin(m*3.14159);
  vec3 sw=vec3(sin(aSeed*91.7),cos(aSeed*53.3),sin(aSeed*17.1+1.))*1.6;
  vec3 pos=mix(hp,aText,m)+sw*arc;
  pos+=.02*vec3(sin(uTime*1.3+aSeed*40.),cos(uTime*1.1+aSeed*30.),0.)*(1.-arc);
  vec4 mv=modelViewMatrix*vec4(pos,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=uSize*(.6+aSeed*.6)/-mv.z;
  vA=.5+.5*aSeed;vM=m;
}`,
fragmentShader:`uniform float uOp;varying float vA;varying float vM;void main(){vec2 c=gl_PointCoord-.5;float d=length(c);float a=smoothstep(.5,.0,d);vec3 col=mix(vec3(0.,.9,1.),vec3(.94,1.,1.),vM*.7*vA);gl_FragColor=vec4(col,a*uOp*vA);}`}));
pts.frustumCulled=false;scene.add(pts);

async function buildText(){
  try{await document.fonts.load('700 200px "Space Grotesk"');}catch(e){}
  const c=document.createElement('canvas'),W=1400,H=360;c.width=W;c.height=H;const x=c.getContext('2d');
  x.fillStyle='#fff';x.font='700 250px "Space Grotesk", system-ui, sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('HELLO',W/2,H/2+10);
  const d=x.getImageData(0,0,W,H).data,cand=[];
  for(let y=0;y<H;y+=2)for(let xx=0;xx<W;xx+=2)if(d[(y*W+xx)*4+3]>140)cand.push(xx,y);
  const r=rng(42),span=isMobile?Math.min(4.4,cam.aspect*5.2):7.6,yOff=isMobile?.9:.35;
  for(let i=0;i<N;i++){const k=Math.floor(r()*cand.length/2)*2;aText[i*3]=(cand[k]-W/2)/W*span+(r()-.5)*.02;aText[i*3+1]=-(cand[k+1]-H/2)/W*span+yOff;aText[i*3+2]=(r()-.5)*.15;}
  pGeo.attributes.aText.needsUpdate=true;
}
buildText();

/* ---------- interaction + scroll state ---------- */
const mouse={x:.7,y:.5,tx:.7,ty:.5,moved:false};
const trail=bgU.uTrail.value;let ti=0;
on('pointermove',e=>{mouse.tx=e.clientX/innerWidth;mouse.ty=1-e.clientY/innerHeight;mouse.moved=true},{passive:true});
const ranges=[[0,.15],[.17,.32],[.34,.49],[.52,.74],[.78,.9],[.92,1.01]];
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
let P=0,storyOn=true,heroP=0;
function readScroll(){
  const r=story.getBoundingClientRect();
  P=reduced?0:Math.min(1,Math.max(0,-r.top/(r.height-innerHeight)));
  storyOn=r.bottom>0;
  heroP=Math.min(1,scrollY/innerHeight);
  if(!reduced){
    chaps.forEach((el,i)=>{const[a,b]=ranges[i];let o=i===0?1-ss(b-.03,b,P):ss(a,a+.03,P)*(i===5?1:1-ss(b-.03,b,P));el.style.opacity=o.toFixed(3);el.style.visibility=o<.01?'hidden':'visible';el.setAttribute('aria-hidden',o<.5)});
    const cur=ranges.findIndex(([a,b])=>P>=a&&P<b);prog.forEach((s,i)=>s.classList.toggle('on',i===cur));
  }
  bgU.uScroll.value=scrollY/innerHeight;
}
on('scroll',readScroll,{passive:true});readScroll();

function layout(){
  const w=innerWidth,mob=w<768;
  renderer.setSize(w,innerHeight,false);cam.aspect=w/innerHeight;cam.updateProjectionMatrix();bgU.uRes.value.set(w,innerHeight);
  hand.userData.base=mob?{x:0,y:1.1,s:.62}:w<1100?{x:1.9,y:-.1,s:.82}:{x:2.35,y:-.05,s:1};
}
on('resize',()=>{layout();buildText();readScroll();if(reduced)frame(0)});layout();

/* ---------- render loop ---------- */
let last=0,visible=true,t0=performance.now();
don('visibilitychange',()=>{visible=!document.hidden;if(visible)requestAnimationFrame(loop)});
function frame(time){
  const t=time/1000;
  mouse.x+=(mouse.tx-mouse.x)*.06;mouse.y+=(mouse.ty-mouse.y)*.06;
  bgU.uTime.value=t;bgU.uMouse.value.set(mouse.x,mouse.y);
  // trail
  if(mouse.moved&&!reduced){trail[ti].set(mouse.tx,mouse.ty,1);ti=(ti+1)%TRAIL;mouse.moved=false;}
  for(const s of trail)s.z*=.93;
  const camOn=false;
  bgU.uIntensity.value+=((camOn?.25:1)-bgU.uIntensity.value)*.08;

  // hand state from scroll progress
  const solidO=1-ss(.36,.46,P);
  const lmO=ss(.15,.25,P)*(1-ss(.5,.56,P));
  const wireO=ss(.35,.44,P)*(1-ss(.51,.58,P));
  const partO=ss(.49,.55,P)*(1-ss(.74,.79,P));
  const mix=ss(.56,.72,P);
  const scanO=ss(.17,.22,P)*(1-ss(.3,.35,P));
  glass.opacity=solidO;solid.visible=solidO>.01;
  wire.material.opacity=wireO*.55;wire.visible=wireO>.01;
  jointMat.opacity=lmO;joints.visible=lmO>.01;
  lineU.uOp.value=lmO*.8;lineU.uPulse.value=ss(.3,.4,P);lineU.uTime.value=t;lines.visible=lmO>.01;
  scan.material.opacity=scanO;scanGlow.material.uniforms.uOp.value=scanO;
  const sy=((t*.45)%1)*3.8-1.9;scan.position.y=sy;scanGlow.position.y=sy-.25;
  scan.visible=scanGlow.visible=scanO>.01;

  const b=hand.userData.base;
  const float=reduced?0:Math.sin(t*.8)*.08;
  hand.position.set(b.x,b.y+float+(1-heroP)*0+0,0);
  hand.scale.setScalar(b.s*(1+ss(.15,.45,P)*.08));
  const targRY=-.35+(mouse.x-.5)*.6+(reduced?0:Math.sin(t*.3)*.08)+P*.8;
  const targRX=.08-(mouse.y-.5)*.35;
  hand.rotation.y+=(targRY-hand.rotation.y)*.05;hand.rotation.x+=(targRX-hand.rotation.x)*.05;hand.rotation.z=-.12+Math.sin(t*.5)*.03*(reduced?0:1);
  hand.updateMatrixWorld();
  pU.uHand.value.copy(hand.matrixWorld);pU.uMix.value=mix;pU.uOp.value=partO;pU.uTime.value=t;pts.visible=partO>.01;
  rimA.intensity=40*(1-wireO*.6);

  renderer.clear();
  renderer.render(bgScene,bgCam);
  const showHand=storyOn&&!camOn&&(solidO>.01||lmO>.01||wireO>.01||partO>.01);
  if(showHand){renderer.clearDepth();renderer.render(scene,cam);}
}
function loop(time){
  if(!visible||stopped)return;
  if(reduced){frame(1000);return;}
  // throttle while camera is running (camera gets priority)
  if(false&&time-last<66){requestAnimationFrame(loop);return;}
  last=time;frame(time);requestAnimationFrame(loop);
}
if(reduced){frame(1000);on('scroll',()=>frame(1000),{passive:true});}
else requestAnimationFrame(loop);
return ()=>{stopped=true;L_.forEach(f=>f());
  scene.traverse(o=>{o.geometry&&o.geometry.dispose();o.material&&o.material.dispose&&o.material.dispose();});
  bgMat.dispose();pmrem.dispose();renderer.dispose();};
}

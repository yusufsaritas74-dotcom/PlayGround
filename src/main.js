import * as THREE from 'three';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';
import { ASSET_REGISTRY, loadOptionalGLB } from './assets.js';

const $=(s)=>document.querySelector(s), $$=(s)=>[...document.querySelectorAll(s)];
const sceneCanvas=$('#scene');
const held=new Set();
let paused=false,complete=false,winch=false,audioMuted=false;
let cameraYaw=0,cameraLift=0,lastTime=performance.now(),time=0,lastHud=0;
let audioCtx=null,audioGain=null,engineOsc=null,engineFilter=null,textureGain=null,winchOsc=null,toastTimer=null;
let mudParticleIndex=0,particleAccumulator=0;

const player={x:0,z:8,yaw:-.12,speed:0,steer:0,locked:false,pitch:0,roll:0};
const npc={x:12,z:-26,yaw:Math.PI,active:false};

function showToast(text){const t=$('#toast');if(!t)return;t.textContent=text;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),1700)}
function toggleDiff(){if(paused||complete)return;player.locked=!player.locked;$('#diffState').textContent=player.locked?'ON':'OFF';$('#diffState').classList.toggle('off',!player.locked);$('#diffLed').classList.toggle('active',player.locked);$('#diffBtn').classList.toggle('active',player.locked);showToast(player.locked?'DIFFERENTIAL LOCK ENGAGED':'DIFFERENTIAL LOCK RELEASED')}
function toggleWinch(){
 if(complete)return;
 if(winch){winch=false;$('#winchHud').classList.remove('active');$('#winchText').textContent='LINE RETRACTED';$('#winchBtn').classList.remove('active');showToast('WINCH LINE RETRACTED');return}
 const d=Math.hypot(npc.x-player.x,npc.z-player.z);if(d>31){showToast('TOO FAR — GET WITHIN 30 M');return}
 winch=true;npc.active=true;$('#winchHud').classList.add('active');$('#winchText').textContent='ANCHOR LOCKED · PULL';$('#winchBtn').classList.add('active');showToast('ANCHOR LOCKED · HOLD ON')
}
function pause(value=!paused){paused=value;$('#centerMessage').classList.toggle('visible',paused);if(!paused)lastTime=performance.now()}
function resetTruck(){player.x=0;player.z=8;player.speed=0;player.yaw=-.12;player.steer=0;showToast('VEHICLE RESET TO TRAILHEAD')}

function wakeAudio(){if(!audioCtx){try{audioCtx=new(window.AudioContext||window.webkitAudioContext)();engineOsc=audioCtx.createOscillator();engineFilter=audioCtx.createBiquadFilter();audioGain=audioCtx.createGain();textureGain=audioCtx.createGain();engineOsc.type='sawtooth';engineOsc.frequency.value=55;engineFilter.type='lowpass';engineFilter.frequency.value=240;engineFilter.Q.value=.8;audioGain.gain.value=0;textureGain.gain.value=0;engineOsc.connect(engineFilter);engineFilter.connect(audioGain);audioGain.connect(audioCtx.destination);textureGain.connect(audioCtx.destination);engineOsc.start()}catch{}}if(audioCtx?.state==='suspended')audioCtx.resume()}

window.addEventListener('keydown',(e)=>{const k=e.key===' '? ' ':e.key.toLowerCase();if(['w','a','s','d',' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k)||['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();const key={arrowup:'w',arrowdown:'s',arrowleft:'a',arrowright:'d'}[k]||k;held.add(key);wakeAudio();if(e.repeat)return;if(key===' ')toggleDiff();if(key==='e')toggleWinch();if(key==='r')resetTruck();if(key==='escape'||key==='p')pause()});
window.addEventListener('keyup',(e)=>{const k=e.key===' '?' ':e.key.toLower();held.delete({arrowup:'w',arrowdown:'s',arrowleft:'a',arrowright:'d'}[k]||k)});
window.addEventListener('blur',()=>held.clear());
$$('.key').forEach(b=>{const k=b.dataset.key;const down=e=>{e.preventDefault();held.add(k);b.classList.add('pressed');wakeAudio()};const up=e=>{e.preventDefault();held.delete(k);b.classList.remove('pressed')};b.addEventListener('pointerdown',down);b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('pointerleave',up)});
$('#diffBtn').addEventListener('click',toggleDiff);$('#winchBtn').addEventListener('click',toggleWinch);$('#pauseBtn').addEventListener('click',()=>pause());$('#resumeBtn').addEventListener('click',()=>pause(false));$('#continueBtn').addEventListener('click',()=>location.reload());
$('#soundBtn').addEventListener('click',()=>{audioMuted=!audioMuted;$('#soundBtn').style.color=audioMuted?'#aab4a8':'var(--lime)';if(audioGain)audioGain.gain.setTargetAtTime(audioMuted?0:.1,audioCtx.currentTime,.12);showToast(audioMuted?'FIELD AUDIO MUTED':'FIELD AUDIO ACTIVE')});

let dragging=false,dragX=0,dragY=0;
sceneCanvas.addEventListener('pointerdown',(e)=>{dragging=true;dragX=e.clientX;dragY=e.clientY;sceneCanvas.setPointerCapture?.(e.pointerId)});
sceneCanvas.addEventListener('pointermove',(e)=>{if(!dragging)return;cameraYaw-= (e.clientX-dragX)*.004;cameraLift=THREE.MathUtils.clamp(cameraLift+(e.clientY-dragY)*.008,-1.2,1.3);dragX=e.clientX;dragY=e.clientY});
sceneCanvas.addEventListener('pointerup',()=>dragging=false);

const renderer=new THREE.WebGLRenderer({canvas:sceneCanvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.94;
const scene=new THREE.Scene();scene.background=new THREE.Color('#9dafaa');scene.fog=new THREE.FogExp2('#8fa29c',.0085);
const camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.1,260);camera.position.set(0,7,18);

scene.add(new THREE.HemisphereLight('#dce8dc','#314036',2.1));
const sun=new THREE.DirectionalLight('#fff1cf',3.2);sun.position.set(-35,55,25);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-55;sun.shadow.camera.right=55;sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;scene.add(sun);

function groundY(x,z){return .55*Math.sin(x*.075)+.38*Math.sin(z*.09)+.22*Math.sin((x+z)*.16)}
const terrainGeo=new THREE.PlaneGeometry(150,220,80,120);terrainGeo.rotateX(-Math.PI/2);const pos=terrainGeo.attributes.position;
for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i);pos.setY(i,groundY(x,z)-(Math.hypot(x-10,z+35)<18?.85:0))}terrainGeo.computeVertexNormals();
const terrainMat=new THREE.MeshStandardMaterial({color:'#66705a',roughness:.92});const terrain=new THREE.Mesh(terrainGeo,terrainMat);terrain.receiveShadow=true;scene.add(terrain);

// Bog pool
const bogGeo=new THREE.CircleGeometry(18,48);bogGeo.rotateX(-Math.PI/2);const bog=new THREE.Mesh(bogGeo,new THREE.MeshStandardMaterial({color:'#4b4030',roughness:.16,metalness:.12,transparent:true,opacity:.88}));bog.position.set(10,-.7,-35);scene.add(bog);
const bogRim=new THREE.Mesh(new THREE.RingGeometry(17.4,19.2,48),new THREE.MeshStandardMaterial({color:'#5d503a',roughness:.9,transparent:true,opacity:.82}));bogRim.rotation.x=-Math.PI/2;bogRim.position.set(10,-.64,-35);scene.add(bogRim);

function makeTruck(color,lights=false){const g=new THREE.Group(),shell=new THREE.Group();g.add(shell);
 const mat=new THREE.MeshStandardMaterial({color,metalness:.3,roughness:.48});
 const frame=new THREE.Mesh(new THREE.BoxGeometry(2.1,.38,4.6),mat);frame.position.y=1.08;frame.castShadow=true;shell.add(frame);
 const cab=new THREE.Mesh(new THREE.BoxGeometry(1.95,1.15,1.75),mat);cab.position.set(0,1.86,-.55);cab.castShadow=true;shell.add(cab);
 const hood=new THREE.Mesh(new THREE.BoxGeometry(1.82,.58,1.55),mat);hood.position.set(0,1.48,-1.85);hood.castShadow=true;shell.add(hood);
 const bed=new THREE.Mesh(new THREE.BoxGeometry(1.9,.7,1.45),mat);bed.position.set(0,1.48,1.42);bed.castShadow=true;shell.add(bed);
 const glass=new THREE.MeshStandardMaterial({color:'#1a2828',metalness:.45,roughness:.18});
 for(const z of [-1.36,.28]){const wind=new THREE.Mesh(new THREE.BoxGeometry(1.62,.62,.03),glass);wind.position.set(0,1.98,z);shell.add(wind)}
 const grille=new THREE.Mesh(new THREE.BoxGeometry(1.35,.42,.05),new THREE.MeshStandardMaterial({color:'#222925',metalness:.8,roughness:.3}));grille.position.set(0,1.25,-2.64);shell.add(grille);
 const wheels=[];
 for(const x of [-1.12,1.12])for(const z of [-1.48,1.45]){const pivot=new THREE.Group();pivot.position.set(x,.55,z);const tire=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.38,18),new THREE.MeshStandardMaterial({color:'#171817',roughness:.82}));tire.rotation.z=Math.PI/2;tire.castShadow=true;pivot.add(tire);g.add(pivot);wheels.push({pivot,x,z})}
 if(lights){for(const x of [-.62,.62]){const l=new THREE.Mesh(new THREE.CylinderGeometry(.12,.12,.05,12),new THREE.MeshBasicMaterial({color:'#fff2a8'}));l.rotation.x=Math.PI/2;l.position.set(x,1.42,-2.67);shell.add(l)}}
 g.userData.shell=shell;g.userData.wheels=wheels;return g
}
const truck=makeTruck('#b64b35',true);scene.add(truck);const scout=makeTruck('#7a2d25',false);scene.add(scout);
if(innerWidth>=700){const gltfLoader=new GLTFLoader();loadOptionalGLB(gltfLoader,ASSET_REGISTRY.truck).then(asset=>{if(asset){truck.clear();truck.add(asset)}});loadOptionalGLB(gltfLoader,ASSET_REGISTRY.scout).then(asset=>{if(asset){scout.clear();scout.add(asset)}})}

// Instanced forest and rocks
const trunkGeo=new THREE.CylinderGeometry(.09,.14,1.8,6),trunkMat=new THREE.MeshStandardMaterial({color:'#4a4233',roughness:1});const crownGeo=new THREE.ConeGeometry(.7,2.2,7),crownMat=new THREE.MeshStandardMaterial({color:'#344a3a',roughness:.95});
const trunks=new THREE.InstancedMesh(trunkGeo,trunkMat,180),crowns=new THREE.InstancedMesh(crownGeo,crownMat,180),dummy=new THREE.Object3D();let seed=1;const rand=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646};
for(let i=0;i<180;i++){let x,z;do{x=(rand()-.5)*145;z=(rand()-.5)*205}while(Math.hypot(x-10,z+35)<26||Math.abs(x)<7&&z>-8&&z<24);const y=groundY(x,z);const s=.7+rand()*1.2;dummy.position.set(x,y+.9*s,z);dummy.scale.set(s,s,s);dummy.rotation.y=rand()*6.28;dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);dummy.position.y+=1.85*s;dummy.updateMatrix();crowns.setMatrixAt(i,dummy.matrix)}trunks.castShadow=true;crowns.castShadow=true;scene.add(trunks,crowns);

const rockGeo=new THREE.DodecahedronGeometry(.55,0),rockMat=new THREE.MeshStandardMaterial({color:'#77786b',roughness:.9});const rocks=new THREE.InstancedMesh(rockGeo,rockMat,70);for(let i=0;i<70;i++){const x=(rand()-.5)*140,z=(rand()-.5)*200,y=groundY(x,z);const s=.5+rand()*1.6;dummy.position.set(x,y+s*.35,z);dummy.scale.set(s,s*.7,s);dummy.rotation.set(rand(),rand()*6.28,rand());dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix)}rocks.castShadow=true;scene.add(rocks);

const trailPoints=[];for(let i=0;i<25;i++){trailPoints.push({x:8*Math.sin(i*.36),z:25-i*5.1})}

const minimap=$('#minimap'),mapCtx=minimap.getContext('2d');
function drawMap(){const w=minimap.width,h=minimap.height,cx=w/2,cy=h/2,scale=1.38;mapCtx.clearRect(0,0,w,h);mapCtx.fillStyle='#28372f';mapCtx.fillRect(0,0,w,h);for(let r=20;r<130;r+=23){mapCtx.beginPath();mapCtx.ellipse(cx,cy,r*1.1,r*.7,-.25,0,Math.PI*2);mapCtx.strokeStyle='rgba(201,218,178,.095)';mapCtx.stroke()}const tf=(wx,wz)=>{const dx=wx-player.x,dz=wz-player.z,c=Math.cos(player.yaw),s=Math.sin(player.yaw);return[cx+(dx*c-dz*s)*scale,cy+(dx*s+dz*c)*scale]};mapCtx.beginPath();trailPoints.forEach((p,i)=>{const[x,y]=tf(p.x,p.z);i?mapCtx.lineTo(x,y):mapCtx.moveTo(x,y)});mapCtx.strokeStyle='#bdba85';mapCtx.lineWidth=5;mapCtx.stroke();const[nx,ny]=tf(npc.x,npc.z);mapCtx.beginPath();mapCtx.arc(nx,ny,5,0,Math.PI*2);mapCtx.fillStyle='#ff9a68';mapCtx.fill();mapCtx.save();mapCtx.translate(cx,cy);mapCtx.beginPath();mapCtx.moveTo(0,-8);mapCtx.lineTo(5,6);mapCtx.lineTo(0,3);mapCtx.lineTo(-5,6);mapCtx.closePath();mapCtx.fillStyle='#d4ff58';mapCtx.fill();mapCtx.restore()}

const cablePositions=new Float32Array(24*3),cableGeo=new THREE.BufferGeometry();cableGeo.setAttribute('position',new THREE.BufferAttribute(cablePositions,3));const cable=new THREE.Line(cableGeo,new THREE.LineBasicMaterial({color:'#d0b777'}));scene.add(cable);
const mudCount=Math.min(70,innerWidth<700?28:54);const mudGeo=new THREE.SphereGeometry(.055,5,4),mudMat=new THREE.MeshStandardMaterial({color:'#4b402d',roughness:.95,transparent:true,opacity:.8});const mudParticles=new THREE.InstancedMesh(mudGeo,mudMat,mudCount);mudParticles.visible=true;scene.add(mudParticles);const mudMatrix=new THREE.Object3D();for(let i=0;i<mudCount;i++){mudMatrix.position.set(0,-100,0);mudMatrix.scale.setScalar(.01);mudMatrix.updateMatrix();mudParticles.setMatrixAt(i,mudMatrix.matrix)}

function updateHUD(now){if(now-lastHud<120)return;lastHud=now;const dist=Math.hypot(npc.x-player.x,npc.z-player.z),km=Math.abs(player.speed)*3.6,rpm=900+Math.min(6200,km*210);$('#speed').textContent=String(Math.round(km)).padStart(2,'0');$('#rpm').textContent=Math.round(rpm).toLocaleString();$('#rpmBar').style.width=`${Math.min(100,(rpm-900)/55)}%`;$('#gear').innerHTML=`${Math.min(8,Math.max(1,Math.floor(km/9)+1))}<span> / 8</span>`;const degrees=(player.yaw*180/Math.PI%360+360)%360;$('#heading').textContent=`${['N','NE','E','SE','S','SW','W','NW'][Math.round(degrees/45)%8]} · ${String(Math.round(degrees)).padStart(3,'0')}°`;const boggy=Math.hypot(player.x-10,player.z+35)<18;$('#terrainName').textContent=boggy?'DEEP BOG WATER':'LOOSE TRAIL';$('.grip').innerHTML=`${boggy?34:76}%<i> GRIP</i>`;$('#objectiveText').textContent=winch?'Pulling scout clear':dist<23?'Approach the scout carefully':'Find the stranded scout';$('.objective small').textContent=`OBJECTIVE · ${Math.round(dist)} M`;if(!winch)$('#missionState').textContent=dist<20?'SCOUT LOCATED':'LOCATE SCOUT';$('#progressBar').style.width=`${Math.max(12,Math.min(100,(1-dist/48)*100))}%`;if(winch)$('#tension').textContent=`${Math.min(8,Math.round(dist*.13+2))} kN`;if(engineOsc&&audioCtx){engineOsc.frequency.setTargetAtTime(38+Math.min(110,Math.abs(player.speed)*8),audioCtx.currentTime,.08);if(!audioMuted)audioGain.gain.setTargetAtTime(.018+Math.min(.035,Math.abs(player.speed)*.003),audioCtx.currentTime,.12)}drawMap()}

function completeMission(){if(complete)return;complete=true;winch=false;$('#winchHud').classList.remove('active');$('#missionState').textContent='RECOVERY COMPLETE';$('#progressBar').style.width='100%';$('#objectiveText').textContent='Scout recovered safely';$('#completeScreen').classList.add('visible')}

function frame(now){requestAnimationFrame(frame);const dt=Math.min(.04,(now-lastTime)/1000||.016);lastTime=now;time+=dt;if(paused)return;
 const throttle=(held.has('w')?1:0)-(held.has('s')?1:0),steer=(held.has('a')?1:0)-(held.has('d')?1:0);const boggy=Math.hypot(player.x-10,player.z+35)<19,maxSpeed=boggy?3.5:8.3;
 if(throttle)player.speed+=throttle*(player.locked?4.7:3.65)*dt*(Math.abs(player.speed)<maxSpeed?1:.2);else player.speed*=Math.pow(boggy?.91:.965,dt*60);player.speed=THREE.MathUtils.clamp(player.speed,-3.3,maxSpeed);player.steer=THREE.MathUtils.damp(player.steer,steer,.09,dt);const sf=.2+Math.min(1,Math.abs(player.speed)/3.2);player.yaw+=player.steer*sf*dt*(player.speed>=0?1:-1)*.92;player.x+=-Math.sin(player.yaw)*player.speed*dt;player.z+=-Math.cos(player.yaw)*player.speed*dt;player.x=THREE.MathUtils.clamp(player.x,-67,67);player.z=THREE.MathUtils.clamp(player.z,-105,45);
 const height=groundY(player.x,player.z);truck.position.set(player.x,height,player.z);truck.rotation.y=player.yaw;truck.userData.shell.position.y=Math.sin(time*8)*Math.min(.04,Math.abs(player.speed)*.006);truck.userData.wheels.forEach(w=>{w.pivot.position.y=.55+(groundY(player.x+w.x*Math.cos(player.yaw)+w.z*Math.sin(player.yaw),player.z-w.x*Math.sin(player.yaw)+w.z*Math.cos(player.yaw))-height)*.78;w.pivot.children[0].rotation.x+=player.speed*dt*2.15;w.pivot.rotation.y=w.z<0?-player.steer*.42:0});
 if(winch&&!complete){const dx=player.x-npc.x,dz=player.z-npc.z,d=Math.hypot(dx,dz),pull=dt*(d>16?.82:.52);npc.x+=dx*pull;npc.z+=dz*pull;npc.yaw=Math.atan2(-dx,-dz);if(d<8.5)completeMission()}const ny=groundY(npc.x,npc.z);scout.position.set(npc.x,ny,npc.z);scout.rotation.y=npc.yaw;
 const start=new THREE.Vector3(player.x,groundY(player.x,player.z)+1.5,player.z-1.7),end=new THREE.Vector3(npc.x,groundY(npc.x,npc.z)+1.2,npc.z+1.6);for(let i=0;i<24;i++){const t=i/23;const sagged=winch?Math.sin(t*Math.PI)*.45:0;cablePositions[i*3]=THREE.MathUtils.lerp(start.x,end.x,t);cablePositions[i*3+1]=THREE.MathUtils.lerp(start.y,end.y,t)-sagged;cablePositions[i*3+2]=THREE.MathUtils.lerp(start.z,end.z,t)}cableGeo.attributes.position.needsUpdate=true;cable.visible=winch;
 particleAccumulator+=dt;if(boggy&&Math.abs(player.speed)>.35&&particleAccumulator>.06){particleAccumulator=0;mudParticleIndex=(mudParticleIndex+1)%mudCount;for(let i=0;i<3;i++){const side=(i-1)*.48;const wx=player.x+Math.cos(player.yaw)*side;const wz=player.z-Math.sin(player.yaw)*side;mudMatrix.position.set(wx,height+.45,wz);mudMatrix.scale.setScalar(.7+Math.random()*.8);mudMatrix.updateMatrix();mudParticles.setMatrixAt(mudParticleIndex,mudMatrix.matrix);mudParticleIndex=(mudParticleIndex+1)%mudCount}mudParticles.instanceMatrix.needsUpdate=true;}
 if(engineOsc&&audioCtx&&!audioMuted){const rpm=38+Math.min(110,Math.abs(player.speed)*8);engineOsc.frequency.setTargetAtTime(rpm,audioCtx.currentTime,.08);engineFilter.frequency.setTargetAtTime(220+rpm*3,audioCtx.currentTime,.1);audioGain.gain.setTargetAtTime(.018+Math.min(.035,Math.abs(player.speed)*.003),audioCtx.currentTime,.12);textureGain.gain.setTargetAtTime(boggy&&Math.abs(player.speed)>.2?.018:0,audioCtx.currentTime,.08)}
 if(winch&&winchOsc&&audioCtx&&!audioMuted)winchOsc.frequency.setTargetAtTime(90+Math.abs(player.speed)*16,audioCtx.currentTime,.06);
 const behindX=Math.sin(player.yaw+cameraYaw)*10.1,behindZ=Math.cos(player.yaw+cameraYaw)*10.1;camera.position.lerp(new THREE.Vector3(player.x+behindX,height+4.4+cameraLift,player.z+behindZ),1-Math.exp(-4.3*dt));camera.lookAt(player.x+Math.sin(player.yaw+cameraYaw)*.6,height+1.15+cameraLift*.24,player.z-5.8);updateHUD(now);renderer.render(scene,camera)
}
window.addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65));camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()});
truck.position.set(player.x,groundY(player.x,player.z),player.z);scout.position.set(npc.x,groundY(npc.x,npc.z),npc.z);scout.rotation.y=npc.yaw;
setTimeout(()=>{$('#loading').classList.add('done');setTimeout(()=>$('#loading').remove(),700);requestAnimationFrame(frame);drawMap()},450);

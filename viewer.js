/* PipeMatch 3D 뷰어
   캔버스 2D 위의 소프트웨어 렌더러. 삼각형을 G-버퍼(깊이·법선·기본색·차폐)에 그린 뒤
   픽셀마다 한 번씩 조명을 계산한다. 조작 중에는 1배, 멈추면 2배 해상도로 다시 그려 가장자리를 다듬는다. */
window.PipeViewer=(()=>{
const $=id=>document.getElementById(id),c=$('pipe'),ctx=c.getContext('2d'),off=document.createElement('canvas'),oc=off.getContext('2d');
const cssH=600;
let rows=[],m=null,mesh=[],yaw=.38,elev=.5,zoom=1,cut=0,ex=1,selected=-1,drag=null,pending=false,target=null;
let w=0,h=0,S=1,cssW=0,fast=false,settleTimer=0,hits=[];
let depth,gN,gC,gA,surfaceKinds,pixels,image;
let right,up,toward,distance;

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l);};
// 조명은 카메라에 고정: 왼쪽 위 주광, 오른쪽 보조광
const KEY=norm([-.55,.75,.9]),FILL=norm([.9,.1,.55]),HALF=norm([KEY[0],KEY[1],KEY[2]+1]);
const STEEL=[.72,.75,.78];
const sm=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const bump=(x,c0,wd)=>{const t=1-((x-c0)/wd)**2;return t>0?t*t:0;};
// 반사에 비치는 가상의 스튜디오: 위는 밝고 아래는 어두우며, 왼쪽에 긴 조명판, 오른쪽에 얇은 조명판
function env(x,y){return .10+.58*sm(-.4,.8,y)+1.15*bump(x,-.56,.27)*sm(-.75,-.15,y)+.4*bump(x,.72,.16)*sm(-.6,0,y);}

function project(p){const z=distance-dot(p,toward);return [w/2+dot(p,right)*2.414/z*h/2,h/2-dot(p,up)*2.414/z*h/2,z];}
function P(p){const q=project(p);return [q[0]/S,q[1]/S,q[2]];}

// 메시 정점 [x,y,z, nx,ny,nz, r,g,b, kind] → [화면x, 화면y, 깊이, 시점 법선 3, 기본색 3, 차폐]
function vertex(p,metal){
 const q=project(p),kind=p[9];
 const base=kind===0&&metal?STEEL:p;
 const o=kind===0&&metal?0:6;
 let ao=1;
 if(kind===1){const d=Math.min(m.L/2-p[1],p[1]+m.L/2);ao=.38+.62*Math.exp(-Math.max(0,d)/(m.ri*1.6));if(cut)ao=Math.max(ao,cut>=180?.92:.7);}
 return [q[0],q[1],q[2],
  p[3]*right[0]+p[4]*right[1]+p[5]*right[2],p[3]*up[0]+p[4]*up[1]+p[5]*up[2],p[3]*toward[0]+p[4]*toward[1]+p[5]*toward[2],
  base[o],base[o+1],base[o+2],ao];
}
function triangle(a,b,c,kind){
 if(a[2]<=0||b[2]<=0||c[2]<=0)return;
 const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(den)<1e-5)return;
 const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0])));
 const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])));
 const ia=1/a[2],ib=1/b[2],ic=1/c[2],e1=(b[1]-c[1])/den,e2=(c[0]-b[0])/den,e3=(c[1]-a[1])/den,e4=(a[0]-c[0])/den;
 for(let y=y0;y<=y1;y++){
  const py=y+.5-c[1];
  for(let x=x0;x<=x1;x++){
   const px=x+.5-c[0],u=e1*px+e2*py,v=e3*px+e4*py,t=1-u-v;
   if(u<0||v<0||t<0)continue;
   const ua=u*ia,vb=v*ib,tc=t*ic,z=1/(ua+vb+tc),k=y*w+x;
   if(z>depth[k])continue;
   depth[k]=z;surfaceKinds[k]=kind;
   const k3=k*3;
   gN[k3]=(ua*a[3]+vb*b[3]+tc*c[3])*z;gN[k3+1]=(ua*a[4]+vb*b[4]+tc*c[4])*z;gN[k3+2]=(ua*a[5]+vb*b[5]+tc*c[5])*z;
   gC[k3]=(ua*a[6]+vb*b[6]+tc*c[6])*z;gC[k3+1]=(ua*a[7]+vb*b[7]+tc*c[7])*z;gC[k3+2]=(ua*a[8]+vb*b[8]+tc*c[8])*z;
   gA[k]=(ua*a[9]+vb*b[9]+tc*c[9])*z;
  }
 }
}
// 픽셀 조명. 두께 컬러 면은 도장면처럼 확산광 위주에 얇은 광택만 얹어 색상표와 색이 어긋나지 않게 하고,
// 강재 면(금속 재질·내벽·단면·미측정 구간)은 주변 반사를 크게 준다.
function shade(metal){
 for(let k=0,n=w*h;k<n;k++){
  const k4=k*4;
  if(depth[k]===Infinity){pixels[k4+3]=0;continue;}
  const k3=k*3;let nx=gN[k3],ny=gN[k3+1],nz=gN[k3+2];
  const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;if(nz<0){nx=-nx;ny=-ny;nz=-nz;}
  const kind=surfaceKinds[k],ao=gA[k];
  const dif=Math.max(0,nx*KEY[0]+ny*KEY[1]+nz*KEY[2]),fi=Math.max(0,nx*FILL[0]+ny*FILL[1]+nz*FILL[2]);
  const hl=Math.max(0,nx*HALF[0]+ny*HALF[1]+nz*HALF[2]);
  const e=env(2*nz*nx,2*nz*ny),fres=(1-nz)**5;
  let a,s;
  if(kind!==0||metal){
   const gloss=kind===1?.55:kind===3?.7:.95;
   a=(kind===1?.34:.2)+.42*dif+.15*fi+e*gloss*(.6+.4*fres);
   a*=1.3;s=Math.pow(hl,120)*.7*gloss;
  }else{
   a=.36+.58*dif+.18*fi;
   s=e*(.035+.5*fres)*.55+Math.pow(hl,70)*.3;
  }
  a*=ao;s*=ao;
  pixels[k4]=(gC[k3]*a+s*.92)*255;pixels[k4+1]=(gC[k3+1]*a+s*.96)*255;pixels[k4+2]=(gC[k3+2]*a+s)*255;pixels[k4+3]=255;
 }
}
function allowed(r){const a=(r.theta%360+360)%360;return !cut||!(a>90-cut/2&&a<90+cut/2);}
function ppos(r){const a=r.theta*Math.PI/180,rad=m.ri+Math.max(.05,m.normal+(r.t-m.normal)*ex)+.3;return [rad*Math.cos(a),m.L/2-r.zMeasured,rad*Math.sin(a)];}

// 바닥의 조명 웅덩이와 접지 그림자. 위에서 내려다볼 때만 그린다.
function floor(){
 if(elev<=.04)return;
 const k=Math.min(1,(elev-.04)/.3),y=-m.L/2,R=m.ri+m.normal,p0=P([0,y,0]),px=P([R,y,0]),pz=P([0,y,R]);
 const disc=(scale,stops)=>{ctx.save();ctx.transform((px[0]-p0[0])*scale,(px[1]-p0[1])*scale,(pz[0]-p0[0])*scale,(pz[1]-p0[1])*scale,p0[0],p0[1]);const g=ctx.createRadialGradient(0,0,0,0,0,1);for(const [o,col] of stops)g.addColorStop(o,col);ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,7);ctx.fill();ctx.restore();};
 disc(2,[[0,`rgba(30,42,54,${.5*k})`],[.48,`rgba(30,42,54,${.42*k})`],[.7,`rgba(30,42,54,${.16*k})`],[1,'rgba(30,42,54,0)']]);
}

function draw(){
 if(!m||!c.clientWidth)return;
 cssW=Math.round(c.clientWidth);S=fast?1:2;
 const dpr=Math.min(2,window.devicePixelRatio||1),bw=Math.round(cssW*dpr),bh=Math.round(cssH*dpr);
 if(c.width!==bw||c.height!==bh){c.width=bw;c.height=bh;}
 if(w!==cssW*S||h!==cssH*S||!depth){
  w=cssW*S;h=cssH*S;off.width=w;off.height=h;
  depth=new Float32Array(w*h);gN=new Float32Array(w*h*3);gC=new Float32Array(w*h*3);gA=new Float32Array(w*h);surfaceKinds=new Uint8Array(w*h);
  image=oc.createImageData(w,h);pixels=image.data;
 }
 depth.fill(Infinity);
 distance=Math.max(m.L,m.ri*2)*1.65/zoom;
 right=[Math.cos(yaw),0,-Math.sin(yaw)];
 up=[-Math.sin(yaw)*Math.sin(elev),Math.cos(elev),-Math.cos(yaw)*Math.sin(elev)];
 toward=[Math.sin(yaw)*Math.cos(elev),Math.sin(elev),Math.cos(yaw)*Math.cos(elev)];
 const metal=$('material').value==='metal';
 for(let i=0;i<mesh.length;i+=3)triangle(vertex(mesh[i],metal),vertex(mesh[i+1],metal),vertex(mesh[i+2],metal),mesh[i][9]);
 shade(metal);oc.putImageData(image,0,0);

 ctx.setTransform(bw/cssW,0,0,bh/cssH,0,0);
 const bg=ctx.createLinearGradient(0,0,0,cssH);bg.addColorStop(0,'#ffffff');bg.addColorStop(.6,'#fafbfc');bg.addColorStop(1,'#eceff2');
 ctx.fillStyle=bg;ctx.fillRect(0,0,cssW,cssH);
 floor();
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(off,0,0,cssW,cssH);

 hits=[];
 if($('pointsVisible').checked)rows.forEach((r,i)=>{
  if(!allowed(r))return;
  const p=project(ppos(r)),x=Math.round(p[0]),y=Math.round(p[1]);
  if(x<0||x>=w||y<0||y>=h||p[2]>depth[y*w+x]+.6)return;
  hits.push({x,y,i});
  const on=i===selected;
  ctx.beginPath();ctx.arc(p[0]/S,p[1]/S,on?5.5:3.2,0,7);ctx.fillStyle=on?'#ffc21a':'#0a141c';ctx.fill();
  ctx.lineWidth=on?2:1.4;ctx.strokeStyle='#ffffff';ctx.stroke();ctx.beginPath();ctx.arc(p[0]/S,p[1]/S,(on?5.5:3.2)+(on?1.5:1.2),0,7);ctx.lineWidth=.8;ctx.strokeStyle='rgba(22,33,43,.55)';ctx.stroke();
 });

 ctx.font='12px '+getComputedStyle(c).fontFamily;ctx.lineWidth=1;ctx.fillStyle='#5a6876';
 ctx.fillText(`L ${m.L} mm · 내경 ${m.ri*2} mm · 기준 외경 ${m.ri*2+m.normal*2} mm`,18,28);
 if($('dimensionsVisible').checked){
  const zs=[0,m.L],start=+$('start').value,end=m.L-(+$('end').value);if(start>0)zs.push(start);if(end<m.L)zs.push(end);
  ctx.strokeStyle='#9aa7b3';let last;if(Math.abs(elev)>1.25)zs.length=0;
  for(const z of zs.sort((a,b)=>a-b)){const p=P([-1.5*(m.ri+m.normal),m.L/2-z,0]);if(last){ctx.beginPath();ctx.moveTo(last[0],last[1]);ctx.lineTo(p[0],p[1]);ctx.stroke();}ctx.beginPath();ctx.moveTo(p[0]-4,p[1]);ctx.lineTo(p[0]+4,p[1]);ctx.stroke();ctx.fillText('Z '+z.toFixed(0),p[0]-46,p[1]+4);last=p;}
  for(const [a,text] of [[0,'0° / X'],[90,'90° / Y']]){const p=P([m.ri*1.35*Math.cos(a*Math.PI/180),m.L/2+m.ri*.2,m.ri*1.35*Math.sin(a*Math.PI/180)]);ctx.fillText(text,p[0],p[1]);}
 }
 if(target){
  const [a,z]=target,rad=m.ri+(m.sample(a,z)??m.normal),ang=a*Math.PI/180;
  const p=project([rad*Math.cos(ang),m.L/2-z,rad*Math.sin(ang)]),px=Math.round(p[0]),py=Math.round(p[1]);
  if(px>=0&&px<w&&py>=0&&py<h&&p[2]<=depth[py*w+px]+2){ctx.strokeStyle='#1a5cb8';ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(p[0]/S,p[1]/S,9,0,7);ctx.stroke();ctx.fillStyle='#144a95';ctx.fillText('추가 측정 추천',p[0]/S+13,p[1]/S-5);}
 }
 const hit=hits.find(p=>p.i===selected);
 if(hit){ctx.fillStyle='#16212b';ctx.fillText(`Z ${rows[selected].zMeasured.toFixed(2)} · θ ${rows[selected].theta.toFixed(2)}°`,Math.min(cssW-170,hit.x/S+11),hit.y/S-12);}
}
function queue(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;draw();});}
// 조작이 끝나고 잠시 뒤 고해상도로 다시 그린다
function settle(){clearTimeout(settleTimer);settleTimer=setTimeout(()=>{fast=false;queue();},160);}
function rebuild(){hideReading();if(m)mesh=PipeGeometry.mesh(m,cut,ex);queue();}
function reset(){hideReading();yaw=.38;elev=.5;zoom=1;queue();}

function select(i,face=false){
 selected=i;target=null;$('pointPicker').value=String(i);const r=rows[i];$('info').replaceChildren();
 if(!r){$('info').textContent='측정점을 클릭하거나 목록에서 선택하세요.';queue();return;}
 const big=document.createElement('strong');big.textContent=r.t.toFixed(3)+' mm';$('info').append(big);
 const detail=document.createElement('p');detail.style.whiteSpace='pre-line';
 detail.textContent=`${r.extra?'추가 측정':r.group+'층'} · ${r.n}번\n측정 Z: ${r.zMeasured.toFixed(2)} mm\n엔코더 Z: ${r.z.toFixed(2)} mm\n각도 θ: ${r.theta.toFixed(2)}°\n위치 원본 행: ${r.line}\n${r.file}\n${r.sheet}!${r.cell}`;
 $('info').append(detail);
 if(face){hideReading();$('pointsVisible').checked=true;elev=0;yaw=Math.PI/2-r.theta*Math.PI/180;if(!allowed(r)){cut=0;$('cutaway').value='0';rebuild();}}
 queue();
}
// 두께 표시창: 마우스 바로 위에 뜬다. 올리면 따라다니고, 누르면 그 자리에 고정된다.
let pinned=false;
function reading(e,radius){
 if(!m||!depth||!w)return null;
 const box=c.getBoundingClientRect(),x=Math.floor((e.clientX-box.left)*w/box.width),y=Math.floor((e.clientY-box.top)*h/box.height);
 if(x<0||x>=w||y<0||y>=h)return null;
 const hit=hits.map(p=>({...p,d:Math.hypot(p.x-x,p.y-y)})).sort((a,b)=>a.d-b.d)[0];
 if(hit&&hit.d<radius*S){const p=rows[hit.i];return {i:hit.i,text:'실측 '+p.t.toFixed(2)+' mm · Z '+p.zMeasured.toFixed(1)+' mm · θ '+p.theta.toFixed(1)+'°'};}
 const k=y*w+x,d=depth[k];if(!Number.isFinite(d)||surfaceKinds[k]!==0)return null;
 const sx=(x+.5-w/2)*d/(1.207*h),sy=(h/2-y-.5)*d/(1.207*h);
 const world=right.map((v,i)=>v*sx+up[i]*sy+toward[i]*(distance-d));
 const z=m.L/2-world[1],a=(Math.atan2(world[2],world[0])*180/Math.PI+360)%360,t=m.sample(a,z);
 if(t===null)return null;
 return {i:-1,text:'보간 '+t.toFixed(2)+' mm · Z '+z.toFixed(1)+' mm · θ '+a.toFixed(1)+'°'};
}
function showReading(e,r){
 const out=$('hoverReading'),box=c.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
 out.textContent=r.text;out.hidden=false;
 const half=out.offsetWidth/2+6,below=y-out.offsetHeight-16<0;
 out.style.left=Math.max(half,Math.min(box.width-half,x))+'px';out.style.top=y+'px';
 out.classList.toggle('below',below);
}
function hideReading(){pinned=false;$('hoverReading').hidden=true;$('hoverReading').classList.remove('pinned');}
function hover(e){const r=reading(e,5);if(r){pinned=false;$('hoverReading').classList.remove('pinned');showReading(e,r);}else if(!pinned)$('hoverReading').hidden=true;}
c.onpointerleave=()=>{if(!pinned)$('hoverReading').hidden=true;};
c.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,yaw,elev};c.setPointerCapture(e.pointerId);};
c.onpointermove=e=>{
 if(!drag){hover(e);return;}
 if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=5){fast=true;clearTimeout(settleTimer);hideReading();}
 yaw=drag.yaw-(e.clientX-drag.x)*.008;elev=Math.max(-1.57,Math.min(1.57,drag.elev+(e.clientY-drag.y)*.008));queue();
};
c.onpointerup=e=>{
 if(drag&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5){
  const r=reading(e,12);
  if(r){if(r.i>=0)select(r.i);showReading(e,r);pinned=true;$('hoverReading').classList.add('pinned');}
  else hideReading();
 }
 drag=null;if(fast)settle();
};
c.onpointercancel=()=>{drag=null;if(fast)settle();};
c.onwheel=e=>{e.preventDefault();zoom=Math.max(.4,Math.min(2,zoom*Math.exp(-e.deltaY*.001)));fast=true;hideReading();queue();settle();};
$('resetView').onclick=reset;$('viewEnd').onclick=()=>{hideReading();elev=Math.PI/2;queue();};$('viewSide').onclick=()=>{hideReading();elev=0;queue();};
$('material').onchange=queue;$('pointsVisible').onchange=queue;$('dimensionsVisible').onchange=queue;
$('cutaway').onchange=e=>{cut=+e.target.value;rebuild();};
$('exaggeration').onchange=e=>{ex=+e.target.value;$('scaleNote').textContent=ex===1?'실제 비율 ×1':`두께 변화 ×${ex} 강조 · 수치·색상은 실측값`;rebuild();};
$('pointPicker').onchange=e=>select(+e.target.value,true);
$('saveImage').onclick=()=>{if(!m)return;clearTimeout(settleTimer);fast=false;draw();c.toBlob(b=>{const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='PipeMatch_3D.png';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});};
new ResizeObserver(queue).observe(c);

return {
 select,
 locate(a,z){select(-1);target=[a,z];yaw=Math.PI/2-a*Math.PI/180;elev=0;zoom=1;cut=0;$('cutaway').value='0';rebuild();},
 update(data,L,id,od,blocked=[]){
  rows=data;m=PipeGeometry.model(data,L,id,od,blocked);
  $('pointPicker').replaceChildren();
  const op=document.createElement('option');op.value=-1;op.textContent='측정점 선택';$('pointPicker').append(op);
  rows.forEach((r,i)=>{const o=document.createElement('option');o.value=i;o.textContent=`${r.extra?'추가':r.group+'층'} ${r.n}번 · Z ${r.zMeasured.toFixed(2)} · ${r.theta.toFixed(2)}°`;$('pointPicker').append(o);});
  $('legendMin').textContent=m.lo.toFixed(3)+' mm';$('legendMax').textContent=m.hi.toFixed(3)+' mm';
  $('viewStatus').textContent=`${rows.length}개 실측점 · 열린 내벽·외벽`;
  select(-1);rebuild();reset();
 },
 clear(){m=null;rows=[];ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);}
};
})();

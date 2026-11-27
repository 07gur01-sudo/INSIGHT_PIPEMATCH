const $=id=>document.getElementById(id);let encoder=null,reports=[],additional=[];let logText='',excel=[],parsed=null,mapping=[],matches=[],rows=[],busy=false;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notice(s,error=false){$('notice').textContent=s;$('notice').className=error?'error':'';}
function invalidate(){$('extraFile').disabled=true;PipeViewer.clear();parsed=null;rows=[];additional=[];$('extraThick').disabled=true;resetExtraInputs();extraStatus('');$('results').hidden=true;$('download').disabled=true;}
function setBusy(v){busy=v;for(const id of ['run','demo','logFile','excelFile'])$(id).disabled=v;for(const id of ['extraFile','extraThick'])$(id).disabled=v||!rows.length;}
$('logFile').onchange=async e=>{invalidate();const f=e.target.files[0];logText='';encoder=null;if(!f)return;setBusy(true);try{
 if(f.size>20e6)throw Error('20MB 이하 파일을 선택하세요.');
 if(/\.xlsx$/i.test(f.name))encoder=positionRecords(await readXlsx(await f.arrayBuffer()));
 else logText=await f.text();
 $('logName').textContent=f.name;notice('엔코더 위치를 불러왔습니다.');
 }catch(e){notice(e.message,true);}finally{setBusy(false);if((encoder||logText)&&reports.length)$('run').click();}};
$('excelFile').onchange=async e=>{invalidate();reports=[];excel=[];const files=Array.from(e.target.files);if(!files.length)return;setBusy(true);notice('엑셀의 측정번호와 두께를 읽고 있습니다…');try{const all=[];for(const f of files){if(!/\.xlsx$/i.test(f.name)||f.size>20e6)throw Error('20MB 이하 XLSX 파일만 지원합니다.');const sheets=await readXlsx(await f.arrayBuffer()),g=PipeCore.parseCells(sheets,f.name);if(!g.length)throw Error(`${f.name}: [1]:5.23 형식의 두께를 찾지 못했습니다.`);all.push(...g);}reports=all;excel=all;$('excelName').textContent=files.map(f=>f.name).join(' · ')+` / ${excel.length}개 보고서 구간`;notice('엑셀을 불러왔습니다. 좌표·두께 매칭을 눌러주세요.');}catch(e){excel=[];notice(e.message,true);}finally{setBusy(false);if((encoder||logText)&&reports.length)$('run').click();}};
for(const id of ['zt','at','offset','length','start','end','inner','outer'])$(id).onchange=()=>{invalidate();notice('좌표 설정이 변경되었습니다. 다시 매칭해 주세요.');};
$('run').onclick=()=>{if(busy)return;if((!logText&&!encoder)||!reports.length){notice('엔코더 파일과 두께 엑셀을 모두 선택해 주세요.',true);return;}const z=+$('zt').value,a=+$('at').value;if(!$('zt').value||!$('at').value||!Number.isFinite(z)||!Number.isFinite(a)||z<0||a<0||z>10||a>10){notice('허용 오차는 0~10 범위로 입력하세요.',true);return;}if(!$('offset').value||!Number.isFinite(+$('offset').value)){notice('측정 위치 보정값을 입력하세요.',true);return;}if(!Number.isFinite(+$('length').value)||+$('length').value<=+$('start').value + +$('end').value){notice('전체 길이는 양 끝 미측정 길이의 합보다 커야 합니다.',true);return;}if(+$('inner').value<=0||+$('outer').value<=+$('inner').value||+$('start').value<0||+$('end').value<0){notice('내경·외경 및 미측정 길이를 확인하세요.',true);return;}try{
 parsed=encoder?groupPositions(encoder,z):PipeCore.parseLog(logText,z,a);
 excel=encoder?splitThickness(parsed,reports):reports;
 }catch(e){invalidate();notice(e.message,true);return;}
 mapping=parsed.groups.map((g,i)=>parsed.groups.length===excel.length?i:-1);render();};
function render(){matches=PipeCore.match(parsed,excel,mapping);for(const m of matches){if(m.g.points.some(p=>p.z+(+$('offset').value)<+$('start').value-1e-6||p.z+(+$('offset').value)>+$('length').value-+$('end').value+1e-6)){m.issues.push('측정 위치가 허용 구간 '+$('start').value+' ~ '+(+$('length').value-+$('end').value)+' mm 밖에 있습니다. 보정값·전체 길이를 확인하세요.');m.rows=[];}}rows=matches.flatMap(m=>m.rows).map(r=>({...r,zMeasured:r.z+(+$('offset').value)}));const unused=excel.length-new Set(mapping.filter(x=>x>=0)).size,issues=matches.filter(m=>m.issues.length).length;$('results').hidden=false;$('extraFile').disabled=$('extraThick').disabled=!rows.length;$('pointCount').textContent=parsed.points.length;$('groupCount').textContent=parsed.groups.length;$('matchedCount').textContent=rows.length;$('issueCount').textContent=issues+unused;flagIssues(issues+unused);const notes=[];if(parsed.errors.length)notes.push(...parsed.errors);if(parsed.groups.length!==excel.length)notes.push(`묶음 수가 다릅니다: Z층 ${parsed.groups.length} / 엑셀 ${excel.length}. 각 층의 엑셀 묶음을 직접 선택해 주세요.`);if(unused)notes.push(`연결되지 않은 엑셀 묶음 ${unused}개.`);if(issues)notes.push(`확인이 필요한 Z층 ${issues}개는 결과에서 제외됩니다.`);notice(notes.length?notes.join('\n'):'모든 묶음의 개수가 일치합니다. 엔코더 측정 순서로 두께를 연결했습니다.',!!notes.length);
$('groups').innerHTML=matches.map((m,i)=>`<tr><td><b>${(m.g.z+(+$('offset').value)).toFixed(2)} mm</b><small>엔코더 ${m.g.z.toFixed(2)} mm · 묶음 ${i+1} · 시작 θ ${m.g.points[0].theta.toFixed(2)}°</small></td><td>${m.g.points.length}</td><td><select ${encoder?"disabled":""} aria-label="${i+1}번째 Z층의 엑셀 묶음" data-group="${i}"><option value="-1">연결할 묶음 선택</option>${excel.map((e,j)=>`<option value="${j}" ${mapping[i]===j?'selected':''}>${j+1}. ${esc(e.file)} · ${esc(e.sheet)} · ${e.items[0].cell} (${e.items.length}점)</option>`).join('')}</select></td><td class="${m.issues.length?'warn':'ok'}">${m.issues.length?esc([...new Set(m.issues)].join(' / ')):'● 연결 완료'}</td></tr>`).join('');for(const s of $('groups').querySelectorAll('select'))s.onchange=()=>{mapping[+s.dataset.group]=+s.value;render();};
$('rows').innerHTML=rows.slice(0,2000).map((r,i)=>`<tr data-i="${i}"><td>${r.group}</td><td>${r.n}</td><td>${r.z.toFixed(2)}</td><td>${r.zMeasured.toFixed(2)}</td><td>${(r.rawTheta??r.theta).toFixed(2)}</td><td><b>${r.t.toFixed(3)}</b></td><td>${esc(r.file)}<small>${esc(r.sheet)}!${esc(r.cell)}</small></td><td>${r.line}</td></tr>`).join('');$('rowNote').textContent=rows.length>2000?'화면에는 처음 2,000점만 표시합니다. CSV에는 전체 결과가 저장됩니다.':`총 ${rows.length}개 측정점 · CSV는 Excel에서 열 수 있습니다.`;$('download').disabled=!rows.length;$('download').textContent=issues||unused?'정상 매칭분 CSV 다운로드 ↓':'결과 CSV 다운로드 ↓';const viewRows=[...rows,...additional];draw();updateAlerts(viewRows);PipeViewer.update(viewRows,+$('length').value,+$('inner').value,+$('outer').value,matches.filter(m=>m.issues.length).map(m=>m.g.z+(+$('offset').value)));}
function draw(){const c=$('plot'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.font='12px sans-serif';if(!rows.length){ctx.fillStyle='#81948a';ctx.fillText('연결이 완료된 측정점이 여기에 표시됩니다.',40,160);$('range').textContent='실측 두께';return;}let zs=rows.map(r=>r.zMeasured),ts=rows.map(r=>r.t),minZ=0,maxZ=+$('length').value,minT=Math.min(...ts),maxT=Math.max(...ts);if(maxZ===minZ){minZ-=1;maxZ+=1;}const x=t=>65+t/360*(w-105),y=z=>35+(z-minZ)/(maxZ-minZ)*(h-85);ctx.fillStyle='#eef1f4';ctx.fillRect(65,y(0),w-105,y(+$('start').value)-y(0));ctx.fillRect(65,y(maxZ-+$('end').value),w-105,y(maxZ)-y(maxZ-+$('end').value));ctx.fillStyle='#8492a0';ctx.fillText('시작 미측정 구간',80,y(0)+17);ctx.fillText('끝 미측정 구간',80,y(maxZ-+$('end').value)+17);ctx.strokeStyle='#e6eaee';ctx.fillStyle='#5a6876';for(let t=0;t<=360;t+=60){ctx.beginPath();ctx.moveTo(x(t),30);ctx.lineTo(x(t),h-45);ctx.stroke();ctx.fillText(t+'°',x(t)-10,h-20);}for(let i=0;i<=4;i++){const z=minZ+(maxZ-minZ)*i/4;ctx.beginPath();ctx.moveTo(65,y(z));ctx.lineTo(w-40,y(z));ctx.stroke();ctx.fillText(z.toFixed(1),12,y(z)+4);}ctx.fillText('Z mm',12,18);for(const r of rows){const f=(r.t-minT)/(maxT-minT||1);ctx.fillStyle='rgb('+PipeGeometry.color(r.t,minT,maxT).map(v=>Math.round(v*255)).join(',')+')';ctx.beginPath();ctx.arc(x(r.theta),y(r.zMeasured),5,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#ffffff';ctx.stroke();}$('range').textContent=`빨강 얇음 → 파랑 두꺼움 · ${minT.toFixed(2)}–${maxT.toFixed(2)} mm`;}
function csvCell(v){let s=String(v);if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
$('download').onclick=()=>{if(!rows.length)return;const data=[['group','measurement_no','encoder_z_mm','measurement_z_mm','z_offset_mm','theta_deg','thickness_mm','mode','source_file','sheet','cell','position_row','encoder_time_s','encoder_index'],...rows.map(r=>[r.group,r.n,r.z,r.zMeasured,+$('offset').value,r.rawTheta??r.theta,r.t,r.mode??'XLSX',r.file,r.sheet,r.cell,r.line,r.time??'',r.index??''])];const url=URL.createObjectURL(new Blob(['\ufeff'+data.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='pipe_matched_measurements.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('demo').onclick=()=>{invalidate();$('logFile').value='';$('excelFile').value='';let lines=[],cells=[];Array.from({length:10},(_,i)=>i*400/9).forEach((z,g)=>{for(let j=0;j<16;j++){const theta=j===0?0:Math.round((j*22.5+(j%2?.32:-.15))*100)/100;lines.push('STOP DETECTED',`Z: ${z.toFixed(2)} mm | Theta: ${theta.toFixed(2)} deg | Mode: THETA`);cells.push({ref:`${String.fromCharCode(65+j%6)}${5+g*3+Math.floor(j/6)}`,value:`[${j+1}]:${(5.15-1.65*Math.exp(-(((g-4.5)/1.7)**2)-((j-3)/2.3)**2)+.1*Math.sin(j*.8+g*.5)).toFixed(2)}`});}});$('length').value='500';$('offset').value='50';$('start').value='50';$('end').value='50';encoder=null;additional=[];logText=lines.join('\n');excel=PipeCore.parseCells([{name:'예제 Report',cells}],'예제_두께.xlsx');reports=excel;$('logName').textContent='예제_엔코더.txt · 가상 데이터';$('excelName').textContent='예제_두께.xlsx · 가상 데이터';$('run').click();};

function updateAlerts(points){
 updateSummary(points);
 const box=$('alerts'),limit=$('threshold').valueAsNumber;
 box.replaceChildren();
 if(!(limit>0)){box.textContent='양수 기준값을 입력하세요.';return;}
 const warned=points.filter(p=>p.t<limit).sort((a,b)=>a.t-b.t);
 const summary=document.createElement('p');
 summary.textContent='기준 미만 실측 '+warned.length+'점';box.append(summary);
 function action(label,p){
   const b=document.createElement('button');b.type='button';b.textContent=label;
   b.onclick=()=>PipeViewer.select(points.indexOf(p),true);box.append(b);
 }
 for(const p of warned)action('경고 '+p.t.toFixed(2)+' mm · Z '+p.zMeasured.toFixed(1)+' / '+p.theta.toFixed(1)+'°',p);
 const edges=[];
 const rings=new Map();
 for(const p of points){const z=p.zMeasured;if(!rings.has(z))rings.set(z,[]);rings.get(z).push(p);}
 function edge(p,q){
   if(!q||q===p)return;
   const angle=((q.theta-p.theta+540)%360)-180,dz=q.zMeasured-p.zMeasured;
   const distance=Math.hypot(angle*Math.PI/180*(+$('outer').value/2),dz);
   if(distance<0.01)return;
   const delta=Math.abs(q.t-p.t),z=(q.zMeasured+p.zMeasured)/2,a=(p.theta+angle/2+360)%360;
   if(delta<0.01||points.some(r=>Math.abs(r.zMeasured-z)<.01&&Math.abs(((r.theta-a+540)%360)-180)<.01))return;
   edges.push({score:delta/distance,z,a,delta,p:p.t<q.t?p:q});
 }
 let last=[];
 for(const [,ring] of [...rings].sort((a,b)=>a[0]-b[0])){
   ring.sort((a,b)=>a.theta-b.theta);
   ring.forEach((p,i)=>{if(ring.length>1)edge(p,ring[(i+1)%ring.length]);if(last.length)edge(p,last.reduce((a,b)=>Math.abs(((b.theta-p.theta+540)%360)-180)<Math.abs(((a.theta-p.theta+540)%360)-180)?b:a));});last=ring;
 }
 const best=edges.sort((a,b)=>b.score-a.score)[0];
 if(best){const hint=document.createElement('p');hint.textContent='추가 측정 추천 · Z '+best.z.toFixed(2)+' mm / θ '+best.a.toFixed(1)+'° (인접 실측 차이 '+best.delta.toFixed(2)+' mm, 거리당 변화 최대)';box.append(hint);const b=document.createElement('button');b.textContent='추천 위치 보기';b.onclick=()=>PipeViewer.locate(best.a,best.z);box.append(b);}
}
$('threshold').oninput=()=>updateAlerts([...rows,...additional]);
// 추가 측정: 엔코더 위치 파일 + 두께 엑셀을 순서대로 연결한다.
// Z·Theta·Thickness를 한 파일에 적은 엑셀은 위치 칸에 넣으면 바로 반영한다.
let extraPos=null,extraThk=null;
const EXTRA_HINT={extraPosName:'XLSX 또는 TXT 선택',extraThickName:'XLSX 파일 선택'};
function resetExtraInputs(){extraPos=null;extraThk=null;for(const id of ['extraFile','extraThick'])$(id).value='';for(const id in EXTRA_HINT)$(id).textContent=EXTRA_HINT[id];}
function extraStatus(text,error=false){$('extraStatus').textContent=text;$('extraStatus').className=error?'error':'';}
function addExtra(batch){
 const model=PipeGeometry.model(rows,+$('length').value,+$('inner').value,+$('outer').value,matches.filter(m=>m.issues.length).map(m=>m.g.z+(+$('offset').value)));
 for(const p of batch)if(model.sample(p.theta,p.zMeasured)===null)throw Error(p.file+' '+p.cell+': Z '+p.zMeasured.toFixed(1)+' mm / θ '+p.theta.toFixed(1)+'° 는 최초 측정 범위 밖입니다.');
 const byPosition=new Map();
 for(const p of [...additional,...batch])byPosition.set(p.zMeasured+'|'+p.theta,p);
 additional=[...byPosition.values()];render();
 return batch.length;
}
function pairExtra(){
 if(!extraPos||!extraThk)return false;
 if(extraPos.points.length!==extraThk.items.length)throw Error('추가 위치 '+extraPos.points.length+'점 / 두께 '+extraThk.items.length+'점입니다. 같은 회차의 파일인지 확인하세요.');
 const offset=+$('offset').value;
 const n=addExtra(extraPos.points.map((p,i)=>{const v=extraThk.items[i];return {...p,t:v.t,zMeasured:p.z+offset,extra:true,group:'추가',n:v.n,file:v.file,sheet:v.sheet,cell:v.cell};}));
 resetExtraInputs();
 extraStatus('이번에 '+n+'점 연결 · 추가 위치 누적 '+additional.length+'점. 같은 좌표는 최근 값으로 표면을 갱신합니다.');
 return true;
}
async function extraChange(e,read){
 const field=e.target,files=[...field.files];if(!files.length)return;
 setBusy(true);
 try{
  for(const f of files)if(f.size>20e6)throw Error('20MB 이하 파일을 선택하세요.');
  await read(files);
  if(!pairExtra()&&(extraPos||extraThk))extraStatus(extraPos?'위치 '+extraPos.points.length+'점을 읽었습니다. 두께 엑셀을 넣어 주세요.':'두께 '+extraThk.items.length+'점을 읽었습니다. 엔코더 위치 파일을 넣어 주세요.');
 }catch(err){extraStatus(err.message,true);}
 finally{setBusy(false);}
}
$('extraFile').onchange=e=>extraChange(e,async([f])=>{
 extraPos=null;$('extraPosName').textContent=EXTRA_HINT.extraPosName;
 let points;
 if(/\.xlsx$/i.test(f.name)){
  const sheets=await readXlsx(await f.arrayBuffer());
  let combined=null;
  try{combined=positionRecords(sheets,true);}catch(err){if(!/^열 제목/.test(err.message))throw err;}
  if(combined){
   const n=addExtra(combined.map(p=>({...p,t:p.thickness,zMeasured:p.z,extra:true,group:'추가',n:p.line,file:f.name,cell:'행 '+p.line})));
   $('extraFile').value='';
   extraStatus('이번에 '+n+'점 반영 · 추가 위치 누적 '+additional.length+'점. 같은 좌표는 최근 값으로 표면을 갱신합니다.');
   return;
  }
  points=positionRecords(sheets);
 }else{
  const log=PipeCore.parseLog(await f.text(),+$('zt').value,360);
  if(log.errors.length)throw Error(log.errors[0]);
  points=log.points;
 }
 extraPos={points};$('extraPosName').textContent=f.name+' / '+points.length+'점';
});
$('extraThick').onchange=e=>extraChange(e,async files=>{
 extraThk=null;$('extraThickName').textContent=EXTRA_HINT.extraThickName;
 const items=[];
 for(const f of files){
  if(!/\.xlsx$/i.test(f.name))throw Error('XLSX 파일만 지원합니다.');
  const groups=PipeCore.parseCells(await readXlsx(await f.arrayBuffer()),f.name);
  if(!groups.length)throw Error(f.name+': [1]:5.23 형식의 두께를 찾지 못했습니다.');
  for(const g of groups)for(const it of g.items){if(!(it.t>0))throw Error(f.name+' '+it.cell+': 두께가 양수가 아닙니다.');items.push({...it,file:f.name,sheet:g.sheet});}
 }
 extraThk={items};$('extraThickName').textContent=files.map(f=>f.name).join(' · ')+' / '+items.length+'점';
});

// 결과 맨 위 요약 카드: 측정점 수, 최소·최대 두께와 그 위치, 경고 기준 미만 점 수
function updateSummary(points){
 const limit=$('threshold').valueAsNumber,nominal=(+$('outer').value-+$('inner').value)/2;
 const first=points.filter(p=>!p.extra),layers=new Map();
 for(const p of first)layers.set(p.group,(layers.get(p.group)||0)+1);
 const counts=[...layers.values()],even=counts.length&&counts.every(n=>n===counts[0]),extra=points.length-first.length;
 $('sumCount').textContent=points.length;
 $('sumCountNote').textContent=(even?counts.length+'개 층 × '+counts[0]+'점':counts.length+'개 층')+(extra?' + 추가 '+extra+'점':'');
 let lo=null,hi=null;
 for(const p of points){if(!lo||p.t<lo.t)lo=p;if(!hi||p.t>hi.t)hi=p;}
 for(const [id,p] of [['sumMin',lo],['sumMax',hi]]){
  $(id).textContent=p?p.t.toFixed(3):'–';
  $(id+'Note').textContent=p?'Z '+p.zMeasured.toFixed(1)+' mm · θ '+p.theta.toFixed(1)+'°':'매칭된 측정점 없음';
  $(id+'Card').disabled=!p;
  $(id+'Card').onclick=()=>showPoint(points.indexOf(p));
 }
 const ok=limit>0,under=ok?points.filter(p=>p.t<limit).length:0;
 $('sumWarn').textContent=ok?under:'–';
 $('sumWarnNote').textContent=ok?limit+' mm 미만 실측점 · 공칭 '+nominal.toFixed(2)+' mm':'경고 기준을 입력하세요';
 $('sumWarnCard').classList.toggle('alert',under>0);
}

// 결과 탭: 3D 파이프 / 두께 전개도 / 층별 연결 / 측정값
function showTab(name){
 for(const b of document.querySelectorAll('.tabs [data-tab]'))b.setAttribute('aria-selected',String(b.dataset.tab===name));
 for(const p of document.querySelectorAll('[data-pane]'))p.hidden=p.dataset.pane!==name;
}
for(const b of document.querySelectorAll('.tabs [data-tab]'))b.onclick=()=>showTab(b.dataset.tab);
function showPoint(i){if(i<0)return;showTab('model');PipeViewer.select(i,true);}
// 확인이 필요한 층이 있으면 탭에 개수를 표시하고, 매칭된 점이 하나도 없으면 층별 연결 탭을 연다
function flagIssues(n){$('tabIssue').hidden=!n;$('tabIssue').textContent=n;if(n&&!rows.length)showTab('groups');else if(!n&&document.querySelector('[data-pane="groups"]').hidden===false&&!encoder)showTab('model');}
$('rows').onclick=e=>{const tr=e.target.closest('tr[data-i]');if(tr)showPoint(+tr.dataset.i);};
// 전개도에서 가장 가까운 측정점을 눌러 3D로 이동
$('plot').onclick=e=>{
 if(!rows.length)return;
 const c=$('plot'),box=c.getBoundingClientRect(),px=(e.clientX-box.left)*c.width/box.width,py=(e.clientY-box.top)*c.height/box.height,L=+$('length').value;
 let best=-1,dist=18;
 rows.forEach((r,i)=>{const d=Math.hypot(65+r.theta/360*(c.width-105)-px,35+r.zMeasured/L*(c.height-85)-py);if(d<dist){dist=d;best=i;}});
 showPoint(best);
};

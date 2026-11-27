(function(root){
function parseLog(text,zt=.5,at=1){
 const points=[],errors=[];let pending=null;
 text.split(/\r?\n/).forEach((line,i)=>{
 if(/STOP DETECTED/i.test(line)){if(pending!==null)errors.push(`${pending}행 STOP에 좌표가 없습니다.`);pending=i+1;return;}
 const m=line.match(/Z:\s*([-+]?\d+(?:\.\d+)?)\s*mm\s*\|\s*Theta:\s*([-+]?\d+(?:\.\d+)?)\s*deg\s*\|\s*Mode:\s*(Z|THETA)\b/i);
 if(m){if(pending===null){errors.push(`${i+1}행: STOP 없는 좌표입니다.`);return;}const z=+m[1],theta=+m[2];if(theta<0||theta>=360){errors.push(`${i+1}행: θ는 0 이상 360 미만이어야 합니다.`);}points.push({z,theta,mode:m[3].toUpperCase(),line:i+1});pending=null;}
 else if(/Z:|Theta:/i.test(line)){errors.push(`${i+1}행 좌표 형식을 읽지 못했습니다.`);pending=null;}
 });if(pending!==null)errors.push(`${pending}행 STOP에 좌표가 없습니다.`);
 const groups=[];for(const p of points){let g=groups.at(-1);if(!g||Math.abs(p.z-g.z)>zt){g={z:p.z,points:[],issues:[]};groups.push(g);if(Math.min(p.theta,360-p.theta)>at)g.issues.push('시작 각도가 0°가 아닙니다.');}g.points.push(p);}
 if(!points.length)errors.push('STOP 뒤의 유효한 좌표를 찾지 못했습니다.');return {groups,errors,points};
}
function parseCells(sheets,file){const groups=[];for(const s of sheets){let g=null;for(const c of s.cells){const re=/\[\s*(\d+)\s*\]\s*[:：]\s*([-+]?\d+(?:\.\d+)?)/g;let m;while((m=re.exec(String(c.value)))){const n=+m[1],t=+m[2];if(n===1||!g){g={file,sheet:s.name,items:[],issues:[]};groups.push(g);if(n!==1)g.issues.push('1번으로 시작하지 않습니다.');}if(n!==g.items.length+1)g.issues.push(`${c.ref}: 측정번호가 연속되지 않습니다.`);if(t<=0)g.issues.push(`${c.ref}: 두께가 양수가 아닙니다.`);g.items.push({n,t,cell:c.ref});}}}return groups;}
function match(log,excel,map){const used=map.filter(x=>x>=0);return log.groups.map((g,i)=>{const e=excel[map[i]],issues=[...g.issues,...log.errors];if(!e)issues.push('엑셀 묶음을 선택하세요.');else {issues.push(...e.issues);if(used.filter(x=>x===map[i]).length>1)issues.push('같은 엑셀 묶음이 중복 연결되었습니다.');if(e.items.length!==g.points.length)issues.push(`개수 불일치: 좌표 ${g.points.length} / 두께 ${e.items.length}`);}return {g,e,issues,rows:issues.length?[]:g.points.map((p,j)=>({...p,...e.items[j],group:i+1,file:e.items[j].file??e.file,sheet:e.items[j].sheet??e.sheet}))};});}
root.PipeCore={parseLog,parseCells,match};if(typeof module!=='undefined')module.exports=root.PipeCore;
})(globalThis);

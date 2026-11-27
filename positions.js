function tableRows(sheet) {
  const result = new Map();
  for (const {ref,value} of sheet.cells) {
    if (!String(value ?? '').trim()) continue;
    const [,col,row] = ref.match(/^([A-Z]+)(\d+)$/);
    if (!result.has(+row)) result.set(+row,{});
    result.get(+row)[col] = String(value).trim();
  }
  return [...result.entries()].sort((a,b)=>a[0]-b[0]);
}
function positionRecords(sheets, supplemental=false) {
  const records=[];
  const required=supplemental?['z','theta','thickness']:['index','time','z','theta'];
  const aliases={z:['z','zmm','측정z'],theta:['theta','thetadeg','각도'],thickness:['thickness','thicknessmm','두께','두께mm'],index:['index'],time:['time','times']};
  for(const sheet of sheets){
    let columns=null;
    for(const [line,row] of tableRows(sheet)){
      const found={};
      for(const [col,value] of Object.entries(row)){
        const label=value.toLowerCase().replace(/θ/g,'theta').replace(/[\s_()°]/g,'');
        for(const key of required) if(aliases[key].includes(label)) found[key]=col;
      }
      if(required.every(k=>found[k])){columns=found;continue;}
      if(!columns)continue;
      const p={line,sheet:sheet.name};
      for(const key of required){
        const raw=row[columns[key]];
        if(!raw||!Number.isFinite(Number(raw)))throw Error(sheet.name+' '+line+'행의 '+key+' 값을 확인하세요.');
        p[key]=Number(raw);
      }
      if(p.thickness<=0)throw Error(line+'행의 두께는 양수여야 합니다.');
      p.rawTheta=p.theta;
      p.theta=((p.theta%360)+360)%360;
      records.push(p);
    }
  }
  if(!records.length)throw Error('열 제목을 확인하세요. 필요한 열: '+required.join(', '));
  return supplemental?records:records.sort((a,b)=>a.time-b.time||a.index-b.index);
}
function groupPositions(points,tolerance){
  const groups=[];
  for(const point of points){
    let group=groups.at(-1);
    if(!group||Math.abs(group.z-point.z)>tolerance){
      group={z:point.z,points:[],issues:[]};groups.push(group);
    }
    group.points.push(point);
  }
  return {groups,points,errors:[]};
}
function splitThickness(parsed,reports){
  const values=reports.flatMap(g=>g.items.map(item=>({...item,file:g.file,sheet:g.sheet})));
  if(values.length!==parsed.points.length)throw Error('위치 '+parsed.points.length+'점 / 두께 '+values.length+'점입니다. 같은 회차의 파일인지 확인하세요.');
  const issue=reports.flatMap(g=>g.issues)[0];
  if(issue)throw Error(issue);
  let offset=0;
  return parsed.groups.map(group=>{
    const items=values.slice(offset,offset+group.points.length);
    offset+=items.length;
    return {file:items[0].file,sheet:items[0].sheet,items,issues:[]};
  });
}

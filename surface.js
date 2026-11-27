// Periodic Delaunay triangulation of the measured surface in arc length and axial distance.
function refinedSurface(records,radius) {
  const period=2*Math.PI*radius,unique=new Map();
  for(const p of records)unique.set(p.theta+'|'+p.zMeasured,p);
  const points=[];
  for(const shift of [-period,0,period])for(const p of unique.values())
    points.push({x:p.theta/360*period+shift,y:p.zMeasured,t:p.t});
  const extent=Math.max(period*2,...points.map(p=>Math.abs(p.y)),1)*16;
  const vertex=(x,y)=>({x,y});
  function triangle(a,b,c){
    const u=b.x-a.x,v=b.y-a.y,s=c.x-a.x,t=c.y-a.y,d=2*(u*t-v*s);
    if(Math.abs(d)<1e-10)return null;
    const x=((u*u+v*v)*t-(s*s+t*t)*v)/d,y=(u*(s*s+t*t)-s*(u*u+v*v))/d;
    return {a,b,c,x:a.x+x,y:a.y+y,r2:x*x+y*y,d:d/2};
  }
  const hull=[vertex(-extent,-extent),vertex(extent,-extent),vertex(0,extent)];
  let triangles=[triangle(...hull)];
  for(const p of points){
    const edges=new Map(),kept=[];
    for(const f of triangles){
      if((p.x-f.x)**2+(p.y-f.y)**2>f.r2+1e-8){kept.push(f);continue;}
      for(const [a,b] of [[f.a,f.b],[f.b,f.c],[f.c,f.a]]){
        const key=[a.x+','+a.y,b.x+','+b.y].sort().join('|');
        if(edges.has(key))edges.delete(key);else edges.set(key,[a,b]);
      }
    }
    for(const [a,b] of edges.values()){const f=triangle(a,b,p);if(f)kept.push(f);}
    triangles=kept;
  }
  const bins=new Map(),size=Math.max(1,period/24);
  for(const f of triangles){
    const vs=[f.a,f.b,f.c];if(vs.some(v=>v.t===undefined))continue;
    const xs=vs.map(p=>p.x/size),ys=vs.map(p=>p.y/size);
    for(let i=Math.max(0,Math.floor(Math.min(...xs)));i<=Math.min(24,Math.floor(Math.max(...xs)));i++)
      for(let j=Math.floor(Math.min(...ys));j<=Math.floor(Math.max(...ys));j++){
        const key=i+','+j;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(f);
      }
  }
  return (angle,z)=>{
    const x=((angle%360+360)%360)/360*period;
    for(const {a,b,c,d} of bins.get(Math.floor(x/size)+','+Math.floor(z/size))||[]){
      const u=((x-a.x)*(c.y-a.y)-(z-a.y)*(c.x-a.x))/d;
      const v=((b.x-a.x)*(z-a.y)-(b.y-a.y)*(x-a.x))/d;
      if(Math.min(u,v,1-u-v)>=-1e-8)return a.t+(b.t-a.t)*u+(c.t-a.t)*v;
    }
    return null;
  };
}

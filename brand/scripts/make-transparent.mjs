import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2];
const ICON = 'data:image/png;base64,' + readFileSync(`${dir}/icon-black.png`).toString('base64');
const port = 9700 + Math.floor(Math.random() * 200);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--no-first-run', `--user-data-dir=${dir}/prof2`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws; for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await sleep(200); }
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
const out = await ev(`(async()=>{
  const im=new Image(); im.src=${JSON.stringify(ICON)}; await im.decode();
  const W=im.width,H=im.height; const c=document.createElement('canvas'); c.width=W; c.height=H; const g=c.getContext('2d'); g.drawImage(im,0,0);
  const d=g.getImageData(0,0,W,H), px=d.data;
  const lum=i=>Math.max(px[i],px[i+1],px[i+2]);
  // The black hole's interior: flood fill dark pixels from seeds on both sides of the line.
  const T=10, mask=new Uint8Array(W*H);
  const fill=(sx,sy)=>{ const st=[sy*W+sx]; while(st.length){ const p=st.pop(); if(mask[p]) continue; if(lum(p*4)>T) continue; mask[p]=1; const x=p%W,y=(p/W)|0; if(x>0)st.push(p-1); if(x<W-1)st.push(p+1); if(y>0)st.push(p-W); if(y<H-1)st.push(p+W);} };
  const seeds=[[520,420],[700,750],[450,600],[800,500]];
  for(const [x,y] of seeds) fill(x,y);
  let area=0, minx=W,maxx=0,miny=H,maxy=0; for(let p=0;p<W*H;p++) if(mask[p]){area++;const x=p%W,y=(p/W)|0; if(x<minx)minx=x; if(x>maxx)maxx=x; if(y<miny)miny=y; if(y>maxy)maxy=y;}
  // Fit a circle to the hole's left, right and bottom edges (the top meets the ring's gradient).
  const pts=[];
  for(let y=380;y<=880;y+=4){ let l=-1,r=-1; for(let x=0;x<W;x++) if(mask[y*W+x]){ if(l<0)l=x; r=x; } if(l>=0){pts.push([l,y]); pts.push([r,y]);} }
  for(let x=380;x<=860;x+=4){ let bt=-1; for(let y=H-1;y>=0;y--) if(mask[y*W+x]){bt=y;break;} if(bt>=0) pts.push([x,bt]); }
  // Kasa least squares: x^2+y^2 + D x + E y + F = 0
  let sxx=0,sxy=0,syy=0,sx=0,sy=0,n=pts.length,sxz=0,syz=0,sz=0;
  for(const [x,y] of pts){const z=x*x+y*y; sxx+=x*x; sxy+=x*y; syy+=y*y; sx+=x; sy+=y; sxz+=x*z; syz+=y*z; sz+=z;}
  const A=[[sxx,sxy,sx],[sxy,syy,sy],[sx,sy,n]], B=[-sxz,-syz,-sz];
  const det=(M)=>M[0][0]*(M[1][1]*M[2][2]-M[1][2]*M[2][1])-M[0][1]*(M[1][0]*M[2][2]-M[1][2]*M[2][0])+M[0][2]*(M[1][0]*M[2][1]-M[1][1]*M[2][0]);
  const dA=det(A), sol=[0,1,2].map(k=>det(A.map((row,i)=>row.map((v,j)=>j===k?B[i]:v)))/dA);
  const cx=-sol[0]/2, cy=-sol[1]/2, R=Math.sqrt(cx*cx+cy*cy-sol[2]);
  let res=0; for(const [x,y] of pts) res=Math.max(res,Math.abs(Math.hypot(x-cx,y-cy)-R));
  // The grey crescent (the lit underside) is a surface, not light: fit its outer edge as a second circle.
  const cpts=[];
  for(let deg=-10;deg<=140;deg+=2){ const t=deg*Math.PI/180; let far=-1;
    for(let r=R-20;r<R+140;r++){ const x=Math.round(cx+Math.cos(t)*r), y=Math.round(cy+Math.sin(t)*r); if(x<0||y<0||x>=W||y>=H) break; if(lum((y*W+x)*4)>14) far=r; }
    if(far>R+3) cpts.push([cx+Math.cos(t)*far, cy+Math.sin(t)*far]); }
  let qxx=0,qxy=0,qyy=0,qx=0,qy=0,qn=cpts.length,qxz=0,qyz=0,qz=0;
  for(const [x,y] of cpts){const z=x*x+y*y; qxx+=x*x; qxy+=x*y; qyy+=y*y; qx+=x; qy+=y; qxz+=x*z; qyz+=y*z; qz+=z;}
  const A2=[[qxx,qxy,qx],[qxy,qyy,qy],[qx,qy,qn]], B2=[-qxz,-qyz,-qz];
  const d2=det(A2), s2=[0,1,2].map(k=>det(A2.map((row,i)=>row.map((v,j)=>j===k?B2[i]:v)))/d2);
  const ccx=-s2[0]/2, ccy=-s2[1]/2, CR=Math.sqrt(ccx*ccx+ccy*ccy-s2[2]);
  let cres=0; for(const [x,y] of cpts) cres=Math.max(cres,Math.abs(Math.hypot(x-ccx,y-ccy)-CR));
  window.__cres={ccx,ccy,CR,cres,qn};
  const RR=R+1.5;   // reach just under the ring and the crescent, so no light shows between
  for(let p=0;p<W*H;p++){ const i=p*4; const x=p%W,y=(p/W)|0;
    const inHole=Math.min(1,Math.max(0,RR+0.75-Math.hypot(x+0.5-cx,y+0.5-cy)));   // anti-aliased edges
    // The crescent only where it lies beyond the hole, on its lower right (not under the ring's glow).
    const ang=Math.atan2(y-cy,x-cx)*180/Math.PI;
    const inCres=Math.min(1,Math.max(0,CR-0.25-Math.hypot(x+0.5-ccx,y+0.5-ccy))); void ang;
    const inside=Math.max(inHole,inCres);
    const L=lum(i)/255; const a=Math.max(L,inside);
    if(a<=0){px[i+3]=0;continue;}
    if(inside>=1){px[i+3]=255;continue;}           // inside the hole: the original pixels, opaque
    // Outside: light drawn over black becomes light with transparency (un-premultiplied).
    const f=L>0?1/a:0; px[i]=Math.min(255,Math.round(px[i]*f)); px[i+1]=Math.min(255,Math.round(px[i+1]*f)); px[i+2]=Math.min(255,Math.round(px[i+2]*f)); px[i+3]=Math.round(a*255); }
  window.__fit={cx,cy,R,res,n};
  g.putImageData(d,0,0);
  const full=c.toDataURL('image/png');
  // Cropped square around the artwork (centre 625,587; side 1000), for use as an icon.
  const s=document.createElement('canvas'); s.width=s.height=1000; s.getContext('2d').drawImage(c,125,87,1000,1000,0,0,1000,1000);
  // Preview: the cropped icon on black, light grey and white.
  const v=document.createElement('canvas'); v.width=1500; v.height=500; const vg=v.getContext('2d');
  ['#000000','#d9d6cf','#ffffff'].forEach((bg,i)=>{vg.fillStyle=bg; vg.fillRect(i*500,0,500,500); vg.drawImage(s,i*500+10,10,480,480);});
  const z=document.createElement('canvas'); z.width=1200; z.height=400; const zg=z.getContext('2d');
  [['#ffffff',[820,300]],['#d9d6cf',[820,300]],['#ffffff',[230,640]]].forEach(([bg,[sx,sy]],i)=>{zg.fillStyle=bg; zg.fillRect(i*400,0,400,400); zg.drawImage(c,sx,sy,200,200,i*400,0,400,400);});
  window.__zoom=z.toDataURL('image/png');
  return {zoom:window.__zoom, cres:window.__cres, fit:window.__fit, area, box:[minx,miny,maxx,maxy], full, crop:s.toDataURL('image/png'), preview:v.toDataURL('image/png')};
})()`);
for (const k of ['full', 'crop', 'preview', 'zoom']) writeFileSync(`${dir}/out/transparent-${k}.png`, Buffer.from(out[k].split(',')[1], 'base64'));
console.log('hole area', out.area, 'box', out.box, 'fit', JSON.stringify(out.fit), 'crescent', JSON.stringify(out.cres));
ws.close(); chrome.kill();

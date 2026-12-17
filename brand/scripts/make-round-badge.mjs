// node badge.mjs <dir>: renders badge variants as PNG data URLs (512 px) and a tab preview.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2];
const b64 = f => readFileSync(f).toString('base64');
const BLACK = 'data:image/png;base64,' + b64(`${dir}/icon-black.png`);
const TRANS = 'data:image/png;base64,' + b64(`${dir}/out/transparent-full.png`);
const port = 9500 + Math.floor(Math.random() * 90);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--no-first-run', `--user-data-dir=${dir}/prof5`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws; for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await sleep(200); }
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
// Artwork geometry in the 1254 px source: centre of the composition (625,587); dots at (174,817) and (1077,355), r 35.
const out = await ev(`(async()=>{
  const load=async s=>{const i=new Image();i.src=s;await i.decode();return i;};
  const black=await load(${JSON.stringify(BLACK)}), trans=await load(${JSON.stringify(TRANS)});
  const N=512, cx=625, cy=587;
  // Inset: a black disc that holds the whole artwork, dots included (farthest dot edge ~ 541 px from the centre).
  const inset=()=>{const c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d');
    const reach=541+24, k=(N/2)/reach; g.beginPath();g.arc(N/2,N/2,N/2,0,7);g.fillStyle='#000';g.fill();
    g.save();g.beginPath();g.arc(N/2,N/2,N/2,0,7);g.clip();g.drawImage(black,N/2-cx*k,N/2-cy*k,1254*k,1254*k);g.restore();return c.toDataURL();};
  // Outside: a black disc just around the hole and its glow; the line and dots run past it, outlined in black.
  const outside=()=>{const c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d');
    const reach=541+40, k=(N/2)/reach, X=x=>N/2+(x-cx)*k, Y=y=>N/2+(y-cy)*k;
    const discR=410*k; g.beginPath();g.arc(N/2,N/2,discR,0,7);g.fillStyle='#000';g.fill();
    g.save();g.beginPath();g.arc(N/2,N/2,discR,0,7);g.clip();g.drawImage(black,X(0),Y(0),1254*k,1254*k);g.restore();
    // The parts beyond the disc (line and dots) from the transparent artwork, with a dark outline behind them.
    const t=document.createElement('canvas');t.width=t.height=N;const tg=t.getContext('2d');tg.drawImage(trans,X(0),Y(0),1254*k,1254*k);
    tg.globalCompositeOperation='destination-out';tg.beginPath();tg.arc(N/2,N/2,discR-2,0,7);tg.fill();
    // Keep only the solid ivory parts (drop faint glow outside the disc).
    const d=tg.getImageData(0,0,N,N);for(let i=3;i<d.data.length;i+=4){d.data[i]=d.data[i]>110?255:d.data[i]*0.0;}tg.putImageData(d,0,0);
    const o=document.createElement('canvas');o.width=o.height=N;const og=o.getContext('2d');
    for(let a=0;a<16;a++){og.drawImage(t,Math.cos(a/16*6.283)*14,Math.sin(a/16*6.283)*14);} og.globalCompositeOperation='source-in';og.fillStyle='#000';og.fillRect(0,0,N,N);
    g.drawImage(o,0,0);g.drawImage(t,0,0);return c.toDataURL();};
  return {inset:inset(), outside:outside()};
})()`);
const tabs = [['Dark tab', '#35363a', '#e8eaed'], ['Light tab', '#ffffff', '#202124'], ['Light inactive', '#dee1e6', '#3c4043']];
const opts = [['B. Round badge (before)', `${dir}/out/icon-192.png`, true], ['B1. Dots inside the circle', out.inset], ['B2. Dots outside, outlined', out.outside]];
for (const [k, v] of Object.entries(out)) writeFileSync(`${dir}/out/badge-${k}.png`, Buffer.from(v.split(',')[1], 'base64'));
const src = (o) => o[2] ? 'data:image/png;base64,' + b64(o[1]) : o[1];
const html = `<!doctype html><html><body style="margin:0;background:#fff;font:14px system-ui"><table style="border-collapse:collapse"><tr><td></td>${tabs.map(t => `<td style="padding:8px 14px;font-weight:600">${t[0]}</td>`).join('')}</tr>
${opts.map(o => `<tr><td style="padding:10px 14px;font-weight:600;width:200px">${o[0]}</td>${tabs.map(([, bg, fg]) => `<td style="padding:10px 14px"><div style="background:${bg};color:${fg};display:flex;align-items:center;gap:8px;padding:8px 12px;width:170px;border-radius:8px 8px 0 0">
<img width="16" height="16" src="${src(o)}" style="${o[2] ? 'border-radius:50%' : ''}"><span>Dialectic</span><img width="32" height="32" src="${src(o)}" style="margin-left:auto;${o[2] ? 'border-radius:50%' : ''}"></div></td>`).join('')}</tr>`).join('')}
</table><div style="display:flex;gap:20px;padding:14px;background:#888">${opts.slice(1).map(o => `<img width="160" src="${o[1]}">`).join('')}</div></body></html>`;
writeFileSync(`${dir}/badgeprev.html`, html);
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 470, deviceScaleFactor: 2, mobile: false });
await send('Page.navigate', { url: 'file:///' + dir.replace(/\\/g, '/') + '/badgeprev.html' }); await sleep(1500);
const r = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(`${dir}/out/badge-options.png`, Buffer.from(r.result.data, 'base64'));
ws.close(); chrome.kill(); console.log('ok');

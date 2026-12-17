import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const [dir, size, outFile] = process.argv.slice(2);
const SRC = 'data:image/png;base64,' + readFileSync(`${dir}/out/transparent-crop.png`).toString('base64');
const port = 9900 + Math.floor(Math.random() * 90);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--no-first-run', `--user-data-dir=${dir}/prof3`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws; for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await sleep(200); }
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const r = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{const im=new Image();im.src=${JSON.stringify(SRC)};await im.decode();
  let c=document.createElement('canvas');c.width=c.height=1000;c.getContext('2d').drawImage(im,0,0);let w=1000;const N=${size};
  while(w/2>=N){const d=document.createElement('canvas');d.width=d.height=Math.round(w/2);const g=d.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,d.width,d.height);c=d;w=d.width;}
  const d=document.createElement('canvas');d.width=d.height=N;const g=d.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,N,N);return d.toDataURL('image/png');})()` });
writeFileSync(outFile, Buffer.from(r.result.result.value.split(',')[1], 'base64'));
ws.close(); chrome.kill(); console.log('ok', size);

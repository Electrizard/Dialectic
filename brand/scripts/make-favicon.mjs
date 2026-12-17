// node fav2.mjs <dir>: favicon.ico (16/32/48) and favicon-512.png from the round badge (B1).
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2];
const SRC = 'data:image/png;base64,' + readFileSync(`${dir}/out/badge-inset.png`).toString('base64');
const port = 9400 + Math.floor(Math.random() * 90);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--no-first-run', `--user-data-dir=${dir}/prof6`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws; for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await sleep(200); }
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const size = async (N) => { const r = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{const im=new Image();im.src=${JSON.stringify(SRC)};await im.decode();
  let c=document.createElement('canvas');c.width=c.height=512;c.getContext('2d').drawImage(im,0,0);let w=512;
  while(w/2>=${N}){const d=document.createElement('canvas');d.width=d.height=Math.round(w/2);const g=d.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,d.width,d.height);c=d;w=d.width;}
  if(w!==${N}){const d=document.createElement('canvas');d.width=d.height=${N};const g=d.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,${N},${N});c=d;}
  return c.toDataURL('image/png');})()` }); return Buffer.from(r.result.result.value.split(',')[1], 'base64'); };
const imgs = [[16, await size(16)], [32, await size(32)], [48, await size(48)]];
writeFileSync(`${dir}/out/favicon-round-32.png`, imgs[1][1]);
const head = Buffer.alloc(6 + 16 * imgs.length); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
let off = head.length; imgs.forEach(([s, b], i) => { const o = 6 + 16 * i; head[o] = s; head[o + 1] = s; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(off, o + 12); off += b.length; });
writeFileSync(`${dir}/out/favicon-round.ico`, Buffer.concat([head, ...imgs.map(x => x[1])]));
ws.close(); chrome.kill(); console.log('ok');

// node gen.mjs <brandDir> <outDir>
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [dir, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b64 = f => readFileSync(`${dir}/${f}`).toString('base64');
const ICON = `data:image/png;base64,${b64('icon-black.png')}`;
const DESC = 'Live one-on-one debates on a clock, judged by AI, with an Elo rating.';
const html = `<!doctype html><html><head><style>
@font-face{font-family:CG;font-weight:300 600;src:url(data:font/woff2;base64,${b64('CormorantGaramond.woff2')}) format('woff2')}
@font-face{font-family:Plex;font-weight:400 600;src:url(data:font/woff2;base64,${b64('IBMPlexSans.woff2')}) format('woff2')}
html,body{margin:0;background:#000}
#og{position:relative;width:1200px;height:630px;background:#000;overflow:hidden}
#og img{position:absolute;left:18px;top:45px;width:540px;height:540px;object-fit:cover;object-position:center}
#og .t{position:absolute;left:600px;top:0;bottom:0;width:540px;display:flex;flex-direction:column;justify-content:center}
#og h1{margin:0;font-family:CG;font-weight:300;font-size:128px;line-height:.9;letter-spacing:-.03em;color:#ECE6D8}
#og p{margin:34px 0 0;font-family:Plex;font-weight:400;font-size:28px;line-height:1.4;color:#BDB7AA;text-wrap:balance}
</style></head><body><div id="og"><div id="crop"></div><div class="t"><h1>Dialectic</h1><p>${DESC}</p></div></div></body></html>`;
writeFileSync(`${out}/_og.html`, html);
const port = 9500 + Math.floor(Math.random() * 300);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--hide-scrollbars', '--no-first-run', `--user-data-dir=${dir}/prof`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws; for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await sleep(200); }
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'file:///' + out.replace(/\\/g, '/') + '/_og.html' }); await sleep(1500);
// The og image: crop the icon square around its content (centre 625,587 of 1254; side 1000), drawn by canvas into the img.
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result.value;
await ev(`(async()=>{await document.fonts.ready;})()`);
const crop = (side, cx = 625, cy = 587, size, pad = 0) => `(async()=>{const im=new Image();im.src=${JSON.stringify(ICON)};await im.decode();
  const c=document.createElement('canvas');c.width=c.height=${size};const g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,${size},${size});
  g.imageSmoothingQuality='high';const s=${side};g.drawImage(im,${cx}-s/2,${cy}-s/2,s,s,0,0,${size},${size});return c.toDataURL('image/png');})()`;
// Step down in halves for small sizes, for cleaner downsampling.
const small = (side, size) => `(async()=>{const im=new Image();im.src=${JSON.stringify(ICON)};await im.decode();
  let s=${side};let c=document.createElement('canvas');c.width=c.height=1000;let g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,1000,1000);g.drawImage(im,625-s/2,587-s/2,s,s,0,0,1000,1000);
  let w=1000;while(w/2>=${size}){const d=document.createElement('canvas');d.width=d.height=Math.max(${size},Math.round(w/2));const h=d.getContext('2d');h.imageSmoothingQuality='high';h.drawImage(c,0,0,d.width,d.height);c=d;w=d.width;}
  if(w!==${size}){const d=document.createElement('canvas');d.width=d.height=${size};const h=d.getContext('2d');h.imageSmoothingQuality='high';h.drawImage(c,0,0,${size},${size});c=d;}
  return c.toDataURL('image/png');})()`;
const save = (name, url) => { const buf = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(`${out}/${name}`, buf); return buf; };
const ogSrc = await ev(crop(1000, 625, 587, 1080));
await ev(`(async()=>{const i=document.createElement('img');i.src=${JSON.stringify(ogSrc)};await i.decode();document.getElementById('og').prepend(i);})()`);
await sleep(300);
const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
writeFileSync(`${out}/og-image.png`, Buffer.from(shot.result.data, 'base64'));
const p16 = save('favicon-16.png', await ev(small(1000, 16)));
const p32 = save('favicon-32.png', await ev(small(1000, 32)));
const p48 = save('favicon-48.png', await ev(small(1000, 48)));
save('apple-touch-icon.png', await ev(small(1150, 180)));
save('icon-192.png', await ev(small(1000, 192)));
save('icon-512.png', await ev(crop(1000, 625, 587, 512)));
save('icon-maskable-512.png', await ev(crop(1370, 625, 587, 512)));
// favicon.ico holding the 16, 32 and 48 px PNGs.
const imgs = [[16, p16], [32, p32], [48, p48]];
const head = Buffer.alloc(6 + 16 * imgs.length); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
let off = head.length; imgs.forEach(([s, b], i) => { const o = 6 + 16 * i; head[o] = s; head[o + 1] = s; head[o + 2] = 0; head[o + 3] = 0; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(off, o + 12); off += b.length; });
writeFileSync(`${out}/favicon.ico`, Buffer.concat([head, ...imgs.map(x => x[1])]));
ws.close(); chrome.kill(); console.log('done');

import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const W = (await import('../dist/_worker.js')).default;
const kv = new Map();
const env = { BG27_WW: { async get(k,t){ const v = kv.get(k); return v==null?null:(t==='json'?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){ kv.delete(k); } },
  ASSETS: { async fetch(r){ const u = new URL(r.url||r); let p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join('dist', p); if(!fs.existsSync(f)) return new Response('nf',{status:404}); return new Response(fs.readFileSync(f), {headers:{'content-type': p.endsWith('.html')?'text/html':'text/plain'}}); } } };
http.createServer(async (req, res) => {
  const body = await new Promise(r => { const c=[]; req.on('data', d=>c.push(d)); req.on('end', ()=>r(Buffer.concat(c))); });
  const rq = new Request('http://localhost:8787' + req.url, { method: req.method, headers: req.headers, body: ['GET','HEAD'].includes(req.method) ? undefined : body });
  const out = await W.fetch(rq, env); res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer()));
}).listen(8787, () => console.log('up'));

const fs = require('node:fs'), z = require('node:zlib'), http = require('node:http');
const {chromium} = require('playwright');
const N = Number(process.argv[2] || 8);
const read = path => JSON.parse(z.gunzipSync(fs.readFileSync(path)));
const validation = process.argv.includes('--r1-validation');
const end = validation ? 19 : 38;
const folder = g => 'perf/inputs/hist-2425-clean/gw'+g;
const load = g => read(validation ? 'backtest/cache/r1-validation/bundle-'+g+'.json.gz' : folder(g)+'/'+fs.readdirSync(folder(g))[0]);
// In the 2024/25 archive fixture IDs were allocated in blocks of ten per original GW.
const moved = new Map([[144,15],[282,29],[289,29],[331,34],[336,34]]);
function hideLaterReschedules(bundle, gw) {
 const response = bundle.responses['fixtures/'];
 const fixtures = JSON.parse(response.body);
 for(const f of fixtures) {
  const original = moved.get(f.id);
  if (!original || gw >= Math.min(original,f.event)-4) continue;
  f.event = original;
  f.kickoff_time = null;
 }
 response.body = JSON.stringify(fixtures);
}
const table = b => JSON.parse(b.responses['bootstrap-static/'].body).elements;
const initialSeed = Number(process.argv[3] || 2912024);
if (!Number.isInteger(N) || N < 1 || !Number.isInteger(initialSeed) || initialSeed < 1 || initialSeed >= 2147483647) throw Error('Usage: rolling-transfer.cjs [squads] [seed]');
const fourWeekSchedule = process.argv.includes('--four-week-schedule');
const diagnose = process.argv.includes('--diagnose');
if (validation && fourWeekSchedule) throw Error('The 2024/25 fixture mask cannot be used for validation');
const output = '/tmp/fc27-rolling-'+N+'-'+initialSeed+(validation?'-validation':fourWeekSchedule?'-four-week':diagnose?'-diagnose':'')+'.json';
let seed = initialSeed;
function random() { seed = (16807*seed) % 2147483647; return seed/2147483647; }
function squads(pool) {
 const collected = [];
 while (collected.length < N) {
  const sorted = pool.map(e => [1.6*Math.log(Math.max(0.0001,+e.selected_by_percent))-Math.log(-Math.log(random())),e]).sort((a,b)=>b[0]-a[0]);
  const need = [0,2,5,5,3], clubs={}, ids=[], bought={};
  let bank = 1000;
  for (const [,e] of sorted) {
   if (!need[e.element_type] || (clubs[e.team]||0)>=3 || e.now_cost + 38*(14-ids.length)>bank) continue;
   need[e.element_type]--; clubs[e.team]=(clubs[e.team]||0)+1;
   ids.push(e.id); bought[e.id]=e.now_cost; bank-=e.now_cost;
   if (ids.length===15) break;
  }
  if (ids.length===15 && bank<=10) collected.push({ids, bought, bank, ft:1, total:0, hits:0});
 }
 return collected;
}
const anchor = 'if (/[?&]debug\\b/.test(location.search)) window.FC27 = {';
let html = fs.readFileSync('site/index.html','utf8');
html = html.replaceAll('TRANSFER_SEARCH_ENABLED &&', '(window.fc27Candidate ?? TRANSFER_SEARCH_ENABLED) &&');
if (!html.includes(anchor)) throw Error('debug hook missing');
html = html.replace(anchor, `window.fc27Rolling = async (states) => {
 await minExpEnsure(); await ensureFA([]); await loadNotes(); await modelTune();
 const week = gwNext;
 // Bundle inputs, odds and player forecasts are fixed here. Cache the unchanged weekly
 // candidate lists and apply the same squad, club and budget filters to each state.
 const originalCandidates = candidates, rankings = new Map();
 candidates = (type, budget, squad, clubs, outTeam, odds, avoid, minPrice = 0) => {
  if (avoid.size) return originalCandidates(type,budget,squad,clubs,outTeam,odds,avoid,minPrice);
  if (!rankings.has(type)) rankings.set(type,originalCandidates(type,Infinity,new Set(),{},null,odds,new Set()));
  return rankings.get(type).filter(({e})=>!squad.has(e.id)&&e.now_cost<=budget&&e.now_cost>=minPrice&&
    (clubs[e.team]||0)-(e.team===outTeam?1:0)<3);
 };
 const memoPlayer = (fn) => {
  const cache = new Map();
  return (e) => {
   if (!cache.has(e.id)) cache.set(e.id,fn(e));
   return cache.get(e.id);
  };
 };
 minutesProfile = memoPlayer(minutesProfile);
 momentum = memoPlayer(momentum);
 buySecure = memoPlayer(buySecure);
 // Enumerate the same legal formations and tie order as bestXI. Cache the legal
 // indices by position layout to avoid allocating 286 trial line-ups per swap.
 const legalLayouts = new Map();
 bestXI = (ids, value = gp1) => {
  const keepers = [], out = [], types = [];
  ids.forEach(id => {
   const type = E[id].element_type;
   if (type===1) keepers.push(id); else { out.push(id); types.push(type); }
  });
  keepers.sort((a,b)=>value(E[b])-value(E[a]));
  const key=types.join('');
  if (!legalLayouts.has(key)) {
   const masks=[];
   for(let a=0;a<13;a++) for(let b=a+1;b<13;b++) for(let c=b+1;c<13;c++){
    const pick=types.map((_,i)=>i).filter(i=>i!==a&&i!==b&&i!==c), counts=[0,0,0,0,0];
    pick.forEach(i=>counts[types[i]]++);
    if([2,3,4].every(t=>counts[t]>=FORM_LIM[t][0]&&counts[t]<=FORM_LIM[t][1])) masks.push({pick,counts});
   }
   legalLayouts.set(key,masks);
  }
  const points=out.map(id=>value(E[id]));
  let best=null, sum=-Infinity;
  for(const mask of legalLayouts.get(key)) {
   let total=0;
   for(const i of mask.pick) total+=points[i];
   if(total>sum){best=mask;sum=total;}
  }
  const xi=best.pick.map(i=>out[i]), cnt=best.counts;
  return {ids:[keepers[0],...xi],sum:sum+value(E[keepers[0]]),formation:cnt.slice(2).join('-'),
   gkBench:keepers[1],bench:out.filter(id=>!xi.includes(id))};
 };
 return {week, minutes: MINX() && !!MXD.ok, rows: states.map(([state,candidate]) => {
  window.fc27Candidate = candidate;
  const sell = Object.fromEntries(state.ids.map(id => {
   const price = E[id].now_cost, paid = state.bought[id];
   return [id, price <= paid ? price : paid + Math.floor((price-paid)/2)];
  }));
  const x = bestXI(state.ids);
  const ids = [...x.ids,x.gkBench,...x.bench];
  GWE.base = {ids,sell,bank:state.bank,pending:[],ft:state.ft,cost:0,unlimited:false};
  GWE.buys = null;
  const moves = gwBuys({ids,xf:[]}).filter(a=>a.act?.a==='xfer').map(a=>a.act);
  let bank=state.bank, hits=0; const bought={...state.bought}, next=[...ids];
  for(const m of moves) {
   next[next.indexOf(m.out)] = m.inn;
   bank = m.bankAfter;
   hits += m.hit ? 4 : 0;
   bought[m.inn] = E[m.inn].now_cost; delete bought[m.out];
  }
  const r = bestXI(next), rank = (a,b) => gp1(E[b])-gp1(E[a]) || a-b;
  const [cap,vc] = [...r.ids].sort(rank);
  return {ids:next,bought,bank,ft:Math.min(5,Math.max(0,state.ft-moves.length)+1),xi:r.ids,cap,vc,bench:[r.gkBench,...r.bench.sort(rank)],hits,moves:moves.map(m=>[m.out,m.inn,m.hit])};
 })};
};`+anchor);
function points(s,o,types) {
 const plays=id=>o.els[id]?.[0]>0, pts=id=>o.els[id]?.[4]||0;
 const xi=[...s.xi], used=new Set();
 for (const [index,id] of xi.entries()) {
  if (plays(id)) continue;
  for (const sub of s.bench) {
   if (used.has(sub)||!plays(sub)||(types[id]===1)!==(types[sub]===1)) continue;
   const trial=[...xi]; trial[index]=sub;
   if ([2,3,4].some((t,i)=>trial.filter(p=>types[p]===t).length<[3,2,1][i])) continue;
   used.add(sub); xi[index]=sub; break;
  }
 }
 return xi.reduce((sum,id)=>sum+pts(id),0) + (plays(s.cap)?pts(s.cap):plays(s.vc)?pts(s.vc):0) - s.hits;
}
(async()=>{
 let bundle=load(5), cases=squads(table(bundle)), states=cases.flatMap(s=>[[s,false],[structuredClone(s),true]]);
 const srv = http.createServer((req,res)=>{
  const key=req.url.slice(5), data=bundle.responses[key] || bundle.responses[key.split('?')[0]];
  if (req.method!=='GET') {res.writeHead(405);res.end();return;}
  if (req.url.startsWith('/?')) {res.setHeader('content-type','text/html; charset=utf-8');res.end(html);return;}
  res.writeHead(data?.status||404,{'content-type':data?.ct||'application/json'}); res.end(data?.body||'{}');
 });
 await new Promise(r=>srv.listen(0,r));
 const browser=await chromium.launch();
 const checkpoint = process.argv.includes('--resume') && fs.existsSync(output) ? JSON.parse(fs.readFileSync(output)) : null;
 const history=checkpoint?.history || [];
 if (checkpoint) states=checkpoint.states;
 try {
  for(let g=5+history.length;g<=end;g++){
   bundle=load(g);
   if(fourWeekSchedule) hideLaterReschedules(bundle,g);
   const types=Object.fromEntries(table(bundle).map(e=>[e.id,e.element_type]));
   const outcome=read(validation?'backtest/cache/r1-validation/outcome-'+g+'.json.gz':'perf/results/outcomes-hist/2024-25/gw'+g+'.json.gz');
   const page=await browser.newPage();
   page.on('pageerror',e=>console.error('GW',g,e.message));
   await page.clock.setFixedTime(new Date(bundle.meta.captured_at));
   await page.goto('http://localhost:'+srv.address().port+'/?debug#players-predict',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.FC27&&window.FC27.D&&Object.keys(window.FC27.E).length>300);
   const r=await page.evaluate(states=>window.fc27Rolling(states),states);
   if(r.week!==g||(g>=6&&!r.minutes)) throw Error('wrong model or gameweek '+JSON.stringify([g,r.week,r.minutes]));
   const diffs=[]; let old;
   states=r.rows.map((s,i)=>{
    const [previous,candidate]=states[i];
    const now=points(s,outcome,types);
    if (candidate) diffs.push(now-old); else old=now;
    return [{ids:s.ids,bought:s.bought,bank:s.bank,ft:s.ft,total:previous.total+now,hits:previous.hits+s.hits},candidate];
   });
   const diagnostic = diagnose && (validation || (g>=28 && g<=32)) ? r.rows.map(s=>({
    moves:s.moves, hits:s.hits, xi:s.xi, cap:s.cap, vc:s.vc, bench:s.bench, total:points(s,outcome,types),
   })) : undefined;
   history.push({g,diffs,diagnostic}); console.log(g,(diffs.reduce((a,b)=>a+b,0)/N).toFixed(2));
   fs.writeFileSync(output+'.tmp',JSON.stringify({states,history}));
   fs.renameSync(output+'.tmp',output);
   await page.context().close();
  }
 } finally {await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

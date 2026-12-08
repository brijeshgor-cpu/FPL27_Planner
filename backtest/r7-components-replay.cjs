const fs = require('node:fs'), z = require('node:zlib'), http = require('node:http');
const { chromium } = require('playwright');
const kind = process.argv[2];
if (!['backtest-clean','hist-2425-clean'].includes(kind)) throw Error('Pass a clean development bundle kind');
const historical = kind === 'hist-2425-clean';
const labels = ['baseline','saves','cards','assists','combined'];
const read = file => JSON.parse(z.gunzipSync(fs.readFileSync(file)));
const anchor = 'if (/[?&]debug\\b/.test(location.search)) window.FC27 = {';
let html = fs.readFileSync('site/index.html','utf8');
if (!html.includes(anchor)) throw Error('Missing replay hook');
html = html.replace(anchor, `window.componentReplay = async () => {
 await minExpEnsure(); await ensureFA([]); await loadNotes(); await modelTune();
 gwBuild(null);
 const squad = GWE.base.ids;
 if (squad.length !== 15) throw Error('Missing common historical squad');
 const arms = [];
 for (const part of ['baseline','saves','cards','assists','combined']) {
  for (const key of Object.keys(POINT_COMPONENT_PARTS)) POINT_COMPONENT_PARTS[key] = part === 'combined' || part === key;
  XS.clear(); Object.keys(PRC).forEach(k=>delete PRC[k]);
  const predictions = Object.fromEntries(Object.values(E).filter(e=>(teamFx[e.team][gwNext]||[]).length).map(e=>[e.id,gp1(e)]));
  const xi = bestXI(squad);
  const rank = (a,b)=>gp1(E[b])-gp1(E[a])||a-b;
  const [captain,vice] = [...xi.ids].sort(rank);
  arms.push({predictions,xi:xi.ids,captain,vice,bench:[xi.gkBench,...xi.bench.sort(rank)]});
 }
 return {gw:gwNext, arms};
};` + anchor);

function lineup(arm, actual, types) {
 const plays = id => (actual[id]?.[0] || 0) > 0;
 const points = id => actual[id]?.[4] || 0;
 const xi = [...arm.xi], used = new Set();
 for (const [i, id] of xi.entries()) {
  if (plays(id)) continue;
  for (const sub of arm.bench) {
   if (used.has(sub) || !plays(sub) || (types[id]===1)!==(types[sub]===1)) continue;
   const trial = xi.slice(); trial[i] = sub;
   if ([2,3,4].some((t,k)=>trial.filter(x=>types[x]===t).length<[3,2,1][k])) continue;
   xi[i] = sub; used.add(sub); break;
  }
 }
 const captain = plays(arm.captain) ? points(arm.captain) : plays(arm.vice) ? points(arm.vice) : 0;
 return {xi:xi.reduce((sum,id)=>sum+points(id),0),captain};
}

(async()=>{
 let bundle;
 const server = http.createServer((req,res)=>{
  if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
  if (req.url.startsWith('/?')) {res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);}
  const key = req.url.slice(5);
  const record = bundle.responses[key] || bundle.responses[key.split('?')[0]];
  res.writeHead(record?.status||404, {'Content-Type':record?.ct||'application/json'});
  res.end(record?.body||'{}');
 });
 await new Promise(resolve=>server.listen(0,resolve));
 const browser = await chromium.launch(), analyzed = [];
 try {
  for(let g=5;g<=(historical?38:14);g++){
   const folder = 'perf/inputs/'+kind+'/gw'+g;
   bundle = read(folder+'/'+fs.readdirSync(folder).sort()[0]);
   const actual = read((historical?'perf/results/outcomes-hist/2024-25/':'perf/results/outcomes/')+'gw'+g+'.json.gz').els;
   const types = Object.fromEntries(JSON.parse(bundle.responses['bootstrap-static/'].body).elements.map(e=>[e.id,e.element_type]));
   const prior = new Set();
   for (const [k,r] of Object.entries(bundle.responses)) {
    const m = /^gwstats\/(\d+)\/?$/.exec(k);
    if (m && +m[1]>=+g-4 && +m[1]<+g && r.status===200)
     for (const [id, row] of Object.entries(JSON.parse(r.body).els)) if(row[1]>0) prior.add(id);
   }
   const page = await browser.newPage();
   try {
    await page.clock.setFixedTime(new Date(bundle.meta.captured_at));
    await page.goto('http://localhost:'+server.address().port+'/?debug#players-predict',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.FC27&&window.FC27.D&&Object.keys(window.FC27.E).length>300);
    const data = await page.evaluate(()=>window.componentReplay());
    if (data.gw!==+g) throw Error('Wrong replay gameweek');
    const players = [...prior].filter(id=>data.arms.every(arm=>id in arm.predictions));
    analyzed.push({g:+g, arms:data.arms.map(arm=>({
     errors:players.map(id=>arm.predictions[id]-(actual[id]?.[4]||0)),
     decisions:lineup(arm,actual,types),
    }))});
    console.log('GW',g,'players',players.length);
   } finally { await page.context().close(); }
  }
  fs.writeFileSync('/tmp/fc27-r7-'+kind+'.json',JSON.stringify({labels,gameweeks:analyzed}));
 } finally { await browser.close(); server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});

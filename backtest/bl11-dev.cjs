const fs = require('node:fs'), z = require('node:zlib'), http = require('node:http');
const { chromium } = require('playwright');
const input = JSON.parse(fs.readFileSync('backtest/cache/exp-o/2425-inputs.json'));
const read = file => JSON.parse(z.gunzipSync(fs.readFileSync(file)));
const anchor = 'if (/[?&]debug\\b/.test(location.search)) window.FC27 = {';
let html = fs.readFileSync('site/index.html','utf8');
if (!html.includes(anchor)) throw Error('Missing replay hook');
html = html.replace(anchor, `window.oddsReplay = async (events, fixtureIds) => {
 await minExpEnsure(); await ensureFA([]); await loadNotes(); await modelTune();
 gwBuild(null);
 const squad = GWE.base.ids;
 if (squad.length !== 15) throw Error('Missing common historical squad');
 const arms = [];
 for (const odds of [null, {events}]) {
  FA.odds = odds; TO_CACHE = null; GWE.TO = null; XS.clear();
  Object.keys(PRC).forEach(k=>delete PRC[k]);
  const market = teamOdds();
  const matches = D.fixtures.filter(f=>f[1]===gwNext).map(([id,,home,away])=>{
   if (!fixtureIds.includes(id)) throw Error('Missing matched fixture '+id);
   if (!odds) return [id,fixtureGoals(home,{opp:away,home:true},gwNext).for,fixtureGoals(away,{opp:home,home:false},gwNext).for];
   const event = events.find(e=>oddsTeamId(e.home)===home && oddsTeamId(e.away)===away);
   if (!event || !market[home] || !market[away]) throw Error('Odds could not be matched to fixture '+id);
   return [id,...fitGoals(...event.h2h,event.over25)];
  });
  const predictions = Object.fromEntries(Object.values(E).filter(e=>(teamFx[e.team][gwNext]||[]).length).map(e=>[e.id,gp1(e)]));
  if (odds) {
    const base=arms[0].predictions;
    const total=p=>Object.values(p).reduce((a,b)=>a+b,0);
    const ratio=total(base)/total(predictions);
    if(!(ratio>0&&Number.isFinite(ratio)))throw Error('invalid scaling');
    for(const id in predictions)predictions[id]=(base[id]+ratio*predictions[id])/2;
  }
  const score=e=>predictions[e.id]??0;
  const xi = bestXI(squad,score);
  const rank = (a,b)=>score(E[b])-score(E[a])||a-b;
  const [captain,vice] = [...xi.ids].sort(rank);
  arms.push({matches,predictions,xi:xi.ids,captain,vice,bench:[xi.gkBench,...xi.bench.sort(rank)]});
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
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser = await chromium.launch({executablePath:process.env.CHROME,args:['--disable-gpu']}), analyzed = [];
 try {
  for(const [g, market] of Object.entries(input.eligible)){
   const folder = 'perf/inputs/hist-2425-clean/gw'+g;
   bundle = read(folder+'/'+fs.readdirSync(folder).sort()[0]);
   const actual = read('perf/results/outcomes-hist/2024-25/gw'+g+'.json.gz').els;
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
    await page.goto('http://127.0.0.1:'+server.address().port+'/?debug#players-predict',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.FC27&&window.FC27.D&&Object.keys(window.FC27.E).length>300);
    const data = await page.evaluate(({events, ids})=>window.oddsReplay(events,ids),
     {events:market.events, ids:Object.keys(market.outcomes).map(Number)});
    if (data.gw!==+g) throw Error('Wrong replay gameweek');
    const [base, candidate] = data.arms;
    const players = [...prior].filter(id=>id in base.predictions && id in candidate.predictions);
    analyzed.push({g:+g, arms:data.arms.map(arm=>({
     errors:players.map(id=>arm.predictions[id]-(actual[id]?.[4]||0)),
     fixtures:arm.matches.map(([id,home,away])=>[home,away,...market.outcomes[id]]),
     decisions:lineup(arm,actual,types),
    }))});
    console.log('GW',g,'fixtures',Object.keys(market.outcomes).length,'players',players.length);
   } finally { await page.context().close(); }
  }
  fs.writeFileSync('backtest/cache/exp-o/bl11-results.json',JSON.stringify(analyzed));
 } finally { await browser.close(); server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});

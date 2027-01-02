const fs = require('node:fs'), z = require('node:zlib'), http = require('node:http');
const { chromium } = require('playwright');
// BL-11 frozen candidate (d66c2bc) scored in shadow on live GW15+ (Claude, 2 Jan). Same replay hook and arms as bl11-dev.cjs;
// live model build, last pre-deadline live bundle per week, its own odds; incomplete coverage -> candidate = baseline (frozen rule).
const GWS = process.argv.slice(2).map(Number);
const read = file => JSON.parse(z.gunzipSync(fs.readFileSync(file)));
const anchor = 'if (/[?&]debug\\b/.test(location.search)) window.FC27 = {';
let html = fs.readFileSync('models/exp-m-v0.1/index.html','utf8');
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
   if (!event || !market[home] || !market[away]) throw Error('INCOMPLETE '+id);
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
  for(const g of GWS){
   const folder = 'perf/inputs/live/gw'+g;
   const files = fs.readdirSync(folder).sort().filter(f=>{const b=read(folder+'/'+f);return Date.parse(b.meta.captured_at)<Date.parse(b.meta.deadline)&&b.responses.odds?.status===200;});
   bundle = read(folder+'/'+files[files.length-1]);
   const market = {events: JSON.parse(bundle.responses.odds.body).events};
   const actual = read('perf/results/outcomes/gw'+g+'.json.gz').els;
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
    let data, coverage='complete';
    try { data = await page.evaluate(({events})=>window.oddsReplay(events,FC27.D.fixtures.filter(f=>f[1]===FC27.gwInfo().next).map(f=>f[0])),{events:market.events}); }
    catch(e){ if(!/INCOMPLETE/.test(e.message)) throw e; coverage='incomplete'; console.log('GW',g,'odds incomplete: candidate = baseline'); analyzed.push({g:+g,coverage}); continue; }
    if (data.gw!==+g) throw Error('Wrong replay gameweek');
    const [base, candidate] = data.arms;
    const players = [...prior].filter(id=>id in base.predictions && id in candidate.predictions);
    analyzed.push({g:+g, bundle:files[files.length-1], coverage, captain:data.arms.map(a=>a.captain), arms:data.arms.map(arm=>({
     errors:players.map(id=>arm.predictions[id]-(actual[id]?.[4]||0)),
     decisions:lineup(arm,actual,types),
    }))});
    console.log('GW',g,files[files.length-1],coverage,'players',players.length);
   } finally { await page.context().close(); }
  }
  fs.mkdirSync('perf/results/bl11',{recursive:true});fs.writeFileSync('perf/results/bl11/live-raw.json',JSON.stringify(analyzed));
 } finally { await browser.close(); server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});

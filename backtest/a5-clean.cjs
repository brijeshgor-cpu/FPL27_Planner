// Run from root with Playwright. Offline bundles only, no validation access.
const fs=require('fs'),z=require('zlib'),http=require('http'),{chromium}=require('playwright');
const read=f=>JSON.parse(z.gunzipSync(fs.readFileSync(f)));
const src=fs.readFileSync('site/index.html','utf8');
const anchor="if (/[?&]debug\\b/.test(location.search)) window.FC27 = {";
if(!src.includes(anchor)) throw Error('debug hook');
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
let bundle,html;
const server=http.createServer((req,res)=>{
 if(req.method!=='GET'){res.writeHead(405);return res.end()}
 if(req.url.startsWith('/?')){res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(html)}
 const record=bundle.responses[req.url.slice(5)]||bundle.responses[req.url.slice(5).split('?')[0]];
 res.writeHead(record?.status||404,{'Content-Type':record?.ct||'application/json'});res.end(record?.body||'{}')
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-gpu']});
try{
for(const [kind,last,folder] of [['backtest-clean',14,'outcomes'],['hist-2425-clean',38,'outcomes-hist/2024-25']]){
 const flags={},weeks=[];
 for(let g=5;g<=last;g++){
 const dir='perf/inputs/'+kind+'/gw'+g;
 bundle=read(dir+'/'+fs.readdirSync(dir).filter(f=>f.endsWith('.json.gz')).sort()[0]);
 const actual=read('perf/results/'+folder+'/gw'+g+'.json.gz').els;
 const types={},prior=new Set();
 flags[g]=[];
 for(const e of JSON.parse(bundle.responses['bootstrap-static/'].body).elements){types[e.id]=e.element_type;if(e.status==='s')flags[g].push(e.id)}
 for(let h=g-4;h<g;h++)for(const [id,r] of Object.entries(read('perf/results/'+folder+'/gw'+h+'.json.gz').els))if(r[1])prior.add(id);
 const arms=[];
 for(const mode of ['off','live','one']){
 html=src.replace(anchor,`window.runA5=async()=>{
 await minExpEnsure(); await ensureFA([]); await loadNotes(); await modelTune(); gwBuild(null);
 const squad=GWE.base.ids;
 if(squad.length!==15)throw Error('missing squad');
 const xi=bestXI(squad),rank=(a,b)=>gp1(E[b])-gp1(E[a])||a-b;
 const [captain,vice]=[...xi.ids].sort(rank);
 const rows={};
 for(const e of Object.values(E)){
 if(!(teamFx[e.team][gwNext]||[]).length)continue;
 const bans=banAll().m[e.id],last=bans?Math.max(...bans):0;
 const near=last>0&&D.fixtures.filter(f=>f[7]&&f[1]>last&&f[1]<gwNext&&(f[2]===e.team||f[3]===e.team)).length<3;
 rows[e.id]=[gp1(e),minutesProfile(e).pStart,near,last]
 }
 return {gw:gwNext,rows,squad,xi:xi.ids,captain,vice,bench:[xi.gkBench,...xi.bench.sort(rank)]};
};`+anchor);
 if(mode==='one'){
 html=html.replace('let pend = 0, yc = 0;', 'let red=0, pend = 0, yc = 0;')
 .replace('if (pend > 0 && !mins)', 'if(red && !mins && ('+JSON.stringify(flags)+'[g]||[]).includes(+e.id))pend=Math.max(1,pend);if(mins||!pend)red=0;if (pend > 0 && !mins)')
 .replace('if (r[OI.RC] > 0) pend = 3;', 'if(r[OI.RC]>0){pend=1;red=1;}');
 if(!html.includes('pend=1;red=1'))throw Error('variant hook')
 }
 const page=await browser.newPage();
 console.log(g,mode);page.on('pageerror',e=>console.error(e.message));
 try{
 await page.clock.setFixedTime(new Date(bundle.meta.captured_at));
 await page.goto('http://127.0.0.1:'+server.address().port+'/?debug&ban-fix='+(mode==='off'?0:1)+'#players-predict',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.FC27&&window.FC27.D&&Object.keys(window.FC27.E).length>300);
 const a=await page.evaluate(()=>window.runA5());
 if(a.gw!==g||arms.length&&String(arms[0].squad)!==String(a.squad))throw Error('mismatch');
 arms.push({...a,decision:lineup(a,actual,types)})
 }finally{await page.context().close()}
 }
 const rows=[...prior].filter(id=>arms[0].rows[id]).map(id=>[id,actual[id]?.[4]||0,+(!!actual[id]?.[1]),...arms.map(a=>a.rows[id])]);
 weeks.push({g,rows,decisions:arms.map(a=>a.decision),flags:flags[g].length});
 console.log(kind,g,rows.length,rows.filter(r=>r[4][2]).length);
 fs.writeFileSync(kind+'-a5.json',JSON.stringify(weeks))
 }
}
}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})

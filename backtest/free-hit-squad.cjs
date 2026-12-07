const fs=require('node:fs'), z=require('node:zlib'), http=require('node:http');
const {chromium}=require('playwright');
const {execFileSync}=require('node:child_process');
const blank = process.argv[2] === 'blank';
const screen = process.argv[2] === 'screen';
const finite = (x) => Number.isFinite(x) ? x : null;
const frozenBlankInput = 'perf/inputs/live/gw15/2026-12-05T22-22-54-677Z.json.gz';
const input=g=>{
 const dir='perf/inputs/hist-2425-clean/gw'+g;
 return JSON.parse(z.gunzipSync(fs.readFileSync(dir+'/'+fs.readdirSync(dir)[0])));
};
const anchor = 'if (/[?&]debug\\b/.test(location.search)) window.FC27 = {';
let html=fs.readFileSync('site/index.html','utf8');
if (!html.includes(anchor)) throw Error('debug anchor missing');
if (blank || screen) {
 const old = execFileSync('git', ['show', 'fb27df4:site/src/js/13-model-plus.js'], {encoding:'utf8'});
 const fn = old.slice(old.indexOf('  function freeHitSquad('), old.indexOf('  function freeHitSquadHTML('));
 if (!fn) throw Error('Missing original implementation');
 html = html.replace(anchor,fn.replace('function freeHitSquad(', 'function legacyFreeHitSquad(')+`
if (new URLSearchParams(location.search).has("legacy-free-hit")) freeHitSquad = legacyFreeHitSquad;
window.freeHitBlank = async () => {
 const engine=await gwEngine();
 if (!engine) throw Error('Frozen team could not load');
 const base=engine.base, ids=base.ids, counts=new Map();
 for (const id of ids) counts.set(E[id].team, (counts.get(E[id].team)||0)+1);
 const clubs=[...counts.keys()].sort((a,b)=>a-b);
 const selected=new Map([[0,[]]]);
 for (const team of clubs) for (const [count,list] of [...selected]) {
  const next=count+counts.get(team);
  if(next<=6&&!selected.has(next)) selected.set(next,[...list,team]);
 }
 const removed=new Set(selected.get(6));
 if(removed.size===0) throw Error('Could not choose six squad players');
 D.fixtures=D.fixtures.filter(f=>f[1]!==gwNext||(!removed.has(f[2])&&!removed.has(f[3])));
 for (const [team,fixtures] of Object.entries(teamFx)) {
  fixtures[gwNext]=(fixtures[gwNext]||[]).filter(f=>!removed.has(+team)&&!removed.has(f.opp));
 }
 XS.clear(); Object.keys(PRC).forEach(key=>delete PRC[key]); GWE.TO=null; TO_CACHE=null;
 const sell=id=>base.sell[id]??E[id].now_cost;
 const old=legacyFreeHitSquad(ids,sell,base.bank,gp1,0);
 const candidate=freeHitSquad(ids,sell,base.bank,gp1,0);
 const details=row=>({value:row.sum-row.ordinary, spend:row.spend,
  removedSquadPlayers:ids.filter(id=>removed.has(E[id].team)&&!row.squad.includes(id)).length,
  blankPlayers:row.squad.filter(id=>!(teamFx[E[id].team][gwNext]||[]).length).length});
 const result={blankClubs:[...removed].map(id=>T[id].short),old:details(old),candidate:details(candidate)};
 if(result.candidate.removedSquadPlayers!==6||result.candidate.blankPlayers!==0) throw Error(JSON.stringify(result));
 return result;
};`+anchor);
}
html=html.replace(anchor,`window.freeHitReplay = async () => {
 await minExpEnsure(); await ensureFA([]); await loadNotes(); await modelTune();
 const eng = await gwEngine();
 if (!eng) gwBuild(null);
 const base = eng?.base || GWE.base, squad = base.ids, sell = id=>base.sell[id] ?? E[id].now_cost, budget=base.bank+squad.reduce((s,id)=>s+sell(id),0);
 if (!Number.isFinite(budget) || squad.length!==15) throw Error('invalid initial squad');
 const rows=[];
 for (let k=0;k<Math.min(4,39-gwNext);k++){
  const f = e=>predPer(e,k);
  const old=budgetXI(f,budget);
  const candidate=freeHitSquad(squad,sell,base.bank,f,k);
  if (!candidate) throw Error('missing candidate');
  const counts = {}, positions = {};
  let cost=0;
  for (const id of candidate.squad) {
   const e=E[id]; counts[e.team]=(counts[e.team]||0)+1;positions[e.element_type]=(positions[e.element_type]||0)+1;
   cost += squad.includes(id)?sell(id):e.now_cost;
  }
  if(cost>budget || cost!==candidate.spend || Object.values(counts).some(n=>n>3) ||
     Object.values(positions).join().length===0 || [2,5,5,3].some((n,i)=>positions[i+1]!==n) ||
     (new Set(candidate.squad)).size!==15 || !candidate.ids.includes(candidate.cap) || !candidate.ids.includes(candidate.vc)) throw Error('illegal FH result');
  const pick = (ids) => {
   const xi=bestXI(ids,f), byXP=(a,b)=>f(E[b])-f(E[a])||a-b, [cap,vc]=[...xi.ids].sort(byXP);
   return {xi:xi.ids,cap,vc,bench:[xi.gkBench,...xi.bench.sort(byXP)]};
  };
  const legacy = () => {
   if (!old) return null;
   const club={}, need=[0,2,5,5,3], price=(id)=>squad.includes(id)?sell(id):E[id].now_cost;
   let cash=budget;
   old.ids.forEach((id)=>{const e=E[id];cash-=price(id);need[e.element_type]--;club[e.team]=(club[e.team]||0)+1;});
   const types=need.flatMap((count,type)=>Array(Math.max(0,count)).fill(type)), picked=[];
   const options=types.map(type=>Object.values(E).filter(e=>e.element_type===type&&!old.ids.includes(e.id)).sort((a,b)=>price(a.id)-price(b.id)||a.id-b.id).map(e=>e.id));
   function fill(index,left) {
    if(index===types.length) return true;
    for(const id of options[index]) {
     if(price(id)>left) break;
     const team=E[id].team;
     if(picked.includes(id)||(club[team]||0)>=3) continue;
     picked.push(id);club[team]=(club[team]||0)+1;
     if(fill(index+1,left-price(id))) return true;
     picked.pop();club[team]--;
    }
    return false;
   }
   if(!fill(0,cash)) return null;
   return pick([...old.ids,...picked]);
  };
  const ordinary=bestXI(squad,f).sum;
  rows.push({g:gwNext+k, old:old?.sum-ordinary, candidate:candidate.sum-candidate.ordinary, budget,cost,
   ordinary:pick(squad), before:legacy(), after:{xi:candidate.ids,cap:candidate.cap,vc:candidate.vc,bench:candidate.bench}});
 }
 return rows;
};`+anchor);
(async()=>{
 let bundle;
 const srv=http.createServer((req,res)=>{
  if(req.url.startsWith('/?')){res.setHeader('content-type','text/html; charset=utf-8');return res.end(html);}
  const key=req.url.slice(5), data=bundle.responses[key] || bundle.responses[key.split('?')[0]];
  res.writeHead(data?.status||404,{'content-type':data?.ct||'application/json'}); res.end(data?.body||'{}');
 });
 await new Promise(r=>srv.listen(0,r));
 const browser=await chromium.launch(), results=[];
 try {
  if (blank || screen) {
   bundle=JSON.parse(z.gunzipSync(fs.readFileSync(frozenBlankInput)));
   const readScreen = async (legacy = false) => {
    const page = await browser.newPage();
    try {
     await page.clock.setFixedTime(new Date(bundle.meta.captured_at));
     const query = screen ? '&free-hit-squad=1' + (legacy ? '&legacy-free-hit=1' : '') : '';
     await page.goto('http://localhost:'+srv.address().port+'/?debug'+query+'#players-predict',{waitUntil:'domcontentloaded'});
     await page.waitForFunction(()=>window.FC27&&window.FC27.D&&Object.keys(window.FC27.E).length>300);
     return await page.evaluate(async (screen) => {
      if (!screen) return window.freeHitBlank();
      await window.FC27.engine();
      const plan = window.FC27.chipPlan();
      if (!plan?.weeks.length || plan.weeks.some(week => !week.fh)) throw Error('Frozen Free Hit screen unavailable');
      return plan.weeks.map(week => ({gw:week.g, gain:week.v.freehit, unspent:(week.fh.budget-week.fh.spend)/10}));
     }, screen);
    } finally { await page.context().close(); }
   };
   if (!screen) console.log(JSON.stringify(await readScreen(), null, 2));
   else {
    const before = await readScreen(true);
    const after = await readScreen();
    const result = after.map((week, i) => {
     const previous = before[i];
     if (previous?.gw !== week.gw) throw Error('Free Hit gameweek mismatch');
     return { ...week, previous:previous.gain, previousUnspent:previous.unspent,
      passes:week.gain>=1.7 && week.gain+1e-9>=previous.gain && week.unspent<1 };
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.some(week => !week.passes)) throw Error('GW15 Free Hit screen did not meet the requested targets');
   }
   return;
  }
  for(const g of [5,9,13,17,21,25,29,33,37]) {
   bundle=input(g);
   const page=await browser.newPage();
   await page.clock.setFixedTime(new Date(bundle.meta.captured_at));
   await page.goto('http://localhost:'+srv.address().port+'/?debug#players-predict',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.FC27&&window.FC27.D&&Object.keys(window.FC27.E).length>300);
   const rows=await page.evaluate(()=>window.freeHitReplay());
   if(rows[0].g!==g) throw Error('wrong gameweek');
   const types=Object.fromEntries(JSON.parse(bundle.responses['bootstrap-static/'].body).elements.map(e=>[e.id,e.element_type]));
   function actual(squad,o){
    const has=id=>(o.els[id]?.[0]||0)>0, pts=id=>o.els[id]?.[4]||0;
    const xi=[...squad.xi], used=new Set();
    xi.forEach((id,i)=>{
     if(has(id)) return;
     const b=squad.bench.find((sub)=>{
      if(used.has(sub)||!has(sub)||(types[sub]===1)!==(types[id]===1)) return false;
      const trial=[...xi]; trial[i]=sub;
      return [2,3,4].every((t,k)=>trial.filter(p=>types[p]===t).length>=[3,2,1][k]&&trial.filter(p=>types[p]===t).length<=[5,5,3][k]);
     });
     if(b){used.add(b);xi[i]=b;}
    });
    return xi.reduce((sum,id)=>sum+pts(id),0)+(has(squad.cap)?pts(squad.cap):has(squad.vc)?pts(squad.vc):0);
   }
   const before=rows.reduce((a,b)=>(b.old??-Infinity)>(a.old??-Infinity)?b:a);
   const after=rows.reduce((a,b)=>b.candidate>a.candidate?b:a);
   const realised=(row,arm)=>{
    if(!row[arm]) return null;
    const o=JSON.parse(z.gunzipSync(fs.readFileSync('perf/results/outcomes-hist/2024-25/gw'+row.g+'.json.gz')));
    return actual(row[arm],o)-actual(row.ordinary,o);
   };
   results.push({g,old:[before.g,realised(before,'before')],candidate:[after.g,realised(after,'after')],rows});
   fs.writeFileSync('/tmp/fc27-fh-timing.json',JSON.stringify(results,null,2));
   console.log(g,rows.length);
   await page.context().close();
  }
  const matched=results.filter(r=>r.old[1]!==null);
  const gain=matched.reduce((sum,r)=>sum+r.candidate[1]-r.old[1],0)/matched.length;
  console.log(JSON.stringify({origins:results.length,legalSquads:results.reduce((sum,r)=>sum+r.rows.length,0),
   matched:matched.length,realisedMean:finite(gain)},null,2));
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

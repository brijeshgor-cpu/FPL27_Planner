const fs=require('node:fs'), z=require('node:zlib'), http=require('node:http');
const {chromium}=require('playwright');
const input=g=>{
 const dir='perf/inputs/hist-2425-clean/gw'+g;
 return JSON.parse(z.gunzipSync(fs.readFileSync(dir+'/'+fs.readdirSync(dir)[0])));
};
const anchor = 'if (/[?&]debug\\b/.test(location.search)) window.FC27 = {';
let html=fs.readFileSync('site/index.html','utf8').replace('const ROTATION_ENABLED =', 'let ROTATION_ENABLED =');
if (!html.includes(anchor)) throw Error('debug anchor missing');
html=html.replace(anchor,`window.rotationReplay = async () => {
 ROTATION_ENABLED=true; await minExpEnsure(); await ensureFA([]); await loadNotes(); await modelTune();
 const result=[];
 for (const arm of [false,true]) {
  ROTATION_ENABLED=arm; XS.clear(); Object.keys(PRC).forEach(k=>delete PRC[k]);
  const models={};
  for(const e of Object.values(E)) {
   if((teamFx[e.team][gwNext] || []).length === 1) models[e.id]=[minutesProfile(e).pStart,gp1(e),!!fixtureMinutes(e,minExpRaw(e),gwNext,0)];
  }
  result.push(models);
 }
 return { result, gw:gwNext, fit:!!MXD?.rotation?.fit };
};`+anchor);
(async()=>{
 let bundle;
 const srv=http.createServer((req,res)=>{
  if(req.url.startsWith('/?')){res.setHeader('content-type','text/html; charset=utf-8');return res.end(html);}
  const key=req.url.slice(5), data=bundle.responses[key] || bundle.responses[key.split('?')[0]];
  res.writeHead(data?.status||404,{'content-type':data?.ct||'application/json'}); res.end(data?.body||'{}');
 });
 await new Promise(r=>srv.listen(0,r));
 const browser=await chromium.launch(); const results=[];
 try {
  for(let g=5;g<=38;g++) {
   bundle=input(g);
   const outcome=JSON.parse(z.gunzipSync(fs.readFileSync('perf/results/outcomes-hist/2024-25/gw'+g+'.json.gz')));
   const page=await browser.newPage();
   await page.clock.setFixedTime(new Date(bundle.meta.captured_at));
   await page.goto('http://localhost:'+srv.address().port+'/?debug&rotation=1#players-predict',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.FC27&&window.FC27.D&&Object.keys(window.FC27.E).length>300);
   const {result:[old,candidate],fit,gw} = await page.evaluate(()=>window.rotationReplay());
   if(gw!==g) throw Error('wrong gameweek');
   const byClub={}, boot=JSON.parse(bundle.responses['bootstrap-static/'].body);
   const fixtures=JSON.parse(bundle.responses['fixtures/'].body);
   fixtures.filter(f=>f.event!==null&&f.kickoff_time).sort((a,b)=>Date.parse(a.kickoff_time)-Date.parse(b.kickoff_time)).forEach(f=>[f.team_h,f.team_a].forEach(t=>(byClub[t] ||= []).push(f)));
   let prior=new Set(), pool=new Set();
   for(let h=Math.max(1,g-4);h<g;h++){
     const o=JSON.parse(z.gunzipSync(fs.readFileSync('perf/results/outcomes-hist/2024-25/gw'+h+'.json.gz')));
     for(const [id,stat] of Object.entries(o.els)) if(stat[1]>0) pool.add(id);
   }
   const samples=[[],[]];
   for(const e of boot.elements){
    const id=String(e.id);
    if(!old[id]||!candidate[id]||!pool.has(id)) continue;
    const seq=byClub[e.team]||[], index=seq.findIndex(f=>f.event===g);
    const congested=index>0&&Date.parse(seq[index].kickoff_time)-Date.parse(seq[index-1].kickoff_time)<4*864e5;
    const y=Number((outcome.els[id]?.[1]||0)>0), points=outcome.els[id]?.[4]||0;
    const [p,x]=old[id], [q,w,applied]=candidate[id];
    samples[+congested].push([(q-y)**2-(p-y)**2, Math.abs(w-points)-Math.abs(x-points), applied]);
   }
   results.push({g,fit,samples});
   fs.writeFileSync('/tmp/fc27-rotation-replay.json', JSON.stringify(results));
   console.log(g,fit,samples[1].length);
   await page.context().close();
  }
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

const fs=require('node:fs'), z=require('node:zlib'), http=require('node:http');
const {chromium}=require('playwright');
const source=process.argv[2];
if (!['2024-25','current-clean'].includes(source)) throw Error('Specify 2024-25 or current-clean');
const current=source==='current-clean';
const input=g=>{
 const dir='perf/inputs/'+(current?'backtest-clean':'hist-2425-clean')+'/gw'+g;
 return JSON.parse(z.gunzipSync(fs.readFileSync(dir+'/'+fs.readdirSync(dir).sort().at(-1))));
};
const anchor = 'if (/[?&]debug\\b/.test(location.search)) window.FC27 = {';
let html=fs.readFileSync('site/index.html','utf8').replace('const MINUTES_SCALE_ENABLED =', 'let MINUTES_SCALE_ENABLED =');
if (!html.includes(anchor)) throw Error('debug anchor missing');
html=html.replace(anchor,`window.minutesScaleReplay = async () => {
 await minExpEnsure(); await ensureFA([]); await loadNotes(); await modelTune();
 const result=[];
 for (const arm of [false,true]) {
  MINUTES_SCALE_ENABLED=arm; XS.clear(); Object.keys(PRC).forEach(k=>delete PRC[k]);
  const models={};
  for(const e of Object.values(E)) {
   if((teamFx[e.team][gwNext] || []).length > 0) models[e.id]=[minutesProfile(e).pStart,gp1(e),!!minutesProfile(e).exp];
  }
  result.push(models);
 }
 return { result, gw:gwNext, fit:!!MXD?.ok };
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
  for(let g=5;g<=(current?14:38);g++) {
   bundle=input(g);
   const outcome=JSON.parse(z.gunzipSync(fs.readFileSync((current?'perf/results/outcomes/':'perf/results/outcomes-hist/2024-25/')+'gw'+g+'.json.gz')));
   const page=await browser.newPage();
   await page.clock.setFixedTime(new Date(bundle.meta.captured_at));
   await page.goto('http://localhost:'+srv.address().port+'/?debug#players-predict',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.FC27&&window.FC27.D&&Object.keys(window.FC27.E).length>300);
   const {result:[old,candidate],fit,gw} = await page.evaluate(()=>window.minutesScaleReplay());
   if(gw!==g) throw Error('wrong gameweek');
   const boot=JSON.parse(bundle.responses['bootstrap-static/'].body);
   const pool=new Set();
   for(const [key, response] of Object.entries(bundle.responses)){
    const match=/^gwstats\/(\d+)\/?$/.exec(key);
    if(!match || +match[1]>=g || +match[1]<g-4 || response.status!==200) continue;
    const data=JSON.parse(response.body);
    for(const [id,stat] of Object.entries(data.els||{})) if(stat[1]>0) pool.add(id);
   }
   // Match the baseline weekly projection sum using forecasts alone, before scoring.
   const baselineTotal = Object.values(old).reduce((sum, row) => sum + row[1], 0);
   const candidateTotal = Object.values(candidate).reduce((sum, row) => sum + row[1], 0);
   const levelScale = candidateTotal > 0 ? baselineTotal / candidateTotal : 1;
   const samples=[[],[]];
   for(const e of boot.elements){
    const id=String(e.id);
    if(!old[id]||!candidate[id]||!pool.has(id)) continue;
    const y=Number((outcome.els[id]?.[1]||0)>0), points=outcome.els[id]?.[4]||0;
    const [p,x]=old[id], [q,w,applied]=candidate[id];
    samples[0].push([(q-y)**2-(p-y)**2, Math.abs(w-points)-Math.abs(x-points), applied, x-points, w-points, w*levelScale-points]);
   }
   results.push({g,fit,samples,levelScale});
   fs.writeFileSync('/tmp/fc27-minutes-scale-'+source+'.json', JSON.stringify(results));
   console.log(g,fit,samples[0].length);
   await page.context().close();
  }
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

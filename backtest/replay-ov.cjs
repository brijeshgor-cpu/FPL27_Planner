// Point-in-time replay of FC27 Baseline v1: serves the unchanged site with FPL data cut to what existed before GW G's deadline.
const http=require("node:http"),fs=require("node:fs"),path=require("node:path");const {chromium}=require("playwright");
try{const{EnvHttpProxyAgent,setGlobalDispatcher}=require("undici");setGlobalDispatcher(new EnvHttpProxyAgent());}catch(e){}
const UP="https://fc27-planner.fc27-fpl.workers.dev",BT=__dirname,HTML=process.env.HTML;
const G=+process.argv[2];const CD=BT+"/cache";
async function up(u){const f=CD+"/"+u.replace(/[^a-z0-9]/gi,"_");if(fs.existsSync(f))return JSON.parse(fs.readFileSync(f));
 for(let i=0;i<4;i++){try{const x=await fetch(UP+u,{headers:{"User-Agent":"Mozilla/5.0"}});if(x.status===404)return null;const j=await x.json();fs.writeFileSync(f,JSON.stringify(j));return j;}catch(e){await new Promise(r=>setTimeout(r,1500));}}return null;}
const OI={M:0,ST:1,G:2,A:3,XG:4,XA:5,XGC:6,CS:7,GC:8,SV:9,B:10,BPS:11,DC:12,YC:16,RC:17,PTS:24,FX:25};
const GS={};for(let g=1;g<G;g++)GS[g]=JSON.parse(fs.readFileSync(`${BT}/gs${g}.json`));
async function boot(){const b=JSON.parse(JSON.stringify(await up("/api/bootstrap-static/")));
 b.events.forEach(e=>{e.finished=e.id<G;e.data_checked=e.id<G;e.is_current=e.id===G-1;e.is_next=e.id===G;e.is_previous=e.id===G-2;});
 const S={};for(let g=1;g<G;g++)for(const[id,r]of Object.entries(GS[g].els)){const s=(S[id]||={m:0,st:0,g:0,a:0,xg:0,xa:0,xgc:0,cs:0,gc:0,sv:0,b:0,bps:0,dc:0,yc:0,rc:0,pts:0,apps:0,last:{}});
  s.m+=r[OI.M];s.st+=r[OI.ST];s.g+=r[OI.G];s.a+=r[OI.A];s.xg+=r[OI.XG];s.xa+=r[OI.XA];s.xgc+=r[OI.XGC];s.cs+=r[OI.CS];s.gc+=r[OI.GC];s.sv+=r[OI.SV];s.b+=r[OI.B];s.bps+=r[OI.BPS];s.dc+=r[OI.DC];s.yc+=r[OI.YC];s.rc+=r[OI.RC];s.pts+=r[OI.PTS];if(r[OI.M]>0)s.apps++;s.last[g]=r[OI.PTS];}
 const p90=(v,m)=>m?+(v*90/m).toFixed(2):0;
 b.elements.forEach(e=>{const s=S[e.id]||{m:0,st:0,g:0,a:0,xg:0,xa:0,xgc:0,cs:0,gc:0,sv:0,b:0,bps:0,dc:0,yc:0,rc:0,pts:0,apps:0,last:{}};
  const l4=[G-1,G-2,G-3,G-4].filter(g=>g>=1),fo=l4.length?l4.reduce((a,g)=>a+(s.last[g]||0),0)/l4.length:0;
  Object.assign(e,{minutes:s.m,starts:s.st,goals_scored:s.g,assists:s.a,expected_goals:s.xg.toFixed(2),expected_assists:s.xa.toFixed(2),expected_goal_involvements:(s.xg+s.xa).toFixed(2),
   expected_goals_conceded:s.xgc.toFixed(2),clean_sheets:s.cs,goals_conceded:s.gc,bonus:s.b,bps:s.bps,defensive_contribution:s.dc,yellow_cards:s.yc,red_cards:s.rc,total_points:s.pts,
   event_points:s.last[G-1]||0,form:fo.toFixed(1),points_per_game:(s.apps?s.pts/s.apps:0).toFixed(1),expected_goals_per_90:p90(s.xg,s.m),expected_assists_per_90:p90(s.xa,s.m),
   expected_goal_involvements_per_90:p90(s.xg+s.xa,s.m),expected_goals_conceded_per_90:p90(s.xgc,s.m),saves_per_90:p90(s.sv,s.m),defensive_contribution_per_90:p90(s.dc,s.m),
   status:"a",news:"",news_added:null,chance_of_playing_next_round:null,chance_of_playing_this_round:null,ep_next:null,ep_this:null,transfers_in_event:0,transfers_out_event:0,cost_change_event:0,price_change_projections:null});});
 return b;}
const json=(r,o,st=200)=>{r.writeHead(st,{"content-type":"application/json"});r.end(JSON.stringify(o));};
let BOOT=null;
async function apiH(p,r){
 if(p==="bootstrap-static/"){BOOT||=await boot();return json(r,BOOT);}
 if(p==="fixtures/"){const f=JSON.parse(JSON.stringify(await up("/api/fixtures/")));f.forEach(x=>{if(x.event>=G||x.event==null){x.finished=false;x.started=false;x.finished_provisional=false;x.team_h_score=null;x.team_a_score=null;x.stats=[];}});return json(r,f);}
 let m;
 if((m=/^entry\/(\d+)\/history\/$/.exec(p))){const h=JSON.parse(JSON.stringify(await up("/api/"+p)));h.current=h.current.filter(c=>c.event<G);h.chips=h.chips.filter(c=>c.event<G);return json(r,h);}
 if((m=/^entry\/(\d+)\/event\/(\d+)\/picks\/$/.exec(p))){if(+m[2]>=G)return json(r,{},404);const j=await up("/api/"+p);return j?json(r,j):json(r,{},404);}
 if((m=/^entry\/(\d+)\/transfers\/$/.exec(p))){const j=await up("/api/"+p)||[];return json(r,j.filter(t=>t.event<G));}
 if((m=/^entry\/(\d+)\/$/.exec(p))){const j=await up("/api/"+p);return json(r,j);}
 if((m=/^leagues-classic\/(\d+)\/standings\//.exec(p))){const j=JSON.parse(JSON.stringify(await up("/api/"+p)));
   for(const s of j.standings.results){const h=await up(`/api/entry/${s.entry}/history/`);const c=h.current.filter(c=>c.event<G);s.total=c.length?c[c.length-1].total_points:0;s.event_total=c.length?c[c.length-1].points:0;}
   const rs=[...j.standings.results].sort((a,b)=>b.total-a.total);rs.forEach((s,i)=>{s.rank=i+1;s.last_rank=i+1;});j.standings.results=rs;return json(r,j);}
 if((m=/^element-summary\/(\d+)\/$/.exec(p))){const j=JSON.parse(JSON.stringify(await up("/api/"+p)||{history:[],fixtures:[],history_past:[]}));j.history=(j.history||[]).filter(x=>x.round<G);return json(r,j);}
 if((m=/^gwstats\/(\d+)\/?$/.exec(p))){if(+m[1]>=G)return json(r,{error:"future"},404);return json(r,GS[+m[1]]||JSON.parse(fs.readFileSync(`${BT}/gs${m[1]}.json`)));}
 if((m=/^league-picks\/(\d+)\/(\d+)\/?$/.exec(p))){if(+m[2]>=G)return json(r,{error:"future"},404);return json(r,JSON.parse(fs.readFileSync(`${BT}/lp${m[2]}.json`)));}
 if((m=/^(gwplayers|gw)\/(\d+)\/?$/.exec(p))){if(+m[2]>=G)return json(r,{error:"future"},404);const j=await up("/api/"+p);return j?json(r,j):json(r,{},404);}
 // No historical copy exists for these: odds, scorers, midweek, news, notes, calibration, strategy, recorded advice, my-team.
 return json(r,{error:"not in replay"},404);}
const srv=http.createServer(async(q,r)=>{const u=q.url.split("#")[0],p0=u.split("?")[0];
 if(p0.startsWith("/api/")){try{await apiH(p0.slice(5)+(u.includes("?")&&p0.includes("standings")?"":""),r);}catch(e){console.error("api",p0,e.message);json(r,{},500);}return;}
 if(/^\/(kit|photo)\//.test(p0)){r.writeHead(404);r.end();return;}
 if(p0==="/"||p0==="/index.html"){r.writeHead(200,{"content-type":"text/html; charset=utf-8"});r.end(fs.readFileSync(HTML));return;}
 if(p0==="/data.json"){r.writeHead(404);r.end();return;}
 r.writeHead(404);r.end();});
srv.listen(0,async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900}});const p=await ctx.newPage();
 p.on('pageerror',e=>console.error('ERR',e.message));
 const ev=(await up("/api/bootstrap-static/")).events.find(e=>e.id===G);await p.clock.setFixedTime(new Date(Date.parse(ev.deadline_time)-3*3600e3));
 await p.goto(`http://localhost:${srv.address().port}/?debug&exp=ov#players-predict`);
 await p.waitForFunction(()=>window.FC27&&window.FC27X,null,{timeout:240000});
 await p.waitForTimeout(4000);
 const MYP=JSON.parse(fs.readFileSync(`${BT}/lp${G}.json`)).managers.find(m=>m.entry===1965328).picks;
 const out=await p.evaluate(async([G,MYP])=>{const X=window.FC27X;await X.ensureFA([]);try{await X.modelTune();}catch(e){}X.reset();
   const lp=await (await fetch(`api/league-picks/111899/${G-1}`)).json();
   const rows={};for(const e of Object.values(FC27.E)){if(!X.hasFx(e,G))continue;const mp=FC27.minutesProfile(e);let sc=null;try{sc=X.scoreChance(e,X.gwTO());}catch(x){}
     rows[e.id]={t:e.element_type,team:e.team,xp:+FC27.gp1(e).toFixed(3),x5:+X.gp5(e).toFixed(3),ps:+mp.pStart.toFixed(3),p60:+mp.p60.toFixed(3),pp:+mp.pPlay.toFixed(3),xm:+mp.xMins.toFixed(1),hc:+X.haulChance(e).toFixed(4),sp:sc?+sc.p.toFixed(4):null,lam:sc?+sc.lam.toFixed(4):null,mins:e.minutes,pts:e.total_points};}
   let cap=null;try{const ids=MYP.map(x=>x[0]);const adv=X.gwAdvice({ids,cap:ids[0],vc:ids[1],xf:[]});const c=adv.find(x=>x.sec==="cap"&&x.capId);cap=c?{id:c.capId,vc:c.vcId,cands:c.capCands,stance:c.capStance}:null;}catch(e){cap={err:e.message};}
   const V={};for(const m of [2,4,8]){V["m"+m]=await FC27.ovFit({m});}
   const P4=V.m4;const out2={G,rows,cap,fit:{}};
   for(const [k,p] of Object.entries(V)) out2.fit[k]=p&&{k:p.k,c:p.c,rho:p.rho,d:p.d,flat:p.flat,ll:p.ll,llInd:p.llInd,n:p.n,ho:p.ho};
   if(P4){const vars={m2:V.m2,m4:P4,m8:V.m8,nodrift:{...P4,d:1},norho:{...P4,rho:0},flat:{...P4,k:0,c:P4.flat}};
     out2.hz={};for(const h of [1,2,4,8,14-G]){if(h<1||G+h-1>13||out2.hz[h])continue;out2.hz[h]=FC27.ovBacktest(h,vars);}
     // decisions: chase/steady and the captain league view, baseline (no fit) vs Exp-A (m4)
     const dec={};for(const [nm,p] of [["base",null],["exp",P4]]){FC27.ovSet(p);X.resetLG();const st=FC27.titleSim(false),ch=FC27.titleSim(true);const mi=st.ms.findIndex(x=>x.entry===1965328);
       let lv="";try{if(cap&&cap.cands)lv=X.lfc(cap.cands,cap.id);}catch(e){lv="ERR "+e.message;}
       dec[nm]={win:st.win[mi],top6:st.top6[mi],cwin:ch.win[mi],ctop6:ch.top6[mi],lv};}
     FC27.ovSet(null);X.resetLG();out2.dec=dec;}
   return out2;},[G,MYP]);
 fs.writeFileSync(`${BT}/rx${G}.json`,JSON.stringify(out));console.log("GW",G,"players",Object.keys(out.rows).length,"fit",JSON.stringify(out.fit&&out.fit.m4).slice(0,200));
 await b.close();srv.close();});

const {chromium,devices}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];const U='http://localhost:8787/';
const c=await b.newContext({...devices['iPhone 14'],hasTouch:false,isMobile:false});const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.goto(U);await p.waitForSelector('#playBtn:not([disabled])');await p.click('#playBtn');await p.waitForTimeout(200);
console.log('old ids present:',await p.evaluate(()=>['pwTime','pwHint','cchip'].map(i=>!!document.getElementById(i))));
const WL=['ATE','EAT','TEA','ONE','NOT','TON','RAT','ART','TAR','SET','TEN','NET','ERA','ARE','EAR','ORE','ROE','LET','LIT','SIT','ITS','AIL','ALE','LEA','SEA','USE','SUN','RUN','URN','DEN','END','RED','DOE','ODE','ANT','TAN','RAN','OAT','TOE','DOT','POT','TOP','OPT','RIP','PIE','TIE','LIE','OIL','SOL','NIL','RATE','TEAR','SEAT','EAST','REST','NEST','TONE','NOTE','LINE','TILE','RISE','SIRE','STAR','RATS','ARTS'];
for(let round=0;round<4;round++){
  const path=await p.evaluate(WL=>{const G=WW.state();const NB=[];for(let i=0;i<16;i++){const r=i>>2,c=i&3,o=[];for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){if(!a&&!b)continue;const R=r+a,C=c+b;if(R>=0&&R<4&&C>=0&&C<4)o.push(R*4+C)}NB.push(o)}
    for(const W of WL){if(G.found.some(f=>f.w===W))continue;let out=null;const go=(i,pos,used,pth)=>{if(out)return;const f=G.tiles[i].l==='Q'?'QU':G.tiles[i].l;if(W.substr(pos,f.length)!==f)return;pth=[...pth,i];if(pos+f.length===W.length){out=pth;return}used[i]=1;for(const j of NB[i])if(!used[j])go(j,pos+f.length,used,pth);used[i]=0};for(let i=0;i<16;i++)go(i,0,[],[]);if(out)return out}return null},WL);
  if(path){const els=await p.$$('#grid .t');const pts=[];for(const i of path){const bb=await els[i].boundingBox();pts.push([bb.x+bb.width/2,bb.y+bb.height/2])}
    await p.mouse.move(...pts[0]);await p.mouse.down();for(const q of pts.slice(1))await p.mouse.move(q[0],q[1],{steps:4});await p.mouse.up();await p.waitForTimeout(200);}
  if(round<3){await p.click('#pwShuf');await p.waitForTimeout(200);}
}
await p.screenshot({path:'f-play.png'});
const st=await p.evaluate(()=>({pts:WW.state().pts,n:WW.state().found.map(f=>f.w+':'+f.l),lay:WW.state().layouts.length}));
await p.click("#finBtn");await p.waitForTimeout(200);await p.screenshot({path:"f-fin.png"});await p.click("#finYes");await p.waitForTimeout(300);await p.fill('#nick','Shuffler');await p.click('#postForm button');await p.waitForTimeout(600);console.log('leaderboard opened:',await p.evaluate(()=>document.getElementById('boardDlg').open));await p.click('#boardDlg [data-close]');await p.waitForTimeout(200);
console.log(JSON.stringify(st),'|',await p.textContent('#postMsg'));await p.screenshot({path:'f-over.png'});
await p.click('#homeBtn');await p.waitForTimeout(200);await p.screenshot({path:'f-home.png'});
console.log('errs',errs);await b.close()})();

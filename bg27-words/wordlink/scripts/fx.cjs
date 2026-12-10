// Screenshots the tile feedback: a found word (green hop), a repeat (amber shake), a non-word (red shake).
const {chromium,devices}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];
const c=await b.newContext({...devices['iPhone 14'],hasTouch:false,isMobile:false,deviceScaleFactor:1});const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:8787/');await p.waitForSelector('#playBtn:not([disabled])');await p.click('#playBtn');await p.waitForTimeout(200);
const tryPath=async(path)=>{const els=await p.$$('#grid .t');const pts=[];for(const i of path){const bb=await els[i].boundingBox();pts.push([bb.x+bb.width/2,bb.y+bb.height/2])}
  await p.mouse.move(...pts[0]);await p.mouse.down();for(const q of pts.slice(1))await p.mouse.move(q[0],q[1],{steps:3});await p.mouse.up();};
const WL=['RATE','TEAR','SEAT','EAST','REST','NEST','TONE','NOTE','LINE','TILE','RISE','STAR','ATE','EAT','TEA','ONE','NOT','TON','RAT','ART','TAR','SET','TEN','NET','ERA','ARE','EAR','ORE','LET','SIT','SEA','USE','DEN','END','RED','ANT','TAN','OAT','TOE','DOT','POT','TOP','TIE','LIE','OIL'];
const find=async W=>p.evaluate(W=>{const G=WW.state();const NB=i=>{const r=i>>2,c=i&3,o=[];for(let a=-1;a<=1;a++)for(let d=-1;d<=1;d++){if(!a&&!d)continue;const R=r+a,C=c+d;if(R>=0&&R<4&&C>=0&&C<4)o.push(R*4+C)}return o};
  let out=null;const go=(i,pos,pth)=>{if(out)return;const f=G.tiles[i].l==='Q'?'QU':G.tiles[i].l;if(W.substr(pos,f.length)!==f)return;pth=[...pth,i];if(pos+f.length===W.length){out=pth;return}for(const j of NB(i))if(!pth.includes(j))go(j,pos+f.length,pth)};for(let i=0;i<16;i++)go(i,0,[]);return out},W);
let wp=null,ww=null;for(const W of WL){const r=await find(W);if(r){wp=r;ww=W;break}}
await tryPath(wp);await p.waitForTimeout(220);await p.screenshot({path:'fx-ok.png'});await p.waitForTimeout(900);
await tryPath(wp);await p.waitForTimeout(120);await p.screenshot({path:'fx-dup.png'});await p.waitForTimeout(900);
// a short path that is (almost certainly) not a word
let bad=null;for(const pth of [[0,1,2],[3,2,1],[12,13,14],[15,14,13],[0,5,10],[4,8,12]]){const w=await p.evaluate(pth=>pth.map(i=>WW.state().tiles[i].l).join(''),pth);if(!(await p.evaluate(w=>WW.state().found.some(f=>f.w===w),w))){bad=pth;break}}
await tryPath(bad);await p.waitForTimeout(120);await p.screenshot({path:'fx-bad.png'});
console.log('word',ww,'found',await p.evaluate(()=>WW.state().found.map(f=>f.w)),'errs',errs);await b.close()})();

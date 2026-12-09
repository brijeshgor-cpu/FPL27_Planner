// Checks ?reset: finish today's grid, open ?reset, and today's grid is playable again.
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await (await b.newContext()).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:8787/');await p.waitForSelector('#playBtn:not([disabled])');await p.click('#playBtn');await p.waitForTimeout(200);
await p.click('#finBtn');await p.click('#finYes');await p.waitForTimeout(300);await p.click('#homeBtn');await p.waitForTimeout(200);
const before=await p.evaluate(()=>!!document.querySelector('#playBtn'));
await p.goto('http://localhost:8787/?reset');await p.waitForTimeout(800);await p.waitForSelector('#playBtn:not([disabled])',{timeout:5000}).catch(()=>{});
const after=await p.evaluate(()=>({play:!!document.querySelector('#playBtn'),url:location.search,stats:localStorage.getItem('bg27ww:stats')}));
console.log('play button before reset:',before,'after:',JSON.stringify(after),'errs',errs);await b.close()})();

const {boardFor}=require('../src/gen.js');const fs=require('fs');
const W=new Set(),P=new Set();for(const w0 of fs.readFileSync(process.argv[2],'utf8').split('\n')){if(w0.length<3)continue;const w=w0.toUpperCase();W.add(w);for(let i=1;i<w.length;i++)P.add(w.slice(0,i))}
const NB=[];for(let i=0;i<16;i++){const r=i>>2,c=i&3,o=[];for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){if(!a&&!b)continue;const R=r+a,C=c+b;if(R>=0&&R<4&&C>=0&&C<4)o.push(R*4+C)}NB.push(o)}
function solve(L){const s=new Set();const f=(i,str,u)=>{str+=L[i]==='Q'?'QU':L[i];if(!P.has(str)&&!W.has(str))return;u[i]=1;if(str.length>=3&&W.has(str))s.add(str);if(P.has(str))for(const j of NB[i])if(!u[j])f(j,str,u);u[i]=0};for(let i=0;i<16;i++)f(i,'',[]);return s.size}
const LAUNCH=20796, DAYS=1100; // 2026-12-09, grid #1: changing it changes every published boardconst out=[],n=[];
for(let d=LAUNCH;d<LAUNCH+DAYS;d++){let best=null;for(let k=0;k<30;k++){const b=boardFor(d,k);const s=solve(b.letters);if(!best||s>best.s)best={...b,s}}out.push(best.letters.join('')+best.x2.toString(16));n.push(best.s)}
fs.writeFileSync('src/boards.txt',out.join(''));n.sort((a,b)=>a-b);console.log('LAUNCH',LAUNCH,new Date(LAUNCH*864e5).toISOString().slice(0,10),'min',n[0],'p10',n[110],'median',n[550],'bytes',out.join('').length);

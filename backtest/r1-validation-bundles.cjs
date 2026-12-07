const fs = require('node:fs'), zlib = require('node:zlib'), path = require('node:path');
const cache = path.resolve('backtest/cache/hist/2025-26/bt');
const out = path.resolve('backtest/cache/r1-validation');
const code = fs.readFileSync('backtest/snapshot.cjs', 'utf8').split('// ---------- writing (append-only) ----------')[0];
const {rebuiltSource, deriveBundle} = new Function('require', '__dirname', 'cache',
  code + '\nCACHE = cache; return {rebuiltSource, deriveBundle};')(require, __dirname, cache);
const read = (file) => JSON.parse(fs.readFileSync(file));
async function build() {
  fs.mkdirSync(out, {recursive:true});
  const boot = read(path.join(cache,'http','_api_bootstrap_static_'));
  const league = 'leagues-classic/111899/standings/';
  const members = read(path.join(cache,'http','_api_leagues_classic_111899_standings_')).standings.results;
  for (let g=5;g<=19;g++) {
    const source = rebuiltSource(g);
    const keys = ['bootstrap-static/','fixtures/',league,...members.flatMap(({entry}) => [
      'entry/'+entry+'/', 'entry/'+entry+'/history/', 'entry/'+entry+'/transfers/',
      'entry/'+entry+'/event/'+(g-1)+'/picks/',
    ]), ...Array.from({length:g-1},(_,i)=>'gwstats/'+(i+1)),
      ...boot.elements.map(e=>'element-summary/'+e.id+'/')];
    const responses = {};
    for (const key of keys) responses[key] = await source(key);
    responses[league+'?page_standings=1']=responses[league];
    const deadline=boot.events.find(e=>e.id===g).deadline_time;
    const {b} = deriveBundle({meta:{kind:'hist-2526-clean',season:'2025-26',gw:g,deadline,
      captured_at:new Date(Date.parse(deadline)-10800000).toISOString()},responses}, ['price','own','pens','fdr'],cache);
    fs.writeFileSync(path.join(out,'bundle-'+g+'.json.gz'),zlib.gzipSync(JSON.stringify(b)));
    const gs=read(path.join(cache,'gs'+g+'.json'));
    const els=Object.fromEntries(Object.entries(gs.els).map(([id,r])=>[id,[r[0],r[1],r[2],r[3],r[24]]]));
    fs.writeFileSync(path.join(out,'outcome-'+g+'.json.gz'),zlib.gzipSync(JSON.stringify({els})));
  }
}
build().catch(e=>{console.error(e);process.exitCode=1;});

// BG27 Wordhunt: shared puzzle logic. The page and the Worker both include this file,
// so everyone (and the server's score check) gets the same board for the same day.
const LAUNCH = Date.UTC(2026, 10, 28) / 864e5; // Puzzle #1 = Sat 28 Nov 2026
const SIZE = 8;
const WORDS = 8;

// UK themes: one a day, in a fixed shuffled order, with no repeat until every theme has been used.
const THEMES = [
  ["British Breakfast", "The full English and friends", "BACON SAUSAGE BEANS TOAST EGGS MUSHROOMS TOMATO HASHBROWN KIPPERS PORRIDGE MARMALADE CRUMPET TEA BUTTER JUICE FRYUP"],
  ["At the Seaside", "A day out by the sea", "PIER DONKEY ROCK DECKCHAIR SANDCASTLE ARCADE PROMENADE BEACH SEAGULL ICECREAM BUCKET SPADE WINDBREAK RAINCOAT SHELLS WAVES SUNCREAM CRAB"],
  ["London Landmarks", "Sights of the capital", "BIGBEN LONDONEYE SHARD GHERKIN BUCKINGHAM TRAFALGAR PICCADILLY HYDEPARK SOHO CAMDEN THAMES NELSON SOUTHBANK GREENWICH TOWER MAYFAIR BRIXTON STPAULS"],
  ["The Royals", "Crowns, palaces and corgis", "CROWN THRONE PALACE CORGI SCEPTRE PRINCE PRINCESS DUKE DUCHESS KING QUEEN CORONATION WINDSOR BALMORAL JUBILEE"],
  ["Football Clubs", "From the Prem to the SPL", "ARSENAL CHELSEA EVERTON FULHAM WOLVES BRENTFORD LIVERPOOL BURNLEY LEEDS SUNDERLAND CELTIC RANGERS VILLA SPURS FOREST"],
  ["Cricket", "Howzat?", "WICKET BOUNDARY BOWLER BATSMAN STUMPS BAILS UMPIRE OVER CENTURY DUCK SPINNER YORKER GULLY LORDS OVAL"],
  ["Down the Pub", "Last orders at the bar", "PINT ALE BITTER CIDER LANDLORD DARTS QUIZ JUKEBOX CRISPS SNUG LAGER STOUT BARMAID ROUND SCAMPI"],
  ["Sunday Roast", "The best meal of the week", "BEEF YORKSHIRE GRAVY PARSNIP ROASTIES CARROTS STUFFING CHICKEN LAMB MINTSAUCE SPROUTS PORK CRACKLING PEAS SPUDS GREENS"],
  ["British Weather", "Bring a brolly", "DRIZZLE RAIN FOG MIST SLEET GALE DREICH MIZZLE BLUSTERY CLOUDY SUNNY HAIL FROST THUNDER HEATWAVE"],
  ["British Slang", "Proper British", "CUPPA BLOKE SKINT CHUFFED KNACKERED GOBSMACKED MINT DODGY BRILLIANT CHEEKY NAFF QUID FAFF BUTTY CHEERS"],
  ["English Counties", "Shire to shire", "KENT ESSEX DEVON CORNWALL SURREY DORSET SUFFOLK NORFOLK YORKSHIRE LANCASHIRE CUMBRIA SOMERSET RUTLAND DURHAM SUSSEX"],
  ["Bonnie Scotland", "North of the border", "HAGGIS KILT TARTAN BAGPIPES LOCH GLEN HIGHLANDS THISTLE CEILIDH IRNBRU SHORTBREAD EDINBURGH WHISKY CABER NESSIE"],
  ["Wonderful Wales", "Croeso i Gymru", "DRAGON CARDIFF SNOWDON LEEK DAFFODIL RUGBY CAWL CHOIR EISTEDDFOD SWANSEA CASTLE VALLEYS ANGLESEY CONWY HARP"],
  ["British Christmas", "Crackers and carols", "PANTO CRACKER MINCEPIE PUDDING TURKEY BAUBLE TINSEL STOCKING CAROLS SPROUT BOXINGDAY SANTA SNOWMAN MISTLETOE HOLLY"],
  ["Bonfire Night", "Remember, remember", "FIREWORKS BONFIRE GUYFAWKES SPARKLER ROCKET TOFFEE PARKIN GUNPOWDER TREASON PLOT EMBERS FLAMES CATHERINE SKYROCKET SPARKS GUY SMOKE BANGER"],
  ["Afternoon Tea", "Pinkies up", "TEAPOT SCONE JAM CLOTTED CREAM BISCUIT DIGESTIVE HOBNOB JAFFACAKE BOURBON SAUCER KETTLE MILK SUGAR EARLGREY"],
  ["On the Telly", "British TV favourites", "CORRIE EASTENDERS DOCTORWHO BAKEOFF MASTERMIND BLUEPETER EMMERDALE FAWLTY BLACKADDER GOGGLEBOX TOPGEAR SOAPS TELLY NEWSNIGHT SITCOM SHERLOCK LUTHER IPLAYER QUIZSHOW ADVERTS"],
  ["Getting About", "Trains, buses and roundabouts", "TUBE BUS TRAIN TAXI OYSTER PLATFORM LORRY ROUNDABOUT MOTORWAY CANALBOAT FERRY TRAM TICKET ZEBRA COACH"],
  ["The Allotment", "Green fingers", "ALLOTMENT SHED TROWEL ROSES HEDGE LAWN GNOME COMPOST GREENHOUSE WELLIES POTTING DAHLIA MOWER MARROW RHUBARB"],
  ["British Wildlife", "Hedgerows and hills", "BADGER HEDGEHOG FOX OTTER SQUIRREL ROBIN PUFFIN STAG HARE OWL KINGFISHER WREN SEAL ADDER DORMOUSE"],
  ["School Days", "Back to class", "BLAZER TIE SATCHEL PREFECT DINNERLADY PLAYGROUND TERM ASSEMBLY HOMEWORK GCSE ALEVELS CONKERS REGISTER UNIFORM HOUSE"],
  ["British Authors", "On the bookshelf", "DICKENS AUSTEN BRONTE ORWELL TOLKIEN DAHL ROWLING CHAUCER KEATS BYRON HARDY WOOLF BLYTON MILTON SHELLEY"],
  ["Brit Music", "Bands and legends", "BEATLES OASIS BLUR QUEEN STONES ADELE COLDPLAY PULP WHAM BOWIE ELGAR RADIOHEAD SPICEGIRLS MADNESS PROMS"],
  ["Castles and Kings", "A trip through history", "CASTLE MOAT KNIGHT ARMOUR TUDOR NORMAN VIKING CELT ROMANS HADRIAN STONEHENGE ABBEY WARWICK MAGNACARTA DUNGEON"],
  ["The Chippy", "Salt and vinegar?", "COD HADDOCK CHIPS BATTER VINEGAR SALT MUSHYPEAS CURRYSAUCE PLAICE SCAMPI SAVELOY GHERKIN BUTTY KETCHUP SKATE"],
  ["Wimbledon", "Strawberries and cream", "WIMBLEDON STRAWBERRY CREAM SERVE ACE DEUCE VOLLEY RACKET NET LOVE BALLGIRL MURRAY GRASS UMPIRE TIEBREAK"],
  ["Proper Puddings", "Save room for afters", "CRUMBLE TRIFLE CUSTARD ETONMESS ROLYPOLY BAKEWELL TREACLE SPONGE JELLY SYLLABUB FOOL ECCLES BANOFFEE SUMMER FLAPJACK"],
  ["UK Cities", "Up and down the country", "LONDON LEEDS BRISTOL LIVERPOOL LEICESTER NOTTINGHAM GLASGOW BELFAST CARDIFF YORK BATH OXFORD CAMBRIDGE NEWCASTLE BRIGHTON DERBY HULL DUNDEE PERTH BANGOR"],
  ["Countryside", "A walk in the country", "MEADOW HEDGEROW STILE MOOR DALES FELL COTTAGE VILLAGE FARM TRACTOR SHEEP BARN BRIDLEWAY THATCH BRAMBLE"],
  ["The High Street", "Popping to the shops", "BAKERY BUTCHER CHEMIST NEWSAGENT POSTOFFICE CAFE BANK BOOKIES BARBER FLORIST MARKET BOUTIQUE LAUNDRETTE HARDWARE GREENGROCER CHARITY DELI"],
  ["Pounds and Pence", "Old money and new", "POUND PENNY QUID FIVER TENNER SHILLING GUINEA STERLING SOVEREIGN FARTHING CROWN PENCE GRAND BOB NICKER"],
  ["Rugby Union", "Scrum down", "SCRUM LINEOUT TRY CONVERSION RUCK MAUL HOOKER PROP FLANKER WINGER FULLBACK SIXNATIONS TWICKENHAM LIONS SINBIN"],
].map(([name, blurb, words]) => ({ name, blurb, words: words.split(" ").filter(w => w.length >= 3 && w.length <= SIZE) }));

// Difficulty is drawn at random each day (the same for everyone). Every level mixes directions;
// "mix" sets the minimum number of diagonal and backwards words and the most words allowed in one direction.
const LEVELS = {
  easy:   { label: "Easy",   count: WORDS, dirs: ["E", "S", "SE"], note: "Across, down and diagonal",
            mix: { diag: 2, back: 0, maxSame: 4 }, decoys: 0, tiers: [45, 60, 90, 120, 180] },
  medium: { label: "Medium", count: WORDS, dirs: ["E", "W", "S", "N", "SE", "NE"], note: "Left, right, up, down and diagonal",
            mix: { diag: 2, back: 2, maxSame: 3 }, decoys: 2, tiers: [75, 105, 150, 210, 300] },
  hard:   { label: "Hard",   count: WORDS, dirs: ["E", "W", "S", "N", "SE", "NE", "NW", "SW"], note: "Any direction, mostly diagonal and backwards",
            mix: { diag: 4, back: 4, maxSame: 2 }, decoys: 4, tiers: [120, 150, 210, 300, 420] },
};
const DIRS = { E: [0, 1], S: [1, 0], SE: [1, 1], NE: [-1, 1], W: [0, -1], N: [-1, 0], NW: [-1, -1], SW: [1, -1] };

function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 1831565813 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(list, seed) {
  const o = list.slice(), r = rng(seed);
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}
const THEME_ORDER = shuffle(THEMES.map((_, i) => i), 2027);
function themeFor(day) { const n = THEME_ORDER.length; return THEMES[THEME_ORDER[((day - LAUNCH) % n + n) % n]]; }
// Every Daily Hunt is Hard. (Easy and Medium stay defined in case a mode wants them later.)
function levelFor(day) { return "hard"; }

// Filler letters: rough English frequency on Easy; on Medium and Hard, mostly letters from the theme's own words,
// plus decoys (a word missing its last letter), so the grid doesn't give words away.
const FILL = "EEEEEEAAAAARRRRIIIIOOOOTTTTNNNNSSSSLLLCCCUUDDDPPMMHHGGBBFYWKVXZJQ";
const DIAG = new Set(["SE", "NE", "NW", "SW"]), BACK = new Set(["W", "N", "NW", "SW"]);
function cellsFree(G, w, r0, c0, d) {
  const [dr, dc] = DIRS[d], r1 = r0 + dr * (w.length - 1), c1 = c0 + dc * (w.length - 1);
  if (r1 < 0 || r1 >= SIZE || c1 < 0 || c1 >= SIZE) return -1;
  let overlap = 0;
  for (let i = 0; i < w.length; i++) { const ch = G[r0 + dr * i][c0 + dc * i]; if (ch && ch !== w[i]) return -1; if (ch) overlap++; }
  return overlap === w.length ? -1 : overlap;
}
function put(G, w, r0, c0, d) { const [dr, dc] = DIRS[d]; for (let i = 0; i < w.length; i++) G[r0 + dr * i][c0 + dc * i] = w[i]; }
// How many times a word can be read in the grid (any direction).
function countIn(grid, w) {
  let n = 0;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) for (const d in DIRS) {
    const [dr, dc] = DIRS[d]; let i = 0;
    while (i < w.length) { const y = r + dr * i, x = c + dc * i; if (y < 0 || y >= SIZE || x < 0 || x >= SIZE || grid[y][x] !== w[i]) break; i++; }
    if (i === w.length) n++;
  }
  return n;
}
// Change GRID_SALT to issue a fresh set of boards (same themes) for every day.
const GRID_SALT = 3101;
const PUZ = {};
function puzzleFor(day) {
  if (PUZ[day]) return PUZ[day];
  let p;
  for (let k = 0; k < 12; k++) { p = build(day, k); if (p.clean) break; }
  return PUZ[day] = p;
}
function build(day, k) {
  const theme = themeFor(day), lv = levelFor(day), L = LEVELS[lv], r = rng(day * 104729 + GRID_SALT + k * 7919);
  const cells = []; for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) cells.push([y, x]);
  let best = null;
  for (let attempt = 0; attempt < 200 && !(best && best.ok); attempt++) {
    const G = Array.from({ length: SIZE }, () => Array(SIZE).fill("")), pl = [], used = {};
    const pool = shuffle(theme.words, day * 31 + 7 + attempt * 977 + k * 131);
    for (const w of pool) {
      if (pl.length >= L.count) break;
      // Each word tries the directions in a fresh random order, so the layout changes every day.
      const dirs = shuffle(L.dirs, Math.floor(r() * 1e9));
      let done = false;
      for (const d of dirs) {
        if ((used[d] || 0) >= L.mix.maxSame) continue;
        for (const [y, x] of shuffle(cells, Math.floor(r() * 1e9))) {
          if (cellsFree(G, w, y, x, d) < 0) continue;
          put(G, w, y, x, d); pl.push({ w, r: y, c: x, d }); used[d] = (used[d] || 0) + 1; done = true; break;
        }
        if (done) break;
      }
    }
    const diag = pl.filter(p => DIAG.has(p.d)).length, back = pl.filter(p => BACK.has(p.d)).length;
    const ok = pl.length >= L.count && diag >= L.mix.diag && back >= L.mix.back;
    const score = pl.length * 10 + Math.min(diag, L.mix.diag) + Math.min(back, L.mix.back);
    if (!best || ok || score > best.score) best = { G, pl, ok, score };
  }
  const { G, pl: placed } = best;
  // Decoys: a theme word (not in today's list) minus its last letter, placed where it fits.
  const spare = shuffle(theme.words.filter(w => !placed.some(p => p.w === w) && w.length >= 5), day * 13 + 5);
  for (let k = 0, n = 0; k < spare.length && n < L.decoys; k++) {
    const w = spare[k].slice(0, -1), d = L.dirs[Math.floor(r() * L.dirs.length)];
    for (const [y, x] of shuffle(cells, Math.floor(r() * 1e9))) if (cellsFree(G, w, y, x, d) >= 0) { put(G, w, y, x, d); n++; break; }
  }
  // Fill the gaps, and make sure each of today's words can be read only once.
  const bag = L.decoys ? placed.map(p => p.w).join("") + FILL.slice(0, 30) : FILL;
  let grid, clean = false;
  for (let t = 0; t < 50 && !clean; t++) {
    grid = G.map(row => row.map(ch => ch || bag[Math.floor(r() * bag.length)]).join(""));
    clean = placed.every(p => countIn(grid, p.w) === 1);
  }
  placed.sort((a, b) => a.w.localeCompare(b.w));
  return { day, theme, level: lv, grid, words: placed, clean };
}

// Points: finish faster for more. The time bands stretch with the day's difficulty. Not finishing scores 0.
const BASE_POINTS = [600, 500, 400, 300, 200, 100];
function pointsFor(won, s, lv) {
  if (!won) return 0;
  const t = LEVELS[lv].tiers;
  for (let i = 0; i < t.length; i++) if (s <= t[i]) return BASE_POINTS[i];
  return 100;
}
// A day ranks by most words found (a full board first), then fastest time. Identical results share a place.
function gameCmp(a, b) { return (b.f - a.f) || (a.s - b.s); }
// Weeks and months rank by total points, then least total time.
function periodCmp(a, b) { return (b.pts - a.pts) || (a.s - b.s); }
// All-time: the best single games, by points then fastest time.
function bestCmp(a, b) { return (b.pts - a.pts) || (a.s - b.s); }
function ranks(list, cmp) { const r = []; list.forEach((e, i) => r.push(i && cmp(list[i - 1], e) === 0 ? r[i - 1] : i + 1)); return r; }
function weekStart(day) { const dow = new Date(day * 864e5).getUTCDay(); return day - ((dow + 6) % 7); }

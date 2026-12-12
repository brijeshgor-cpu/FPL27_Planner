// BG27 Wordhunt: shared puzzle logic. The page and the Worker both include this file,
// so everyone (and the server's score check) gets the same board for the same day.
const LAUNCH = Date.UTC(2026, 10, 28) / 864e5; // Puzzle #1 = Sat 28 Nov 2026
const SIZE = 8;
const WORDS = 8;

// Well-known themes from around the world (plus some British favourites). Each day's theme is drawn at random,
// never repeating one used in the previous 30 days. Day #1 stays British Christmas (scores were posted on it).
const THEMES = [
  ["British Breakfast", "The full English and friends", "BACON SAUSAGE BEANS TOAST EGGS MUSHROOMS TOMATO HASHBROWN KIPPERS PORRIDGE MARMALADE CRUMPET TEA BUTTER JUICE FRYUP"],
  ["London Landmarks", "Sights of the capital", "BIGBEN LONDONEYE SHARD GHERKIN BUCKINGHAM TRAFALGAR PICCADILLY HYDEPARK SOHO CAMDEN THAMES NELSON SOUTHBANK GREENWICH TOWER MAYFAIR BRIXTON STPAULS"],
  ["The Royals", "Crowns, palaces and corgis", "CROWN THRONE PALACE CORGI SCEPTRE PRINCE PRINCESS DUKE DUCHESS KING QUEEN CORONATION WINDSOR BALMORAL JUBILEE"],
  ["Football Clubs", "From the Prem to the SPL", "ARSENAL CHELSEA EVERTON FULHAM WOLVES BRENTFORD LIVERPOOL BURNLEY LEEDS SUNDERLAND CELTIC RANGERS VILLA SPURS FOREST"],
  ["Cricket", "Howzat?", "WICKET BOUNDARY BOWLER BATSMAN STUMPS BAILS UMPIRE OVER CENTURY DUCK SPINNER YORKER GULLY LORDS OVAL"],
  ["Down the Pub", "Last orders at the bar", "PINT ALE BITTER CIDER LANDLORD DARTS QUIZ JUKEBOX CRISPS SNUG LAGER STOUT BARMAID ROUND SCAMPI"],
  ["Bonnie Scotland", "North of the border", "HAGGIS KILT TARTAN BAGPIPES LOCH GLEN HIGHLANDS THISTLE CEILIDH IRNBRU SHORTBREAD EDINBURGH WHISKY CABER NESSIE"],
  ["British Christmas", "Crackers and carols", "PANTO CRACKER MINCEPIE PUDDING TURKEY BAUBLE TINSEL STOCKING CAROLS SPROUT BOXINGDAY SANTA SNOWMAN MISTLETOE HOLLY"],
  ["Afternoon Tea", "Pinkies up", "TEAPOT SCONE JAM CLOTTED CREAM BISCUIT DIGESTIVE HOBNOB JAFFACAKE BOURBON SAUCER KETTLE MILK SUGAR EARLGREY"],
  ["British Wildlife", "Hedgerows and hills", "BADGER HEDGEHOG FOX OTTER SQUIRREL ROBIN PUFFIN STAG HARE OWL KINGFISHER WREN SEAL ADDER DORMOUSE"],
  ["Brit Music", "Bands and legends", "BEATLES OASIS BLUR QUEEN STONES ADELE COLDPLAY PULP WHAM BOWIE ELGAR RADIOHEAD SPICEGIRLS MADNESS PROMS"],
  ["Castles and Kings", "A trip through history", "CASTLE MOAT KNIGHT ARMOUR TUDOR NORMAN VIKING CELT ROMANS HADRIAN STONEHENGE ABBEY WARWICK MAGNACARTA DUNGEON"],
  ["Wimbledon", "Strawberries and cream", "WIMBLEDON STRAWBERRY CREAM SERVE ACE DEUCE VOLLEY RACKET NET LOVE BALLGIRL MURRAY GRASS UMPIRE TIEBREAK"],
  ["UK Cities", "Up and down the country", "LONDON LEEDS BRISTOL LIVERPOOL LEICESTER NOTTINGHAM GLASGOW BELFAST CARDIFF YORK BATH OXFORD CAMBRIDGE NEWCASTLE BRIGHTON DERBY HULL DUNDEE PERTH BANGOR"],
  ["Fruit Bowl", "Five a day", "APPLE BANANA CHERRY MANGO PEACH PLUM GRAPE LEMON LIME KIWI PAPAYA MELON ORANGE APRICOT LYCHEE"],
  ["Wild Animals", "Out on safari", "LION TIGER ZEBRA GIRAFFE HIPPO RHINO CHEETAH LEOPARD GORILLA PANDA KOALA JAGUAR HYENA BISON MOOSE"],
  ["Ocean Life", "Under the sea", "SHARK WHALE DOLPHIN OCTOPUS SQUID CORAL TURTLE STINGRAY SEAHORSE CRAB LOBSTER JELLY SEAL ORCA STARFISH"],
  ["Outer Space", "To infinity", "PLANET COMET GALAXY NEBULA ORBIT ROCKET METEOR MARS VENUS SATURN JUPITER ASTEROID MOON STAR ECLIPSE"],
  ["World Capitals", "Capital cities", "PARIS ROME TOKYO MADRID BERLIN CAIRO LIMA OTTAWA DUBLIN ATHENS VIENNA OSLO NAIROBI HAVANA SEOUL"],
  ["Countries", "Around the globe", "FRANCE JAPAN BRAZIL CANADA EGYPT INDIA MEXICO SPAIN ITALY CHINA KENYA PERU NORWAY GREECE CHILE"],
  ["World Landmarks", "Bucket-list sights", "EIFFEL PYRAMIDS TAJMAHAL ALHAMBRA PETRA KREMLIN LOUVRE PANTHEON SPHINX ALAMO LIBERTY ANGKOR VATICAN ULURU COLOSSEO"],
  ["Olympic Sports", "Going for gold", "ARCHERY ROWING FENCING JUDO BOXING DIVING CYCLING SAILING KARATE HOCKEY TENNIS SURFING DISCUS JAVELIN HURDLES"],
  ["Instruments", "Strike up the band", "PIANO GUITAR VIOLIN CELLO DRUMS FLUTE TRUMPET HARP BANJO OBOE CLARINET TUBA UKULELE SITAR ORGAN"],
  ["Colours", "Every shade", "CRIMSON SCARLET MAGENTA TEAL INDIGO VIOLET AMBER BEIGE MAROON OLIVE CORAL IVORY LILAC NAVY OCHRE"],
  ["Wild Weather", "Whatever the forecast", "STORM THUNDER TORNADO MONSOON BLIZZARD RAINBOW HAIL SLEET DRIZZLE FOG CYCLONE BREEZE SUNSHINE DROUGHT FROST"],
  ["In the Kitchen", "Cook up a storm", "SPATULA WHISK KETTLE TOASTER OVEN LADLE BLENDER SKILLET GRATER COLANDER SIEVE TONGS FORK SPOON KNIFE"],
  ["Desserts", "Something sweet", "CAKE PIE BROWNIE COOKIE TIRAMISU MOUSSE GELATO SUNDAE PUDDING DONUT CUPCAKE MACARON BAKLAVA CHURROS FLAN"],
  ["World Food", "A taste of everywhere", "SUSHI PIZZA TACO PAELLA CURRY RAMEN KEBAB BURRITO NOODLES DUMPLING FALAFEL LASAGNE HUMMUS RISOTTO GOULASH"],
  ["Birds", "Feathered friends", "EAGLE FALCON PARROT PENGUIN OWL SWAN FLAMINGO TOUCAN PELICAN HERON ROBIN SPARROW OSTRICH CONDOR CROW"],
  ["Flowers", "In full bloom", "ROSE TULIP DAISY LILY ORCHID LOTUS POPPY IRIS DAHLIA PEONY JASMINE LAVENDER MARIGOLD VIOLET BLUEBELL"],
  ["Vegetables", "Eat your greens", "CARROT POTATO ONION GARLIC PEPPER CABBAGE SPINACH LETTUCE CELERY RADISH TURNIP PEAS LEEK KALE PUMPKIN"],
  ["Jobs", "What do you do?", "DOCTOR NURSE TEACHER PILOT CHEF FARMER LAWYER DENTIST BAKER PLUMBER SOLDIER ARTIST ACTOR JUDGE SURGEON"],
  ["The Human Body", "Head to toe", "HEART LUNGS BRAIN SKULL ELBOW KNEE ANKLE SHOULDER THUMB WRIST SPINE LIVER KIDNEY TONGUE EYEBROW"],
  ["Wardrobe", "What to wear", "SHIRT JACKET SCARF GLOVES BOOTS HOODIE JEANS SKIRT DRESS SOCKS BLAZER SANDALS BEANIE PYJAMAS SWEATER"],
  ["Creepy Crawlies", "Bugs and beetles", "BEETLE ANT WASP HORNET MOTH CRICKET LOCUST TERMITE FIREFLY MANTIS LADYBIRD FLEA GNAT MOSQUITO CICADA"],
  ["Trees", "Into the woods", "OAK PINE MAPLE BIRCH WILLOW CEDAR ELM ASH SPRUCE BAOBAB PALM CYPRESS SEQUOIA REDWOOD BAMBOO"],
  ["Gemstones", "Precious and rare", "DIAMOND RUBY EMERALD SAPPHIRE PEARL OPAL TOPAZ JADE AMBER GARNET QUARTZ ONYX AMETHYST JASPER AGATE"],
  ["Greek Myths", "Gods and heroes", "ZEUS HERA APOLLO ATHENA HERMES ARES POSEIDON HADES TITAN MEDUSA HERCULES ACHILLES ODYSSEUS PEGASUS CYCLOPS"],
  ["Great Painters", "Masters of art", "MONET PICASSO VANGOGH DALI MATISSE RENOIR KAHLO WARHOL TURNER CEZANNE DEGAS MUNCH GOYA KLIMT RAPHAEL"],
  ["Games Night", "Cards, tiles and boards", "CHESS POKER BINGO DOMINOES BRIDGE RUMMY CHECKERS MAHJONG SNAP DICE CARDS LUDO CANASTA CRIBBAGE BACCARAT"],
  ["Great Rivers", "Flowing around the world", "NILE AMAZON DANUBE THAMES RHINE GANGES YANGTZE VOLGA SEINE MEKONG CONGO TIGRIS INDUS JORDAN TIBER"],
  ["Mountains", "Reach the summit", "EVEREST FUJI ALPS ANDES HIMALAYA ROCKIES ATLAS URALS ETNA VESUVIUS OLYMPUS DENALI ELBRUS ARARAT GLACIER"],
  ["Let's Dance", "On the dance floor", "SALSA TANGO WALTZ BALLET SAMBA RUMBA DISCO FOXTROT FLAMENCO HIPHOP POLKA CHACHA LIMBO JIVE BOLERO"],
  ["Halloween", "Trick or treat", "GHOST WITCH ZOMBIE VAMPIRE PUMPKIN SPIDER SKELETON BROOM CAULDRON MUMMY BAT CANDY COSTUME LANTERN GOBLIN"],
  ["The Beautiful Game", "Football the world over", "GOAL STRIKER KEEPER PENALTY OFFSIDE CORNER TACKLE REFEREE STADIUM DERBY HEADER VOLLEY DRIBBLE CAPTAIN TROPHY"],
  ["Coffee Shop", "Grab a brew", "LATTE MOCHA ESPRESSO BARISTA MUFFIN BAGEL BEANS CREMA FILTER DECAF FRAPPE CORTADO COLDBREW SYRUP GRINDER"],
  ["Say Cheese", "From the cheeseboard", "CHEDDAR BRIE FETA GOUDA STILTON EDAM PARMESAN RICOTTA HALLOUMI GRUYERE PANEER BUTTER YOGURT CREAM GHEE"],
  ["Spice Rack", "Add some flavour", "CUMIN PAPRIKA SAFFRON GINGER CINNAMON NUTMEG CLOVES TURMERIC CHILLI PEPPER VANILLA MUSTARD OREGANO FENNEL BASIL"],
  ["On the Move", "Ways to travel", "TRAIN BUS TRAM SUBWAY FERRY YACHT CANOE SCOOTER BICYCLE TAXI AIRSHIP JET ROCKET MONORAIL GONDOLA"],
  ["Camping", "Into the great outdoors", "TENT CAMPFIRE LANTERN COMPASS BACKPACK KAYAK HIKING MAP TORCH STOVE HAMMOCK CABIN TRAIL CANOE FIREWOOD"],
  ["Feelings", "How are you today?", "HAPPY ANGRY JOYFUL BORED PROUD NERVOUS CALM JEALOUS EXCITED GRATEFUL LONELY SCARED HOPEFUL GRUMPY CHEERFUL"],
  ["Tech Talk", "Plugged in", "LAPTOP MOUSE KEYBOARD SCREEN ROUTER PRINTER WEBCAM TABLET MODEM SERVER CURSOR BROWSER EMAIL PIXEL CODE"],
  ["On the Farm", "Down on the farm", "TRACTOR BARN COW PIG SHEEP GOAT HORSE CHICKEN DUCK HAY SILO FARMER ORCHARD PLOUGH DONKEY"],
  ["Fairy Tales", "Once upon a time", "DRAGON CASTLE PRINCESS WIZARD GIANT TROLL FAIRY KNIGHT UNICORN GOBLIN WITCH SPELL TOWER QUEEN DWARF"],
  ["Shapes", "Get in shape", "CIRCLE SQUARE TRIANGLE OVAL CUBE SPHERE PYRAMID CONE HEXAGON PENTAGON OCTAGON DIAMOND STAR ARROW CRESCENT"],
  ["Beach Holiday", "Sun, sea and sand", "SAND WAVES TOWEL BIKINI SURF SHELLS PALM CORAL LAGOON SNORKEL CRUISE RESORT SUNSET HAMMOCK ISLAND"],
  ["Science Lab", "Lab coats on", "ATOM BEAKER FLASK LASER MAGNET OXYGEN CARBON PROTON NEUTRON ENZYME CELL GENE PRISM ACID MOLECULE"],
  ["Pets", "Paws and claws", "PUPPY KITTEN HAMSTER RABBIT GOLDFISH PARROT TORTOISE PONY GERBIL FERRET LIZARD CANARY POODLE TABBY BEAGLE"],
  ["At the Movies", "Lights, camera, action", "CINEMA POPCORN TRAILER SEQUEL ACTOR DIRECTOR SCRIPT CAMERA ACTION COMEDY HORROR SCREEN TICKET OSCAR PREMIERE"],
  ["Music Genres", "Turn it up", "ROCK POP JAZZ BLUES REGGAE SOUL FUNK DISCO OPERA TECHNO PUNK METAL GOSPEL COUNTRY HIPHOP"],
].map(([name, blurb, words]) => ({ name, blurb, words: words.split(" ").filter(w => w.length >= 3 && w.length <= SIZE) }));

// Difficulty is drawn at random each day (the same for everyone). Every level mixes directions;
// "mix" sets the minimum number of diagonal and backwards words and the most words allowed in one direction.
const LEVELS = {
  easy:   { label: "Easy",   count: WORDS, dirs: ["E", "S", "SE"], note: "Across, down and diagonal",
            mix: { diag: 2, back: 0, maxSame: 4 }, decoys: 0, tiers: [30, 40, 50, 60, 80, 100, 120, 160, 200, 240] },
  medium: { label: "Medium", count: WORDS, dirs: ["E", "W", "S", "N", "SE", "NE"], note: "Left, right, up, down and diagonal",
            mix: { diag: 2, back: 2, maxSame: 3 }, decoys: 2, tiers: [40, 50, 60, 75, 100, 125, 150, 200, 250, 300] },
  hard:   { label: "Hard",   count: WORDS, dirs: ["E", "W", "S", "N", "SE", "NE", "NW", "SW"], note: "Any direction, mostly diagonal and backwards",
            mix: { diag: 4, back: 4, maxSame: 2 }, decoys: 4, tiers: [45, 60, 75, 90, 120, 150, 180, 240, 300, 360] },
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
const NO_REPEAT = 30, THEME_SEQ = [THEMES.findIndex(t => t.name === "British Christmas")];
function themeFor(day) {
  const i = day - LAUNCH;
  if (i < 0) return THEMES[Math.floor(rng(day * 6151 + 11)() * THEMES.length)];
  while (THEME_SEQ.length <= i) {
    const d = LAUNCH + THEME_SEQ.length, recent = new Set(THEME_SEQ.slice(-NO_REPEAT));
    const open = THEMES.map((_, k) => k).filter(k => !recent.has(k));
    THEME_SEQ.push(open[Math.floor(rng(d * 6151 + 11)() * open.length)]);
  }
  return THEMES[THEME_SEQ[i]];
}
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
// Hard: under 0:45 = 600, then 50 fewer per band (1:00, 1:15, 1:30, 2:00, 2:30, 3:00, 4:00, 5:00, 6:00); 6:00+ = 100.
const BASE_POINTS = [600, 550, 500, 450, 400, 350, 300, 250, 200, 150, 100];
function pointsFor(won, s, lv) {
  if (!won) return 0;
  const t = LEVELS[lv].tiers;
  for (let i = 0; i < t.length; i++) if (s < t[i]) return BASE_POINTS[i];
  return BASE_POINTS[BASE_POINTS.length - 1];
}
// Stored results are always re-scored from their time, so a change to the bands applies to old scores too.
const rescore = e => ({ ...e, pts: pointsFor(e.won, e.s, e.lv || "hard") });
// A day ranks by most words found (a full board first), then fastest time. Identical results share a place.
function gameCmp(a, b) { return (b.f - a.f) || (a.s - b.s); }
// Weeks and months rank by total points, then least total time.
function periodCmp(a, b) { return (b.pts - a.pts) || (a.s - b.s); }
// All-time: the best single games, by points then fastest time.
function bestCmp(a, b) { return (b.pts - a.pts) || (a.s - b.s); }
function ranks(list, cmp) { const r = []; list.forEach((e, i) => r.push(i && cmp(list[i - 1], e) === 0 ? r[i - 1] : i + 1)); return r; }
function weekStart(day) { const dow = new Date(day * 864e5).getUTCDay(); return day - ((dow + 6) % 7); }

// ---- Play streaks and badges (the same as BG27 WordRush) ----
// A streak is days in a row with a posted Daily result, win or miss. Badges go by the best streak reached.
const BADGES = [
  { n: 3, name: "Getting Started", icon: "🔥" },
  { n: 7, name: "Bronze", icon: "🥉" },
  { n: 14, name: "Silver", icon: "🥈" },
  { n: 30, name: "Gold", icon: "🥇" },
  { n: 60, name: "Diamond", icon: "💎" },
  { n: 100, name: "Elite", icon: "🏆" },
  { n: 365, name: "Legend", icon: "👑" },
];
function badgeFor(days) { let b = null; for (const x of BADGES) if (days >= x.n) b = x; return b; }
// From a player's played days: the run ending on their last day (sc), their best run (sb) and that last day (sl).
function streakOf(days) {
  const ds = [...new Set(days)].sort((a, b) => a - b);
  let run = 0, best = 0, prev = null;
  for (const d of ds) { run = prev !== null && d === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return { sc: run, sb: best, sl: prev };
}
// The streak still counts if they played today or yesterday.
function liveStreak(p, today) { return p && p.sl != null && p.sl >= today - 1 ? p.sc : 0; }

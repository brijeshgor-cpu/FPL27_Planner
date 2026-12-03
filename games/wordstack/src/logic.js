// BG27 Wordstack: shared puzzle logic. The page and the Worker both include this file, so everyone (and the
// server's score check) gets the same 16 words for the same day.
const LAUNCH = Date.UTC(2026, 10, 28) / 864e5; // Daily Stack #1 = Sat 28 Nov 2026
const GROUPS = 4, PER = 4;

// The category bank, by tier: 1 (gold) is the most direct, 4 (purple) is wordplay. Each day takes one category
// from each tier and four of its words. A word can sit in several lists; those are the red herrings, and the
// generator only keeps a day whose 16 words split into the four groups in exactly one way.
const BANK = {
  1: [
    ["Fruit", "APPLE BANANA ORANGE MANGO CHERRY LEMON PEACH PLUM GRAPE LIME KIWI DATE"],
    ["Colours", "RED BLUE GREEN PINK BROWN BLACK WHITE NAVY AZURE COBALT CYAN RUST ORANGE PURPLE YELLOW SCARLET INDIGO VIOLET TEAL MAROON AMBER CORAL LILAC MUSTARD"],
    ["Planets", "MERCURY VENUS EARTH MARS JUPITER SATURN URANUS NEPTUNE"],
    ["Pizza toppings", "OLIVE PEPPER ONION MUSHROOM HAM PINEAPPLE ANCHOVY SWEETCORN PEPPERONI CHICKEN"],
    ["Big cats", "LION TIGER JAGUAR LEOPARD CHEETAH PUMA PANTHER LYNX OCELOT COUGAR"],
    ["Dog breeds", "BOXER POODLE BEAGLE PUG CORGI DALMATIAN TERRIER LABRADOR HUSKY COLLIE SETTER POINTER"],
    ["Birds", "ALBATROSS ROBIN SWALLOW SWIFT EAGLE CRANE FALCON WREN MAGPIE PARROT OWL HERON KITE PENGUIN JAY"],
    ["Body parts", "HEART EYE HIP LIP FOOT HAND ARM LEG HEAD KNEE ELBOW ANKLE WRIST SHIN PALM CHEST THUMB HEEL"],
    ["Instruments", "PIANO GUITAR DRUM VIOLIN HARP FLUTE TRUMPET ORGAN CELLO TUBA BANJO OBOE"],
    ["Weather", "RAIN SNOW HAIL SLEET FOG STORM THUNDER DRIZZLE MIST FROST"],
    ["Vegetables", "CARROT PEA LEEK ONION CABBAGE POTATO TURNIP SPROUT PARSNIP CELERY PEPPER"],
    ["Kitchen kit", "KETTLE TOASTER OVEN FRIDGE WHISK LADLE SPATULA SIEVE GRATER"],
    ["Clothes", "SHIRT JUMPER SCARF COAT SOCK GLOVE JACKET DRESS SKIRT TIE BLAZER"],
    ["Sports", "TENNIS GOLF CRICKET RUGBY HOCKEY BOXING ROWING SQUASH DARTS SNOOKER POLO"],
    ["Furniture", "CHAIR TABLE SOFA BED DESK STOOL WARDROBE BENCH DRESSER CABINET"],
    ["Shapes", "CIRCLE SQUARE TRIANGLE OVAL DIAMOND HEART STAR CUBE CONE HEXAGON"],
    ["Trees", "OAK ASH ELM BIRCH PINE WILLOW MAPLE CEDAR YEW PALM HOLLY"],
    ["Farm animals", "COW PIG SHEEP GOAT HORSE HEN DUCK DONKEY TURKEY GOOSE"],
    ["Gemstones", "RUBY EMERALD DIAMOND SAPPHIRE PEARL OPAL JADE TOPAZ AMBER GARNET"],
    ["Flowers", "LOTUS ROSE TULIP DAISY LILY POPPY IRIS ORCHID VIOLET DAHLIA PEONY"],
    ["Vehicles", "CAR BUS TRAIN TRAM LORRY VAN TAXI BIKE COACH SCOOTER"],
    ["Drinks", "TEA COFFEE COCOA JUICE MILK LEMONADE COLA WATER SMOOTHIE"],
    ["Sea creatures", "SHARK WHALE DOLPHIN CRAB OCTOPUS SQUID SEAL LOBSTER EEL STINGRAY"],
    ["Jobs", "DOCTOR NURSE TEACHER PILOT CHEF BAKER BUTCHER PLUMBER FARMER JUDGE"],
    ["Herbs", "BASIL MINT SAGE THYME ROSEMARY PARSLEY DILL OREGANO CHIVES"],
    ["Insects", "ANT BEE WASP BEETLE MOTH FLY GNAT CRICKET LADYBIRD"],
    ["Metals", "MERCURY PLATINUM GOLD SILVER COPPER IRON TIN LEAD ZINC NICKEL STEEL BRONZE"],
    ["Cheeses", "CHEDDAR BRIE STILTON FETA EDAM GOUDA CAMEMBERT PARMESAN HALLOUMI"],
    ["Countries", "FRANCE SPAIN ITALY CHINA JAPAN INDIA PERU CHILE CHAD MALI CUBA TURKEY"],
  ],
  2: [
    ["Programming languages", "PYTHON JAVA RUBY SWIFT RUST PERL KOTLIN SCALA DART"],
    ["Premier League clubs", "ARSENAL CHELSEA FULHAM EVERTON BRENTFORD BURNLEY WOLVES SPURS LEEDS VILLA"],
    ["Car makers", "MCLAREN MERCEDES JAGUAR FORD MINI BENTLEY FERRARI PORSCHE TOYOTA HONDA LOTUS SKODA FIAT AUDI"],
    ["Chess pieces", "KING QUEEN ROOK BISHOP KNIGHT PAWN"],
    ["Snooker balls", "RED YELLOW GREEN BROWN BLUE PINK BLACK"],
    ["Cocktails", "MOJITO MARTINI MARGARITA DAIQUIRI NEGRONI BELLINI SPRITZ"],
    ["Pasta", "PENNE FUSILLI RIGATONI LINGUINE FARFALLE ORZO RAVIOLI LASAGNE GNOCCHI"],
    ["Dances", "TANGO WALTZ SALSA SAMBA RUMBA FOXTROT JIVE POLKA"],
    ["Greek letters", "ALPHA BETA GAMMA DELTA SIGMA OMEGA THETA KAPPA LAMBDA"],
    ["Currencies", "POUND EURO DOLLAR YEN RUPEE FRANC PESO RAND KRONA DINAR"],
    ["Units of measure", "METRE INCH FOOT YARD MILE GRAM POUND OUNCE STONE LITRE PINT"],
    ["NATO alphabet", "ROMEO JULIET SIERRA PAPA MIKE ALPHA BRAVO CHARLIE DELTA ECHO FOXTROT GOLF HOTEL INDIA KILO LIMA OSCAR TANGO VICTOR ZULU"],
    ["Capital cities", "LONDON BEIJING SEOUL PARIS ROME LIMA OSLO CAIRO MADRID BERLIN DUBLIN ATHENS VIENNA DELHI TOKYO"],
    ["Shades of blue", "NAVY AZURE COBALT TEAL CYAN ROYAL CERULEAN SAPPHIRE INDIGO"],
    ["British rivers", "THAMES SEVERN TRENT TYNE MERSEY AVON CLYDE TEES WEAR"],
    ["Full English", "BACON EGG TOAST SAUSAGE BEANS MUSHROOM TOMATO PUDDING HASHBROWN"],
    ["Golf terms", "BIRDIE EAGLE ALBATROSS BOGEY PAR TEE IRON WEDGE PUTTER CADDIE"],
    ["Cricket terms", "BOWLER WICKET BAIL STUMP OVER DUCK YORKER GULLY BOUNDARY CENTURY MAIDEN"],
    ["Shakespeare plays", "HAMLET MACBETH OTHELLO TEMPEST LEAR CYMBELINE"],
    ["Star signs", "ARIES TAURUS GEMINI CANCER LEO VIRGO LIBRA SCORPIO CAPRICORN PISCES"],
    ["Breads", "BAGEL BAGUETTE PITTA NAAN CIABATTA BRIOCHE FOCACCIA ROLL BAP CRUMPET"],
    ["Board games", "CHESS DRAUGHTS LUDO MONOPOLY CLUEDO SCRABBLE RISK BACKGAMMON"],
    ["Martial arts", "KARATE JUDO AIKIDO TAEKWONDO JUJITSU SUMO KENDO"],
    ["Fabrics", "COTTON SILK WOOL LINEN DENIM VELVET SATIN TWEED LACE NYLON"],
    ["Nuts", "ALMOND CASHEW PECAN WALNUT HAZEL PEANUT PISTACHIO CHESTNUT"],
    ["Spices", "CUMIN NUTMEG CLOVE PAPRIKA SAFFRON GINGER CINNAMON TURMERIC"],
    ["Boats", "YACHT CANOE KAYAK FERRY BARGE DINGHY PUNT GONDOLA LINER TUG"],
    ["Tech companies", "APPLE AMAZON GOOGLE META NETFLIX ORACLE INTEL TESLA"],
    ["World rivers", "NILE AMAZON DANUBE RHINE GANGES VOLGA SEINE TIBER CONGO MEKONG"],
    ["Tennis terms", "ACE DEUCE LOVE LET VOLLEY SERVE SMASH LOB RALLY"],
    ["Poker terms", "FLUSH STRAIGHT BLUFF RIVER FLOP TURN ANTE FOLD CHECK RAISE"],
  ],
  3: [
    ["Greek gods", "ZEUS HERA APOLLO ATHENA HERMES ARES POSEIDON HADES ARTEMIS"],
    ["Roman gods", "JUPITER MARS VENUS MERCURY NEPTUNE MINERVA DIANA VULCAN JUNO"],
    ["Chemical elements", "ZINC NICKEL ARGON KRYPTON XENON RADON PLATINUM HYDROGEN OXYGEN CARBON NEON HELIUM MERCURY IRON GOLD SILVER COPPER TIN LEAD"],
    ["Noble gases", "HELIUM NEON ARGON KRYPTON XENON RADON"],
    ["Spice Girls", "SCARY SPORTY BABY GINGER POSH"],
    ["Seven dwarfs", "DOC GRUMPY HAPPY SLEEPY BASHFUL SNEEZY DOPEY"],
    ["Santa's reindeer", "DASHER DANCER PRANCER VIXEN COMET CUPID DONNER BLITZEN RUDOLPH"],
    ["Monopoly streets (UK)", "MAYFAIR STRAND WHITEHALL PICCADILLY EUSTON FLEET OXFORD REGENT BOND LEICESTER TRAFALGAR"],
    ["Shakespeare characters", "ROMEO JULIET HAMLET OTHELLO PUCK PROSPERO PORTIA YORICK"],
    ["Famous ships", "TITANIC VICTORY BOUNTY MAYFLOWER ENDEAVOUR BEAGLE CUTTYSARK"],
    ["Batman villains", "JOKER PENGUIN RIDDLER BANE SCARECROW CATWOMAN"],
    ["Mr Men", "GRUMPY TICKLE HAPPY GREEDY BUMP SNEEZE STRONG SILLY NOSEY"],
    ["The Simpsons", "HOMER MARGE BART LISA MAGGIE"],
    ["Friends characters", "ROSS RACHEL MONICA CHANDLER JOEY PHOEBE"],
    ["Cluedo suspects", "SCARLET MUSTARD PLUM PEACOCK GREEN WHITE ORCHID"],
    ["Cluedo rooms", "KITCHEN BALLROOM LIBRARY STUDY LOUNGE HALL"],
    ["Muppets", "KERMIT GONZO ANIMAL FOZZIE BEAKER SCOOTER"],
    ["Winnie-the-Pooh", "POOH PIGLET TIGGER EEYORE OWL RABBIT KANGA ROO"],
    ["Composers", "BACH MOZART HANDEL CHOPIN ELGAR HOLST VERDI WAGNER LISZT"],
    ["Painters", "MONET MANET DEGAS TURNER CONSTABLE PICASSO DALI GOYA KLIMT"],
    ["Football nicknames", "GUNNERS TOFFEES MAGPIES SAINTS HORNETS CANARIES BLADES OWLS FOXES"],
    ["Olympic hosts", "ROME BERLIN SEOUL ATLANTA ATHENS SYDNEY BEIJING LONDON TOKYO PARIS RIO BARCELONA"],
    ["Formula 1 teams", "FERRARI MCLAREN WILLIAMS MERCEDES ALPINE HAAS SAUBER"],
    ["The Beckhams", "DAVID VICTORIA BROOKLYN ROMEO CRUZ HARPER"],
    ["Tube lines", "CENTRAL CIRCLE VICTORIA JUBILEE PICCADILLY DISTRICT NORTHERN BAKERLOO"],
    ["Disney films", "FROZEN TANGLED MOANA ALADDIN BAMBI DUMBO ENCANTO MULAN COCO HERCULES"],
    ["Hitchcock films", "PSYCHO VERTIGO REBECCA ROPE BIRDS NOTORIOUS MARNIE"],
    ["Famous bears", "PADDINGTON BALOO YOGI RUPERT POOH FOZZIE"],
    ["Bond films", "SKYFALL SPECTRE MOONRAKER OCTOPUSSY GOLDENEYE GOLDFINGER"],
    ["Taylor Swift albums", "RED LOVER FOLKLORE EVERMORE MIDNIGHTS FEARLESS REPUTATION"],
  ],
  4: [
    ["___ball", "BASE BASKET FOOT VOLLEY HAND NET SNOW EYE MEAT FIRE PIN"],
    ["___fish", "STAR SWORD GOLD CAT JELLY MONK SHELL CRAY LION ANGEL"],
    ["___fly", "BUTTER DRAGON FIRE HORSE HOUSE GREEN MAY CRANE"],
    ["___cake", "CUP PAN FISH CHEESE SPONGE CARROT FRUIT JAFFA"],
    ["___board", "KEY SKATE SURF CARD CUP DART CHESS CLIP SNOW DASH"],
    ["___berry", "STRAW BLUE RASP GOOSE BLACK CRAN ELDER MUL"],
    ["___stone", "KEY LIME SAND MILE HAIL BRIM COBBLE TOMB"],
    ["___wood", "HOLLY DRIFT FIRE BOX SANDAL RED HARD SOFT"],
    ["___house", "GREEN LIGHT FARM BIRD DOG TREE WARE OPERA"],
    ["Fire___", "WORK PLACE MAN FLY ARM WOOD ALARM"],
    ["Sun___", "FLOWER SHINE SET RISE BURN DIAL"],
    ["___pot", "TEA JACK HOT CROCK FLOWER CHIMNEY LOBSTER HONEY"],
    ["Black___", "BIRD JACK SMITH MAIL POOL BERRY BURN SHEEP"],
    ["___man", "SNOW POST FIRE SPIDER BAT SUPER CHAIR FISHER"],
    ["___corn", "POP PEPPER SWEET UNI"],
    ["___ship", "FRIEND WAR SPACE LEADER HARD WORK MEMBER"],
    ["Hidden animal", "SCATTER CHAPEL BEARD WRATH CANTEEN GOATEE DOGMA BOWLER"],
    ["Sound like a letter", "BEE SEA PEA TEA JAY QUEUE WHY EYE YOU"],
    ["Palindromes", "LEVEL RADAR KAYAK CIVIC ROTOR REFER MADAM NOON"],
    ["Hidden number", "OFTEN WEIGHT STONE CANINE FREIGHT ATONE PHONE"],
    ["Silent K", "KNIFE KNEE KNOT KNIGHT KNOCK KNIT KNOB"],
    ["Add S to the front", "NOW HOP PIN TAR WORD MILE TOP LICE"],
  ],
};
const CATS = [];
for (const t of [1, 2, 3, 4]) for (const [name, words] of BANK[t]) CATS.push({ id: CATS.length, tier: t, name, words: words.split(" ") });
const TIER_LABEL = { 1: "Straightforward", 2: "Tricky", 3: "Tough", 4: "Devious" };

function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 1831565813 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(list, r) {
  const o = list.slice();
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}

// Every way the 16 words split into four groups of four, each group inside one of the day's categories.
function partitions(words, cats) {
  let n = 0;
  const left = new Set(words), used = new Set();
  (function go() {
    if (n > 1) return;
    if (!left.size) { n++; return; }
    const w = left.values().next().value;
    for (const c of cats) {
      if (used.has(c.id) || !c.words.includes(w)) continue;
      const cand = [...left].filter(x => x !== w && c.words.includes(x));
      for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++) for (let d = b + 1; d < cand.length; d++) {
        const g = [w, cand[a], cand[b], cand[d]];
        g.forEach(x => left.delete(x)); used.add(c.id);
        go();
        g.forEach(x => left.add(x)); used.delete(c.id);
      }
    }
  })();
  return n;
}

// Build one day's puzzle: one category per tier (none used in the previous NO_REPEAT days), four words each,
// leaning towards words that also fit another of the day's categories. Of 80 tries, keep the valid one with the
// most red herrings. Change SALT to issue a fresh set of puzzles.
const NO_REPEAT = 14, SALT = 2711;
function build(day, recent) {
  const r = rng(day * 104729 + SALT);
  let best = null;
  for (let attempt = 0; attempt < 80; attempt++) {
    const cats = [1, 2, 3, 4].map(t => {
      const open = CATS.filter(c => c.tier === t && !recent.has(c.id));
      return open[Math.floor(r() * open.length)];
    });
    const chosen = new Set(), groups = [];
    for (const c of shuffle(cats, r)) {
      const others = cats.filter(o => o !== c);
      const pool = c.words.filter(w => !chosen.has(w));
      if (pool.length < PER) break;
      // Words that also belong to another of today's lists get picked more often: they make the red herrings.
      const weighted = pool.flatMap(w => others.some(o => o.words.includes(w)) ? [w, w, w] : [w]);
      const pick = [];
      for (const w of shuffle(weighted, r)) { if (!pick.includes(w)) pick.push(w); if (pick.length === PER) break; }
      pick.forEach(w => chosen.add(w));
      groups.push({ cat: c, words: pick });
    }
    if (groups.length < GROUPS) continue;
    const words = groups.flatMap(g => g.words);
    if (partitions(words, cats) !== 1) continue;
    const herrings = words.filter(w => cats.filter(c => c.words.includes(w)).length > 1).length
      + cats.filter(c => words.filter(w => c.words.includes(w)).length > PER).length;
    if (!best || herrings > best.herrings) best = { groups, herrings };
    if (herrings >= 4) break;
  }
  const groups = best.groups.sort((a, b) => a.cat.tier - b.cat.tier)
    .map((g, i) => ({ i, tier: g.cat.tier, name: g.cat.name, cat: g.cat.id, words: g.words.slice().sort() }));
  const tiles = shuffle(groups.flatMap(g => g.words), rng(day * 7919 + SALT));
  return { day, groups, tiles, herrings: best.herrings };
}
const PUZ = {}, SEQ = [];
function puzzleFor(day) {
  if (PUZ[day]) return PUZ[day];
  if (day < LAUNCH) return PUZ[day] = build(day, new Set());
  for (let d = LAUNCH + SEQ.length; d <= day; d++) {
    const recent = new Set(SEQ.slice(-NO_REPEAT).flat());
    const p = build(d, recent);
    SEQ.push(p.groups.map(g => g.cat));
    PUZ[d] = p;
  }
  return PUZ[day];
}
// Which group a word belongs to on a given puzzle.
function groupOf(P, w) { return P.groups.findIndex(g => g.words.includes(w)); }

// Points: 10 for each group of four solved, plus a 10 bonus for solving all four (so 10, 20, 30, then 50).
// Time doesn't change the points; it breaks ties. TIERS only bands solve times for the stats chart.
const GROUP_PTS = 10, ALL_BONUS = 10, TIERS = [30, 60, 90, 120, 180], MAX_MISS = 4;
function tierFor(s) { for (let i = 0; i < TIERS.length; i++) if (s <= TIERS[i]) return i; return TIERS.length; }
function pointsFor(f) { return f * GROUP_PTS + (f === GROUPS ? ALL_BONUS : 0); }
// A day ranks by points, then quickest time. Identical results share a place.
function gameCmp(a, b) { return (b.pts - a.pts) || (a.s - b.s); }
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

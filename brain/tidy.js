// Puts right what the AI wrote a little differently: "evening" for sunset, "dark
// blue" for a colour, "cube" for a box. Small slips like these have one obvious
// meaning, so they never cost another request.
import * as THREE from 'three';
import { KINDS } from '../src/kinds.js';
import { POSES } from '../src/person.js';
import { isThing, known, extras } from '../src/things.js';
import { GEO } from '../src/shapes.js';
import { TIMES, WEATHER } from '../src/sky.js';
import { MOODS, NATURE } from '../src/sound.js';
import { clamp, num, point, isPet } from './measure.js';

const two = (v) => Array.isArray(v) && v.length === 2 && v.every(num);
const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]), object = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const first = (table, said) => table.find(([re]) => re.test(String(said ?? '').toLowerCase()))?.[1];

// ---------- colours ----------
export const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i;
// Plain colour words get a rich, slightly soft tone, like everything else here.
const MORE = { red: '#c23b35', blue: '#3b6fb5', green: '#4b8b57', yellow: '#e8c34a', orange: '#e08a3c', purple: '#7b5aa6', violet: '#7b5aa6', pink: '#e79ab4', brown: '#7a5236', black: '#232326', white: '#f5f2ea', gray: '#8e8e92', grey: '#8e8e92', navy: '#26365c', teal: '#2f7f80', maroon: '#6e2530', beige: '#dcc9a6', tan: '#c9a679', gold: '#d7a93c', silver: '#b9bcc2', cyan: '#58b7c9', magenta: '#b9488f', lime: '#9cc44a', turquoise: '#49b3ab', lavender: '#b7a6d9', crimson: '#a8283a', cream: '#f3ead2', mustard: '#d29a2c', charcoal: '#36383d', wood: '#9a6f4a', wooden: '#9a6f4a', oak: '#b58a5c', walnut: '#5f4330', rust: '#a8532c', terracotta: '#c5694a', sand: '#d9c08f', mint: '#a9dcc0', peach: '#f6c3a0', burgundy: '#6f1f33', blond: '#d3a860', blonde: '#d3a860', auburn: '#7d3b22', copper: '#a4532a', amber: '#e6a13a', denim: '#4a6a94', brick: '#a24a3a', emerald: '#2f8f63', rose: '#d9809a', lilac: '#c3a4d8', grass: '#6f9a50', stone: '#9a958c', concrete: '#9b9a97' };
export function hex(v) {
  const s = String(v).trim().toLowerCase(), code = (c) => `#${c.getHexString()}`;
  if (HEX.test(s)) return s;
  if (/^#?[0-9a-f]{6}([0-9a-f]{2})?$/.test(s)) return `#${s.replace('#', '').slice(0, 6)}`;
  const n = s.match(/[\d.]+/g)?.map(Number);
  if (/^rgb/.test(s) && n?.length >= 3) return `#${n.slice(0, 3).map((x) => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
  const name = (w) => MORE[w] ?? (THREE.Color.NAMES[w] !== undefined ? `#${THREE.Color.NAMES[w].toString(16).padStart(6, '0')}` : null), words = s.split(/[^a-z]+/).filter(Boolean), own = name(words.join('')) ?? words.map(name).reverse().find(Boolean);
  if (!own || name(words.join(''))) return own ?? null;
  return /light|pale|soft|bright/.test(s) ? code(new THREE.Color(own).lerp(new THREE.Color('#ffffff'), 0.35)) : /dark|deep/.test(s) ? code(new THREE.Color(own).lerp(new THREE.Color('#000000'), 0.4)) : own;
}
const SKIN = [[/deep|ebony|very dark|black/, '#4a2e1f'], [/dark/, '#5f3b26'], [/light brown|caramel|honey/, '#c08c61'], [/brown/, '#8f5d3c'], [/tan|bronze|medium|olive|warm/, '#bd8a60'], [/fair|pale|light|white|porcelain|rosy|peach|beige/, '#efcdb2'], [/^/, null]];
const HAIR = [[/silver|gr[ae]y/, '#a9a6a2'], [/white/, '#e8e4dc'], [/red|ginger|copper|auburn/, '#a4532a'], [/light brown/, '#7a5236'], [/brown|brunette|chestnut/, '#4a3020'], [/blond/, '#d3a860'], [/black/, '#17110f'], [/^/, null]];
const COLOUR = /colou?r|belly|wall|floor|trim|skin|main|dark|white|eyes|curtains|cloth/i, SIDE = /^(left|right|back|front|any)\b/i;
function paint(o) {
  if (o.colour !== undefined) { o.color ??= o.colour; delete o.colour; }
  for (const [k, table] of [['skin', SKIN], ['hairColor', HAIR]]) if (typeof o[k] === 'string' && !HEX.test(o[k])) { const c = first(table, o[k]); if (c) o[k] = c; }
  for (const [k, v] of Object.entries(o)) {
    if (k === 'colors' && Array.isArray(v)) { o.colors = v.map(hex).filter(Boolean); if (!o.colors.length) delete o.colors; } else if (v && typeof v === 'object') { if (k !== 'windows') paint(v); } else if (typeof v === 'string' && COLOUR.test(k) && !HEX.test(v) && !SIDE.test(v)) { const c = hex(v); if (c) o[k] = c; else delete o[k]; }
  }
  for (const w of list(o.windows)) if (object(w) && typeof w.curtains === 'string' && !HEX.test(w.curtains)) { const c = hex(w.curtains); if (c) w.curtains = c; else delete w.curtains; }
}

// ---------- the light, the weather and the music ----------
const TIME = [[/sunrise|dawn|daybreak|early morning/, 'sunrise'], [/sunset|dusk|golden|evening|twilight|late afternoon/, 'sunset'], [/night|late|dark/, 'night'], [/^/, 'day']];
const SKY = [[/snow|blizzard/, 'snow'], [/rain|storm|drizzl|shower/, 'rain'], [/mist|fog|haz/, 'mist'], [/petal|blossom/, 'petals'], [/leaf|leaves|autumn/, 'leaves'], [/firefl/, 'fireflies'], [/ember|spark/, 'embers'], [/^/, 'clear']];
const MOOD = [[/joy|happ|play|fun|upbeat|energ|excit|cheer|party/, 'joyful'], [/wist|nostalg|bitter|longing/, 'wistful'], [/lone|sad|melanch|grief|empty/, 'lonely'], [/tender|warm|love|romant|gentle|co[sz]y/, 'tender'], [/awe|wonder|magic|epic|grand/, 'awe'], [/tens|nerv|suspens|fear|scar|anx/, 'tense'], [/triumph|proud|victor|hero/, 'triumphant'], [/none|silen/, 'none'], [/^/, 'calm']];
function head(m) {
  for (const [k, inside] of [['light', 'time'], ['weather', 'kind'], ['music', 'mood']]) if (!object(m[k])) m[k] = typeof m[k] === 'string' ? { [inside]: m[k] } : {};
  if (!TIMES[m.light.time]) m.light.time = first(TIME, m.light.time);
  if (!WEATHER.includes(m.weather.kind)) m.weather.kind = first(SKY, m.weather.kind);
  if (m.music.mood !== 'none' && !MOODS[m.music.mood]) m.music.mood = first(MOOD, m.music.mood);
  const { haze, focus, lamps } = m.light;
  if (haze !== undefined && !(Array.isArray(haze) && haze.length === 2 && haze.every(num) && haze[0] < haze[1])) delete m.light.haze;
  if (focus !== undefined && !point(focus)) delete m.light.focus;
  if (lamps !== undefined) { m.light.lamps = list(lamps).filter((l) => object(l) && point(l.at)); if (!m.light.lamps.length) delete m.light.lamps; }
  m.sounds = list(m.sounds).map((s) => (typeof s === 'string' ? { name: s, loud: 0.4 } : s)).filter((s) => NATURE.includes(s?.name));
  for (const k of ['title', 'feeling']) if (typeof m[k] !== 'string') m[k] = k === 'title' ? 'My moment' : '';
  m.invented = list(m.invented).filter((s) => typeof s === 'string');
  m.shots = list(m.shots).filter(object); for (const s of m.shots) if (s.words !== undefined && typeof s.words !== 'string') delete s.words;
  if (typeof m.camera === 'string' || Array.isArray(m.camera)) m.camera = { shows: list(m.camera) };
}

// ---------- shapes ----------
const SHAPES = { cube: 'box', cuboid: 'box', block: 'box', rect: 'box', rectangle: 'box', plane: 'box', square: 'box', prism: 'pyramid', triangle: 'pyramid', ball: 'sphere', ellipsoid: 'sphere', oval: 'sphere', egg: 'sphere', disc: 'cylinder', disk: 'cylinder', circle: 'cylinder', tube: 'cylinder', pipe: 'cylinder', capsule: 'cylinder', torus: 'ring', donut: 'ring', hoop: 'ring', dome: 'half', hemisphere: 'half', bowl: 'half', stick: 'limb', line: 'limb', rod: 'limb', stone: 'rock' };
const three = (v) => { const a = object(v) ? [v.x, v.y, v.z] : v; return Array.isArray(a) ? a.map((n) => (typeof n === 'string' && n.trim() ? Number(n) : n)) : a; };
function build(p, top) {
  for (const [other, k] of [['position', 'at'], ['rotation', 'turn']]) if (p[other] !== undefined) { p[k] ??= p[other]; delete p[other]; }
  for (const k of ['at', 'turn', 'from', 'to', 'size']) if (p[k] !== undefined && typeof p[k] !== 'number') p[k] = three(p[k]);
  if (num(p.turn)) p.turn = [0, p.turn, 0];
  for (const k of ['at', 'turn', ...(p.shape ? ['from', 'to'] : [])]) if (p[k] !== undefined && !point(p[k]) && !(top && typeof p[k] === 'string')) delete p[k];
  if (p.scale !== undefined && !num(p.scale)) { const l = list(three(p.scale)).filter(num); if (l.length) p.scale = l.reduce((a, b) => a + b) / l.length; else delete p.scale; }
  if (typeof p.shape === 'string') {
    const s = p.shape.toLowerCase().trim(); p.shape = GEO[s] || s === 'limb' ? s : SHAPES[s] ?? s;
    if (p.shape === 'limb' && !(point(p.from) && point(p.to))) p.shape = 'cylinder';
    if (p.shape === 'limb') { if (typeof p.thick === 'string') p.thick = Number(p.thick); if (!num(p.thick) && !(Array.isArray(p.thick) && p.thick.length === 2 && p.thick.every(num))) p.thick = 0.02; } else if (GEO[p.shape]) { if (num(p.size)) p.size = [p.size, p.size, p.size]; else if (!point(p.size)) { const l = list(p.size).filter(num); p.size = l.length ? [l[0], l[1] ?? l[0], l[2] ?? l[0]] : [0.2, 0.2, 0.2]; } p.size = p.size.map((v) => Math.max(Math.abs(v), 0.002)); }
    if (!HEX.test(p.color ?? '')) p.color = '#b3a28e';
  } else if (p.shape !== undefined) delete p.shape;
  if (p.parts !== undefined) { p.parts = list(p.parts).filter(object); for (const c of p.parts) build(c); }
  if (p.move !== undefined) p.move = list(p.move).filter((v) => object(v) && typeof v.do === 'string');
}

// ---------- people and things ----------
const PERSON = /^(person|human|people|man|woman|boy|girl|kid|child|baby|toddler|teen|teenager|adult|friend|character|figure|mom|dad|mother|father|grandma|grandpa|grandmother|grandfather|user|me|self)$/i;
const MOVES = [[/lie|lying|lay|sleep|nap/, 'lie-down'], [/driv/, 'drive'], [/rid(e|ing)|cycl/, 'ride'], [/typ(e|ing)|piano|drum/, 'type'], [/cross/, 'sit-cross'], [/knees/, 'sit-hug-knees'], [/kneel|crouch|squat/, 'kneel'], [/(lean|hunch|sit|bent).*(forward|over)/, 'sit-forward'], [/(sit|lean).*back|reclin|loung/, 'sit-back'], [/sit.*(slump|sad)/, 'sit-slump'], [/slump|head down/, 'slump'], [/sit|seat/, 'sit'], [/hug|embrac|cuddl/, 'hug'], [/hold.*hand/, 'hold-hands'], [/danc/, 'dance'], [/cheer|celebrat|jump|fist/, 'cheer'], [/(arms|hands).*up|rais/, 'arms-up'], [/wav/, 'wave'], [/point/, 'point'], [/kick/, 'kick'], [/run|chas|sprint/, 'run'], [/walk|stroll/, 'walk'], [/look.*up/, 'look-up'], [/lean/, 'lean'], [/reach|cook|stir|serv|pour|chop|wash/, 'reach']];
const GROWTH = [[0, 0.36], [1, 0.44], [2, 0.5], [3, 0.55], [4, 0.6], [6, 0.68], [8, 0.75], [10, 0.81], [12, 0.88], [14, 0.95], [16, 0.99], [17, 1]];
const tall = (age) => { const i = GROWTH.findIndex(([a]) => a >= age); if (i < 0) return 1; if (!i) return GROWTH[0][1]; const [a, x] = GROWTH[i - 1], [b, y] = GROWTH[i]; return +(x + ((y - x) * (age - a)) / (b - a)).toFixed(3); };
const PLACES = [[/^(mountains?|peaks?)$/, 'peaks'], [/^(hills?|dunes?)$/, 'hills'], [/^(ocean|sea|lake|river|pond|pool|waves)$/, 'water'], [/^(tree|forest|woods|bush|bushes)$/, 'trees'], [/^(skyline|buildings?|town)$/, 'city'], [/^(sand|beach|lawn|field|floor|snow|terrain|earth)$/, 'ground'], [/^(campfire|bonfire|flames?)$/, 'fire'], [/^(string lights|fairy lights|bulbs)$/, 'lights'], [/^(bedroom|living room|kitchen|hall|office|classroom|walls?|interior|indoors)$/, 'room'], [/^(puppy|husky|labrador|golden retriever|hound)$/, 'dog'], [/^(kitten|kitty|tabby|housecat|house cat)$/, 'cat'], [/^(cloud|sky)$/, 'clouds'], [/^(bird|seagulls?)$/, 'birds'], [/^(firework|firework(s)? (show|display)|pyrotechnics)$/, 'fireworks'], [/^(steam|smoke|sparks?|dust)$/, 'specks']];

// "red hoodie", "afro", "straw hat": the nearest look there is.
const TOP = [[/hood(ie|ed)/, 'hoodie'], [/denim|leather|blazer|suit|tux|rain|lab coat/, 'shirt'], [/puff|parka|jacket|coat|anorak|ski/, 'jacket'], [/dress|gown|sar(i|ee)|skirt|robe|kimono|hanbok|lehenga/, 'dress'], [/kurta|tunic|thobe|sherwani/, 'kurta'], [/tee|t-? ?shirt|tank|jersey|vest|polo|singlet|crop|swim/, 'tee'], [/shirt|blouse|button|uniform|scrub|apron|flannel/, 'shirt'], [/^/, 'sweater']];
const LOOK = {
  hair: [[/bald|shaved|none/, 'bald'], [/buzz|crew|fade/, 'buzz'], [/afro|curl|coil|kink|dread|locs/, 'curly'], [/pony|braid|plait|pigtail/, 'ponytail'], [/bun|updo/, 'bun'], [/wav|mess|tousl|shag|bob/, 'wavy'], [/long|shoulder/, 'long'], [/^/, 'short']],
  mood: [[/laugh|joy|excit|thrill|grin/, 'laugh'], [/smil|happ|content|proud|lov|warm/, 'smile'], [/sad|cry|tear|upset|lone|grie|hurt/, 'sad'], [/asleep|sleep/, 'asleep'], [/^/, 'neutral']],
  hat: [[/beanie|wool|knit|bobble|santa/, 'beanie'], [/turban|pagri|dastar/, 'turban'], [/hijab|scarf|veil/, 'hijab'], [/cap|hat|helmet|visor/, 'cap'], [/^/, 'none']],
  beard: [[/none|no\b|clean|false/, 'none'], [/full|long|big|bushy|thick/, 'full'], [/^/, 'short']],
};
const FITS = { hair: ['bald', 'buzz', 'short', 'curly', 'wavy', 'long', 'bun', 'ponytail'], mood: ['smile', 'laugh', 'sad', 'neutral', 'asleep'], hat: ['none', 'beanie', 'cap', 'turban', 'hijab'], beard: ['none', 'short', 'full'] };
const FUR = ['orange', 'tabby', 'gray', 'black', 'white', 'tuxedo', 'calico', 'siamese'];
function wear(p, k, table) {
  if (typeof p[k] === 'string') { const color = hex(p[k]); p[k] = { style: p[k], ...(color && { color }) }; }
  if (object(p[k]) && typeof p[k].style === 'string' && !table.some(([, v]) => v === p[k].style)) p[k].style = first(table, p[k].style);
}
function dress(p) {
  for (const k of ['clothes', 'clothing', 'outfit']) if (object(p[k])) { for (const j of ['top', 'bottom', 'shoes']) if (p[k][j] !== undefined) p[j] ??= p[k][j]; delete p[k]; }
  for (const k of ['skin', 'hair', 'hairColor', 'mood', 'hat', 'hatColor', 'beard', 'glasses']) if (p[k] !== undefined) { p.looks = { ...(object(p.looks) && p.looks) }; p.looks[k] ??= p[k]; delete p[k]; }
  wear(p, 'top', TOP); wear(p, 'bottom', [[/short/, 'shorts'], [/^/, 'pants']]); wear(p, 'shoes', [[/bare|none/, 'barefoot'], [/sock/, 'socks'], [/^/, 'shoes']]);
  if (object(p.looks)) for (const [k, table] of Object.entries(LOOK)) if (p.looks[k] !== undefined && !FITS[k].includes(p.looks[k])) p.looks[k] = first(table, object(p.looks[k]) ? p.looks[k].style : p.looks[k]);
}
// Vague kinds, and what a name can tell more exactly.
const EXACT = { 'cardboard box': ['pizza', 'gift', 'lunchbox'], table: ['coffee table', 'desk', 'nightstand'], lamp: ['table lamp', 'ceiling lamp', 'street lamp'], chair: ['armchair', 'gaming chair'], car: ['pickup'] };
export const FIREWORKS = /\bfireworks?\b/i;
export function tidyPart(p) {
  if (p.kind === 'person' || PERSON.test(String(p.kind ?? ''))) dress(p);
  if (object(p.where)) p.where = Object.entries(p.where).map(([k, v]) => `${k.replaceAll('_', ' ')} ${v}`).join(', ');
  if (typeof p.at === 'string' || typeof p.on === 'string') p.where ??= p.at && typeof p.at === 'string' ? (/^(on|in|at|by|near|against|behind|under|next|to|around|above|between|beside)\b/i.test(p.at) ? p.at : `at ${p.at}`) : `on ${p.on}`;
  if (typeof p.at === 'string') delete p.at;
  if (Array.isArray(p.where)) p.where = p.where.filter((w) => typeof w === 'string').join(', ');
  if (p.where !== undefined && typeof p.where !== 'string') delete p.where;
  if (typeof p.kind === 'string' && !KINDS[p.kind]) {
    const k = p.kind.toLowerCase().trim(), place = PLACES.find(([re]) => re.test(k))?.[1], thing = known(k) ?? (p.shape || p.parts ? null : known(p.name));
    if (KINDS[k]) p.kind = k; else if (PERSON.test(k)) p.kind = 'person'; else if (place) { if (place === 'dog' && k !== 'dog') p.breed ??= k; p.kind = place; } else if (thing) { Object.assign(p, { ...extras(k), ...p, kind: thing }); } else if (p.shape || p.parts) delete p.kind;
  }
  if (!p.kind && !p.shape && !Array.isArray(p.parts)) { const k = known(p.name); if (k) p.kind = k; }
  // Fireworks written as sparks, lights or a bare name are the real ones.
  if (FIREWORKS.test(p.name) && !point(p.at) && (['specks', 'lights', 'fire'].includes(p.kind) || (!p.kind && !p.shape && !Array.isArray(p.parts)))) { p.kind = 'fireworks'; for (const k of ['size', 'area', 'count', 'from', 'to']) delete p[k]; }
  // A "table" named "coffee table" is a coffee table. Not in a finished world, where things already stand on it.
  if (EXACT[p.kind] && !point(p.at)) { const k = known(p.name); if (EXACT[p.kind].includes(k)) p.kind = k; }
  if (isThing(p)) { const more = extras(p.name); for (const k in more) p[k] ??= more[k]; }
  if (p.look !== undefined) { if (!object(p.look)) delete p.look; else for (const k of ['first', 'then', 'hold']) if (p.look[k] !== undefined && !two(p.look[k])) delete p.look[k]; }
  for (const k of ['looks', 'top', 'bottom', 'shoes', 'coat', 'adjust']) if (p[k] !== undefined && !object(p[k])) delete p[k];
  if (p.adjust) for (const [k, v] of Object.entries(p.adjust)) if (Array.isArray(POSES.stand[k]) ? !point(v) : Array.isArray(v) || object(v)) delete p.adjust[k];
  if (p.kind === 'person') {
    if (num(p.age)) p.height ??= tall(p.age);
    if (num(p.height)) { if (p.height > 100) p.height /= 172; else if (p.height > 1.25) p.height /= 1.72; p.height = clamp(+p.height.toFixed(3), 0.34, 1.18); } else delete p.height;
    const said = String(p.pose ?? '').toLowerCase().trim();
    if (!POSES[said]) p.pose = MOVES.find(([re]) => re.test(said))?.[1] ?? 'stand'; else p.pose = said;
    for (const k of ['holds', 'holding']) if (p[k] !== undefined) { p.holds = p[k]; if (k !== 'holds') delete p[k]; }
    const hand = { ...(typeof p.rightHolds === 'string' && { right: p.rightHolds }), ...(typeof p.leftHolds === 'string' && { left: p.leftHolds }) };
    if (Object.keys(hand).length) { p.holds ??= hand; for (const k of ['rightHolds', 'leftHolds']) if (typeof p[k] === 'string') delete p[k]; }
  }
  if (p.kind === 'cat') {
    const said = [p.fur, p.breed, p.color].filter((v) => typeof v === 'string').join(' ').toLowerCase(), own = hex(p.color);
    if (!FUR.includes(p.fur)) p.fur = first([[/orange|ginger|marmalade|red/, 'orange'], [/tuxedo|black.*white|white.*black/, 'tuxedo'], [/calico|tortoise|patch/, 'calico'], [/siamese|cream|point/, 'siamese'], [/gr[ae]y|blue|silver/, 'gray'], [/black/, 'black'], [/white/, 'white'], [/^/, 'tabby']], said);
    if (own && String(p.color).startsWith('#')) p.coat ??= { main: own };
    delete p.breed; delete p.color;
  }
  if (p.kind === 'dog' && typeof p.breed === 'string') p.breed = first([[/^(husky|shepherd|golden|labrador|indie|black)$/, p.breed.toLowerCase()], [/husky|malamute|samoyed/, 'husky'], [/shepherd|collie|malinois/, 'shepherd'], [/golden|spaniel|setter/, 'golden'], [/lab|pug|bulldog|mastiff/, 'labrador'], [/black|rott|dober|newf/, 'black'], [/^/, 'indie']], p.breed);
  if (isPet(p)) { const s = String(p.pose ?? '').toLowerCase(); p.pose = ['lie', 'sleep', 'sit', 'stand', 'walk'].includes(s) ? s : /sleep|asleep/.test(s) ? 'sleep' : /lie|lying|lay|curl/.test(s) ? 'lie' : /run|walk|play|chas/.test(s) ? 'walk' : /stand/.test(s) ? 'stand' : 'sit'; }
}

const tidyWindow = (w) => { if (w.at !== undefined && !(Array.isArray(w.at) && w.at.length >= 2 && w.at.every(num))) delete w.at; for (const k of ['wide', 'high']) if (w[k] !== undefined && !(num(w[k]) && w[k] > 0)) delete w[k]; };
// A room's walls and windows, in any of the ways they get written.
function tidyRoom(p) {
  if (typeof p.windows === 'string' || object(p.windows)) p.windows = [p.windows];
  if (Array.isArray(p.windows)) { p.windows = p.windows.filter((w) => typeof w === 'string' || object(w)); p.windows.filter(object).forEach(tidyWindow); } else if (p.windows !== undefined && !num(p.windows)) delete p.windows;
  for (const k of ['wide', 'deep', 'high']) if (p[k] !== undefined && !(num(p[k]) && p[k] > 0)) delete p[k];
  if (object(p.window)) tidyWindow(p.window);
  if (p.window !== undefined && !object(p.window)) { p.windows ??= typeof p.window === 'string' ? [p.window] : [{}]; delete p.window; }
}

export function tidy(m) {
  paint(m); head(m);
  m.parts = list(m.parts).filter(object);
  m.parts.forEach((p, i) => { p.name = String(p.name ?? p.kind ?? `part ${i + 1}`); build(p, true); tidyPart(p); if (p.kind === 'room') tidyRoom(p); });
  return m;
}

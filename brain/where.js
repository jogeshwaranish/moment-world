// Reads plain words about places: "on the couch next to Sam", "against the left
// wall", "in front of the TV". Finds the thing a name means, even when it's
// written a little differently in another part of the file.
import { known } from '../src/things.js';

const LITTLE = /^(?:the|a|an|my|our|his|her|their|your|some|this|that|its|one of|each of|all of|both)\s+/;
export function clean(s) {
  s = String(s ?? '').toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim();
  while (LITTLE.test(s)) s = s.replace(LITTLE, '');
  return s;
}
const single = (w) => w.replace(/(ch|sh|x|ss)es$/, '$1').replace(/ies$/, 'y').replace(/([^s])s$/, '$1');
const bits = (s) => clean(s).split(/[ -]/).filter(Boolean).map(single);
const ME = /^(?:me|i|myself|us|we|narrator|storyteller)$/;
// Different words for the same scenery.
const ALIKE = [['sea', 'ocean', 'lake', 'water', 'river', 'pond', 'waves', 'bay', 'beach', 'shore'], ['mountain', 'peak', 'summit', 'range'], ['hill', 'valley', 'field', 'meadow'], ['tree', 'forest', 'wood', 'pine', 'palm', 'oak'], ['city', 'skyline', 'building', 'town', 'street'], ['fire', 'campfire', 'bonfire', 'flame'], ['ground', 'grass', 'sand', 'floor', 'field', 'lawn', 'yard', 'snow'], ['cat', 'kitten', 'kitty'], ['dog', 'puppy', 'husky', 'pup'], ['screen', 'tv', 'television', 'game', 'movie', 'film', 'match'], ['kid', 'child', 'son', 'daughter', 'boy', 'girl', 'baby'], ['mom', 'mum', 'mother', 'mama', 'mommy'], ['dad', 'father', 'papa', 'daddy'], ['grandma', 'grandmother', 'granny', 'nana', 'nani', 'abuela', 'oma', 'halmoni'], ['grandpa', 'grandfather', 'granddad', 'abuelo', 'opa'], ['friend', 'buddy', 'boy', 'pal'], ['view', 'horizon', 'sunset', 'sunrise', 'sky', 'stars', 'moon', 'sun', 'firework']];
const alike = (a, b) => a === b || ALIKE.some((g) => g.includes(a) && g.includes(b));
const SCENE = { peaks: 'mountain', hills: 'hill', water: 'water', trees: 'tree', city: 'city', ground: 'ground', grass: 'grass', fire: 'fire', tent: 'tent', dog: 'dog', cat: 'cat', birds: 'bird', lights: 'light', room: 'room', clouds: 'cloud', flowers: 'flower', fireworks: 'firework' };
// The open back of a truck has many names. Alone, "the bed" is only that when there is no other bed.
export const isDeck = (ref, beds) => { const r = clean(ref); return /\b(?:truck|pickup|pick-up|cargo) ?(?:bed|back)\b|\bbed of\b.*\b(?:truck|pickup|pick-up)\b|\btail ?gate\b|\bflatbed\b/.test(r) || (!beds && r === 'bed'); };
// Up in the air, far above everything.
export const isAloft = (where) => /\b(?:in|across|through|up in|into|against) (?:the |a )?(?:\w+ )?sky\b|\bhigh (?:above|up|over)\b|\bup in the air\b/i.test(String(where ?? ''));

// How well a name fits a part, 0 to 100.
export function fits(ref, part) {
  const r = clean(ref), n = clean(part.name);
  if (!r) return 0;
  if (r === n) return 100;
  if (ME.test(r)) return part.isUser ? 98 : 0;
  const a = bits(r), b = bits(n), same = a.filter((w) => b.includes(w)).length;
  let score = 0;
  if (same === a.length) score = 88 - (b.length - same) * 3;
  else if (b.length && b.every((w) => a.includes(w))) score = 80 - (a.length - b.length) * 3;
  else if (same) score = 34 + (24 * same) / Math.max(a.length, b.length) + (a.at(-1) === b.at(-1) ? 14 : 0);
  const kind = known(r);
  if (kind && kind === part.kind) score = Math.max(score, r === kind ? 78 : 70);
  if (part.kind && !kind && SCENE[part.kind] && a.some((w) => alike(w, SCENE[part.kind]))) score = Math.max(score, 66);
  if (b.length && alike(a.at(-1), b.at(-1))) score = Math.max(score, 56);
  return Math.max(0, score);
}
// The part a name means, or null. "The first desk" is the first of several desks.
const ORDER = { first: 0, second: 1, third: 2, fourth: 3, fifth: 4, last: -1, '1st': 0, '2nd': 1, '3rd': 2, '4th': 3, other: 1, another: 1 };
export function find(ref, parts, self, least = 44) {
  let best = null, most = least - 1;
  const nth = /^(\w+) (.+)$/.exec(clean(ref));
  if (nth && nth[1] in ORDER) {
    const all = parts.filter((p) => p !== self && / \d+$/.test(p.name ?? '') && fits(nth[2], { ...p, name: p.name.replace(/ \d+$/, '') }) > 60);
    if (all.length) return all.at(ORDER[nth[1]]) ?? all.at(-1);
    if (!parts.some((p) => fits(ref, p) > 75)) ref = nth[2];
  }
  for (const p of parts) { if (p === self) continue; const s = fits(ref, p); if (s > most) { best = p; most = s; } }
  return best;
}

// ---------- places ----------
const WORDS = { 'in front of': 'front', 'in the front of': 'front', 'facing': 'faces', 'looking at': 'faces', 'watching': 'faces', 'across from': 'across', 'opposite to': 'across', 'opposite': 'across', 'on top of': 'on', 'to the left of': 'left', 'on the left of': 'left', 'left of': 'left', 'to the right of': 'right', 'on the right of': 'right', 'right of': 'right', 'next to': 'beside', 'beside': 'beside', 'besides': 'beside', 'alongside': 'beside', 'close to': 'beside', 'near to': 'beside', 'near': 'beside', 'with': 'beside', 'by': 'beside', 'in back of': 'behind', 'at the back of': 'behind', 'behind': 'behind', 'underneath': 'under', 'under': 'under', 'beneath': 'under', 'below': 'under', 'above': 'above', 'over': 'above', 'between': 'between', 'in between': 'between', 'around': 'around', 'surrounding': 'around', 'leaning against': 'against', 'leaning on': 'against', 'against': 'against', 'along': 'against', 'on': 'on', 'onto': 'on', 'upon': 'on', 'atop': 'on', 'inside of': 'in', 'inside': 'in', 'within': 'in', 'into': 'in', 'in': 'in', 'at': 'at', 'outside': 'outside', 'hanging from': 'hang', 'beyond': 'behind', 'past': 'behind' };
const SPLIT = new RegExp(`\\b(${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})\\b`, 'g');
const SIDE = /\b(left|right|middle|center|centre|back|front|far|near|side)\b/;
// "on the left side of the couch" becomes [{ how: 'on', to: 'couch', side: 'left' }].
const rest = (all, at, str) => str.slice(at + all.length);
export function read(where) {
  const text = String(where ?? '').toLowerCase().replace(/[,;.()]/g, ' ').replace(/\s+/g, ' ').trim(), out = [];
  if (!text) return out;
  // "in the middle of", "at the edge of" and the like say which part of a thing.
  const flat = text.replace(/\b(?:on|in|at|to|by|near)?\s*(?:the\s+)?(?:very\s+)?(far left|far right|left|right|middle|center|centre|back|front|far|near|other|edge|end|top|foot|head)(?:[- ]?(?:hand)?[- ]?(?:side|end|corner|edge|part|half|seat))?\s+of\s+/g, (all, side, at, str) => {
    const t = all.trim(), gap = /^\s/.test(all) ? ' ' : '';
    if (t === 'in the front of' && /^(?:the )?(?:\w+ )?(?:car|van|truck|pickup|bus|boat|room|class|classroom|hall|church|crowd|audience|line|queue)\b/.test(rest(all, at, str))) return `${gap}on @front `;
    if (/^in (?:the )?front of$/.test(t)) return all;
    // "Left of the couch" is next to it, "the left side of the couch" is on it.
    if (/^(?:(?:to|on|at|by|near) )?(?:the )?(?:left|right) of$/.test(t)) return `${gap}to the ${side} of `;
    return `${gap}${/^(?:on|at)\b/.exec(t)?.[0] ?? 'on'} @${side.replace('far ', '')} `;
  });
  const cut = flat.split(SPLIT);
  const add = (how, rest) => {
    let to = rest.trim(), side;
    to = to.replace(/@(\w+)\s*/, (_, s) => { side = s; return ''; });
    const it = { how, to: clean(to), ...(side && { side }) };
    if (/\bwalls?\b/.test(to)) { it.wall = SIDE.exec(to)?.[1] ?? side ?? 'any'; if (how !== 'hang') it.how = 'wall'; } else if (/\bcorner\b/.test(to) || side === 'corner') { it.how = 'corner'; it.side = SIDE.exec(to)?.[1] ?? side; } else if (/\bceiling\b/.test(to)) it.how = 'hang';
    else if (/^(?:middle|center|centre)\b/.test(it.to)) { it.how = 'middle'; it.to = ''; } else if (/^(?:background|distance|far away|horizon)\b/.test(it.to)) it.how = 'far';
    else if (/^(?:foreground)\b/.test(it.to)) it.how = 'near'; else if (/^(?:floor|ground|grass|sand|carpet|snow)$/.test(it.to) && /on|in|at/.test(how)) it.how = 'floor'; else if (/^(?:left|right|back|front)(?: side)?$/.test(it.to) && how !== 'between') { it.how = 'side'; it.side = it.to.split(' ')[0]; it.to = ''; }
    if (!side && (it.how === 'on' || it.how === 'at' || it.how === 'in')) { const m = /^(left|right|back|front|middle|center|centre) (?:side |end |seat )?(.+)$/.exec(it.to); if (m && m[2]) { it.side = m[1]; it.to = clean(m[2]); } }
    out.push(it);
  };
  if (cut[0].trim() && !/^(?:sitting|standing|lying|seated|placed|leaning|resting|kneeling|just|right|sits|stands|lies|is)$/.test(cut[0].trim())) {
    const t = cut[0].trim();
    if (/^(?:to the )?(?:far )?(?:left|right|back|front)(?: side)?$/.test(t)) out.push({ how: 'side', side: SIDE.exec(t.replace('far ', ''))[1], to: '' }); else if (/ceiling|overhead|hanging/.test(t)) out.push({ how: 'hang', to: '' }); else if (/far|distance|horizon|background/.test(t)) out.push({ how: 'far', to: '' }); else if (/middle|cent/.test(t)) out.push({ how: 'middle', to: '' }); else if (/everywhere|all around|scattered/.test(t)) out.push({ how: 'around', to: '' }); else if (cut.length === 1) out.push({ how: 'at', to: clean(t) });
  }
  for (let i = 1; i < cut.length; i += 2) {
    const how = WORDS[cut[i]], rest = cut[i + 1] ?? '';
    if (how === 'between') { const [a, b] = rest.split(/\band\b/); out.push({ how, to: clean(a), and: clean(b) }); } else if (rest.trim() || how === 'around' || how === 'outside') add(how, rest); else if (cut[i + 2] === undefined) out.push({ how, to: '' });
  }
  return out;
}

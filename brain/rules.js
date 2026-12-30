// Rules the app on your computer and the website share.
export const START = { look: { skin: '#9c6540', hair: 'curly', hairColor: '#17110f', glasses: false, beard: 'none' }, volume: { music: 0.8, nature: 0.7 }, quality: 'auto', review: true };
export const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-$/, '') || 'moment';
// Folds what was picked in Settings into the moment itself, so the AI sees the
// world as it looks now and an old setting can't override what it changes.
export function fold(m, s) {
  if (s.time) m.light.time = s.time;
  if (s.aurora !== undefined) m.light.aurora = s.aurora;
  if (s.weather) m.weather = { ...m.weather, kind: s.weather };
  if (s.mood && s.mood !== m.music?.mood) m.music = { mood: s.mood, key: m.music?.key };
  if (s.top) for (const x of m.parts) if (x.isUser) x.top = { ...x.top, color: s.top };
  return m;
}

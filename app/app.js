import './style.css';
import { World } from '../src/world.js';
import { Sound, MOODS } from '../src/sound.js';
import * as back from 'moment-backend'; // app/backend.js on your computer, web/backend.js on the website

const { api, live, web, who } = back;

const $ = (id) => document.getElementById(id), solo = window.SOLO ?? null;
const SKINS = [['Porcelain', '#f1d3bd'], ['Light', '#e0b08c'], ['Golden', '#c68e62'], ['Wheat', '#b07a4e'], ['Brown', '#9c6540'], ['Deep brown', '#84502f'], ['Dark', '#653a22'], ['Deepest', '#42261a']];
const HAIR = ['Curly', 'Wavy', 'Short', 'Buzz', 'Long', 'Bun', 'Ponytail', 'Bald'].map((h) => [h, h.toLowerCase()]);
const HAIRS = [['Black', '#17110f'], ['Dark brown', '#3a2418'], ['Brown', '#6b4326'], ['Copper', '#a4532a'], ['Blond', '#d3a860'], ['Gray', '#b9b4b2']];
const TOPS = [['Teal', '#157a80'], ['Navy', '#2b3f73'], ['Red', '#b8383a'], ['Mustard', '#d29a2c'], ['Forest', '#3e6b4a'], ['Plum', '#74406e'], ['Black', '#26262b'], ['Cream', '#e9dcc4']];

const sound = new Sound();
let world, me, now = null, busy = false;
try { world = new World($('view')); } catch (e) { console.error(e); document.body.className = 'no-3d'; throw e; }

let noteTimer;
function note(text, seconds = 6) { $('note').textContent = text; $('note').classList.add('on'); clearTimeout(noteTimer); noteTimer = setTimeout(() => $('note').classList.remove('on'), seconds * 1000); }
const oops = (e) => { console.error(e); note(e.message, 12); };
function screen(name) { document.body.className = `${name}${solo ? ' solo' : ''}`; if (name !== 'world') showPanel(false); }
const isScreen = (n) => document.body.classList.contains(n);

// ---------- showing a moment ----------
const choices = () => ({ me: { ...me.look, ...(now.settings.top && { top: now.settings.top }) }, time: now.settings.time, weather: now.settings.weather, aurora: now.settings.aurora });
function show(next) {
  now = next;
  world.load(now.moment, choices());
  if (world.problems.length) console.warn('Left out:', world.problems);
  $('title').textContent = $('cover-title').textContent = now.moment.title;
  $('view').setAttribute('aria-label', `A 3D scene: ${now.moment.title}. Use the arrow keys to look around, plus and minus to move closer or back.`);
  if (!solo) document.title = `${now.moment.title} · Moment World`;
}
const music = () => (now.settings.mood ? (now.settings.mood === now.moment.music?.mood ? now.moment.music : { mood: now.settings.mood, key: now.moment.music?.key }) : now.moment.music);
// The sounds follow the weather and time you pick, not only what was written.
function nature() {
  const list = (now.moment.sounds ?? []).filter((s) => !(s.name === 'rain' && world.weather !== 'rain') && !(s.name === 'birds' && world.day.time === 'night'));
  if (world.weather === 'rain' && !list.some((s) => s.name === 'rain')) list.push({ name: 'rain', loud: 0.6 });
  if (world.weather === 'snow' && !list.some((s) => s.name === 'wind')) list.push({ name: 'wind', loud: 0.35 });
  return list;
}
async function playStory() {
  await sound.wake();
  sound.play(music(), nature());
  screen('story');
  let seconds;
  if (now.voice) { try { seconds = await sound.speak(solo ? solo.voice : await back.voiceOf(now)); } catch (e) { console.warn(e); } }
  if (!world.playStory({ seconds })) screen('world');
}
let wordsTimer;
world.onWords = (w) => { clearTimeout(wordsTimer); const el = $('words'); el.classList.remove('on'); if (w) wordsTimer = setTimeout(() => { el.textContent = w; el.classList.add('on'); }, 500); };
world.onStoryEnd = () => { if (isScreen('story')) { screen('world'); wakeBar(); } };
world.onQuality = (q) => { if (panelOpen()) drawPanel(); console.info('Detail lowered to', q); };
$('skip').onclick = () => { sound.hush(); world.endStory(true); };
$('begin').onclick = playStory;
$('replay').onclick = playStory;
$('mute').onclick = () => { const off = sound.on; sound.setOn(!off); $('mute').setAttribute('aria-pressed', off); $('mute').textContent = off ? 'Sound on' : 'Sound off'; };

// The bar fades when nothing is happening, so only the world is left.
let idle;
function wakeBar() { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => { if (isScreen('world') && !panelOpen() && !$('bar').contains(document.activeElement) && !$('wish').value) document.body.classList.add('idle'); }, 6000); }
for (const e of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(e, wakeBar);

// ---------- home ----------
async function drawShelf() {
  const list = await api('GET', '/api/moments'), own = list.filter((m) => !m.example), examples = list.filter((m) => m.example);
  const card = (m) => {
    const src = back.pictureOf(m), pic = el(src ? 'img' : 'div', src ? { src, alt: '' } : { className: 'blank' });
    return el('li', {}, el('button', { type: 'button', onclick: async () => { try { await sound.wake(); const r = await api('GET', `/api/moments/${m.id}`); show(r); if (r.note) note(r.note, 12); await playStory(); keepPicture(); } catch (e) { oops(e); } } }, pic, el('span', { textContent: m.title })));
  };
  $('shelf-name').hidden = !own.length; $('examples-name').hidden = !examples.length;
  $('shelf').replaceChildren(...own.map(card)); $('examples').replaceChildren(...examples.map(card));
  return list;
}
async function goHome() { sound.hush(); sound.setMusic(null); sound.setNature([]); document.title = 'Moment World'; screen('home'); if (web) greet(); await drawShelf(); }
$('back').onclick = () => goHome().catch(oops);

// ---------- voice ----------
let recorder = null, voice = null, spoken = '';
$('mic').onclick = async () => {
  if (recorder) return recorder.stop();
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true }), bits = [], began = Date.now();
    recorder = new MediaRecorder(mic);
    const tick = setInterval(() => { $('voice-note').textContent = `Listening, ${Math.floor((Date.now() - began) / 1000)} s`; }, 250);
    recorder.ondataavailable = (e) => bits.push(e.data);
    recorder.onstop = async () => {
      const kind = recorder.mimeType;
      clearInterval(tick); mic.getTracks().forEach((t) => t.stop()); recorder = null;
      $('mic').classList.remove('on'); $('mic').lastElementChild.textContent = 'Say it'; $('mic').disabled = $('build').disabled = true;
      $('voice-note').textContent = 'Turning your voice into text on this device';
      try {
        const r = await api('POST', '/api/voice', new Blob(bits, { type: kind }), (t) => { $('voice-note').textContent = t; });
        const typed = $('said').value.trim();
        voice = r.voice; spoken = r.text; $('said').value = typed ? `${typed}\n${r.text}` : r.text;
        $('voice-note').textContent = 'Your voice will tell this story';
      } catch (e) { $('voice-note').textContent = ''; oops(e); }
      $('mic').disabled = $('build').disabled = false;
    };
    recorder.start();
    $('mic').classList.add('on'); $('mic').lastElementChild.textContent = 'Done';
  } catch (e) { recorder = null; note(e.name === 'NotAllowedError' ? 'The browser blocked the microphone. Allow it from the address bar, then try again.' : `The microphone didn't start: ${e.message}`, 10); }
};
$('said').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('ask').requestSubmit(); };

// ---------- making and changing ----------
const say = (t) => { $('step').textContent = t; };
let waiting;
function stillThere() { const began = Date.now(); clearInterval(waiting); $('slow').hidden = true; waiting = setInterval(() => { const s = Math.round((Date.now() - began) / 1000); if (web && s >= 20) $('slow').hidden = false; if (s >= 20 && s % 10 === 0 && !$('step').textContent.startsWith('Adding')) say(`${$('step').textContent.replace(/, \d+ s$/, '')}, ${s} s`); }, 1000); }
$('ask').onsubmit = async (e) => {
  e.preventDefault();
  const said = $('said').value.trim();
  if (!said) return $('said').focus();
  if (busy) return;
  // A new recording only tells the story if its words are still in the text.
  const mine = voice && said.includes(spoken.slice(0, 20)) ? voice : undefined;
  busy = true;
  const before = now;
  let unfinished;
  screen('making'); say('Thinking about your moment'); stillThere();
  try {
    await sound.wake();
    const made = await live('/api/moments', { said, voice: mine }, (m) => {
      if (m.step) say(m.step);
      if (m.note) unfinished = m.note; // time ran out, so some of it may be missing
      if (m.start) { world.open(m.start, { me: me.look, growing: true }); say('Setting the light'); sound.play(m.start.music, []); }
      if (m.gone) world.remove(m.gone);
      if (m.part) { world.add(m.part, true); if (!m.again) say(`Adding ${m.part.name ?? m.part.kind}`); }
      if (m.view) world.aim(m.view);
    });
    if (!made) { if (before) show(before); return goHome(); }
    $('said').value = ''; $('voice-note').textContent = ''; voice = null;
    show(made);
    await lookOver();
    screen('ready'); $('begin').focus();
    if (unfinished) note(unfinished, 12);
    keepPicture();
  } catch (err) { oops(err); if (before) show(before); await goHome().catch(() => {}); } finally { busy = false; clearInterval(waiting); }
};
// The AI sees what it made and gets one chance to fix it. Only pictures of the made-up world are sent.
async function lookOver() {
  if (me.review === false) return;
  say(`${who} is looking at the result`);
  const id = now.id;
  try {
    const r = await live(`/api/moments/${id}/review`, { pictures: world.pictures().map((p) => p.split(',')[1]) }, (m) => m.step && say(m.step));
    if (r?.changed) show(r);
  } catch (e) { console.warn('The check was skipped:', e.message); note(`Your world is ready, but the last check didn't work: ${e.message}`, 10); }
}
$('stop').onclick = () => { $('stop').disabled = true; api('POST', '/api/stop').catch(oops).finally(() => { $('stop').disabled = false; }); };
$('change').onsubmit = async (e) => {
  e.preventDefault();
  const wish = $('wish').value.trim();
  if (!wish || busy) return;
  busy = true;
  screen('making'); say('Working out what to change'); stillThere();
  try {
    const r = await live(`/api/moments/${now.id}/change`, { wish }, (m) => m.step && say(m.step));
    if (r) { $('wish').value = ''; $('wish').blur(); show(r); sound.play(music(), nature()); note(r.note || 'Done.'); keepPicture(); }
  } catch (err) { oops(err); } finally { busy = false; clearInterval(waiting); screen('world'); wakeBar(); }
};
async function keepPicture() {
  if (solo) return;
  const id = now.id;
  try { await api('PUT', `/api/moments/${id}/picture`, await new Promise((r) => { world.portrait(640).toBlob(r, 'image/jpeg', 0.86); })); } catch (e) { console.warn(e); }
}

// ---------- settings ----------
const panel = $('panel'), panelOpen = () => !panel.hidden;
function showPanel(on) { if (on) drawPanel(); panel.hidden = !on; $('open-panel').setAttribute('aria-expanded', on); }
$('open-panel').onclick = () => { showPanel(!panelOpen()); if (panelOpen()) panel.querySelector('button').focus(); };
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (panelOpen()) { showPanel(false); $('open-panel').focus(); } else if (isScreen('story')) $('skip').click(); });

const later = (f, ms = 400) => { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; };
const keepSettings = later(() => { if (!solo) api('PUT', `/api/moments/${now.id}/settings`, now.settings).catch(oops); });
const keepMe = later(() => { if (!solo) api('PUT', '/api/me', me).catch(oops); });
function el(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }
function chips(name, options, value, pick, dots, where = '') {
  return el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'chips' }, ...options.map(([label, v]) => {
    const i = el('input', { type: 'radio', name: where + name, value: String(v), checked: v === value, onchange: () => pick(v) }), s = el('span', dots ? { className: 'dot', title: label } : { textContent: label });
    if (dots) { s.style.setProperty('--c', v); i.setAttribute('aria-label', label); }
    return el('label', {}, i, s);
  })));
}
const slider = (label, value, set) => el('label', { className: 'line' }, el('span', { textContent: label }), el('input', { type: 'range', min: 0, max: 1, step: 0.05, value, oninput: (e) => set(Number(e.target.value)) }));
const tick = (label, on, set) => el('label', { className: 'tick' }, el('input', { type: 'checkbox', checked: on, onchange: (e) => set(e.target.checked) }), label);
const head = (t) => el('h3', { textContent: t });
// The AI can use any color, so one that isn't in the list gets a dot of its own.
const colors = (list, ...more) => [...[...new Set(more)].filter((c) => c && !list.some(([, v]) => v === c)).map((c) => ["The AI's choice", c]), ...list];
// Draws the world again with other choices, without moving the view.
function redraw() { const { side, up, near } = world.want, t = world.t; world.load(now.moment, choices()); Object.assign(world.want, { side, up, near }); Object.assign(world.now, world.want); world.t = t; }
// On the website, what was picked can be taken back, so the AI goes by the words again.
const unpick = (then) => el('button', { type: 'button', className: 'quiet unpick', textContent: 'Go by my words instead', hidden: !Object.keys(me.look).length, onclick: () => { me.look = {}; keepMe(); if (now) redraw(); then(); } });
function drawPanel() {
  const s = now.settings, m = now.moment, top = panel.scrollTop;
  const user = m.parts.find((p) => p.isUser), clear = unpick(() => { drawPanel(); const tones = [...panel.querySelectorAll('[name="Skin tone"]')]; (tones.find((i) => i.checked) ?? tones[0]).focus({ preventScroll: true }); });
  const look = (k, v, rebuild) => { me.look[k] = v; clear.hidden = false; keepMe(); if (rebuild) redraw(); else world.setMine(k, v); };
  // On the website, the AI chose whatever wasn't picked.
  const drawn = { beard: 'none', glasses: false, ...(web && user && (world.ctx.named[user.name]?.userData.look ?? user.looks)) }, seen = { ...drawn, ...me.look };
  panel.replaceChildren(
    el('header', {}, el('h2', { textContent: 'Settings' }), el('button', { type: 'button', className: 'quiet', textContent: 'Close', onclick: () => { showPanel(false); $('open-panel').focus(); } })),
    chips('Time of day', [['Sunrise', 'sunrise'], ['Day', 'day'], ['Sunset', 'sunset'], ['Night', 'night']], world.day.time, (v) => { s.time = v; world.setTime(v); sound.setNature(nature()); keepSettings(); drawPanel(); }),
    ...(world.day.time === 'night' ? [tick('Northern lights', world.day.wantAurora, (v) => { s.aurora = v; world.setAurora(v); keepSettings(); })] : []),
    chips('Weather', [['Clear', 'clear'], ['Snow', 'snow'], ['Rain', 'rain'], ['Mist', 'mist'], ['Petals', 'petals'], ['Leaves', 'leaves'], ['Fireflies', 'fireflies'], ['Embers', 'embers']], world.weather, (v) => { s.weather = v; world.setWeather(v); sound.setNature(nature()); keepSettings(); }),
    head('Music and sound'),
    chips('Mood', [...Object.keys(MOODS).map((k) => [k[0].toUpperCase() + k.slice(1), k]), ['No music', 'none']], s.mood ?? m.music?.mood, (v) => { s.mood = v; sound.setMusic(music()); keepSettings(); }),
    slider('Music', me.volume.music, (v) => { me.volume.music = v; sound.setVolume('music', v); keepMe(); }),
    slider('Nature', me.volume.nature, (v) => { me.volume.nature = v; sound.setVolume('nature', v); keepMe(); }),
    ...(user ? [head('You'),
      ...(solo ? [] : [el('p', { textContent: `Your look carries over to every moment. ${web ? "Where you haven't picked, the AI goes by your words. " : ''}The top is only for this one.` })]),
      chips('Skin tone', colors(SKINS, drawn.skin, seen.skin), seen.skin, (v) => look('skin', v, true), true),
      chips('Hair', HAIR, seen.hair, (v) => look('hair', v, true)),
      chips('Hair color', colors(HAIRS, drawn.hairColor, seen.hairColor), seen.hairColor, (v) => look('hairColor', v), true),
      chips('Beard', [['None', 'none'], ['Short', 'short'], ['Full', 'full']], seen.beard, (v) => look('beard', v, true)),
      tick('Glasses', seen.glasses, (v) => look('glasses', v, true)),
      ...(web && !solo ? [clear] : []),
      chips('Top', colors(TOPS, web && user.top?.color, s.top), s.top ?? user.top?.color, (v) => { s.top = v; world.setMine('top', v); keepSettings(); }, true)] : []),
    head('Picture'),
    chips('Detail', [['Automatic', 'auto'], ['High', 'high'], ['Smooth', 'smooth'], ['Low', 'low']], me.quality, (v) => { me.quality = v; quality(); keepMe(); }),
    ...(solo ? [] : [
      tick(web ? "Let the AI look at each new world and fix mistakes (uses more of today's free requests)" : 'Claude checks each new world before showing it (slower, fewer mistakes)', me.review !== false, (v) => { me.review = v; keepMe(); }),
      ...(web ? back.panel(() => { if (panelOpen()) drawPanel(); }) : []),
      head('This moment'),
      el('p', { textContent: `${now.example ? 'Made from these words' : 'You said'}: “${m.said}”` }),
      ...(m.invented?.length ? [el('p', { textContent: `${who} made these parts up. Ask for a change if any are wrong:` }), el('ul', {}, ...m.invented.map((t) => el('li', { textContent: t })))] : []),
      el('div', { className: 'stack' },
        el('button', { type: 'button', className: 'quiet', textContent: 'Undo last change', disabled: !now.history, onclick: async () => { try { show(await api('POST', `/api/moments/${now.id}/undo`)); sound.play(music(), nature()); drawPanel(); keepPicture(); note('Went back one step.'); } catch (e) { oops(e); } } }),
        el('button', { type: 'button', className: 'quiet', textContent: 'Save as one file', onclick: () => back.saveFile(now).catch(oops) }),
        ...(now.example ? [] : [remove()]))]));
  panel.scrollTop = top;
}
// Deleting asks once more on the button itself.
function remove() {
  let sure = false;
  return el('button', { type: 'button', className: 'quiet danger', textContent: 'Delete', onclick: async (e) => {
    if (!sure) { sure = true; e.target.textContent = 'Delete this moment?'; return; }
    try { await api('DELETE', `/api/moments/${now.id}`); await goHome(); note(back.deleted); } catch (err) { oops(err); }
  } });
}
function quality() { world.autoQuality = me.quality === 'auto'; world.setQuality(me.quality === 'auto' ? 'high' : me.quality); }

// ---------- only on the website ----------
// What the home screen says besides the form: where the words go, and how to pick
// a look before the first world. Without one, the AI goes by the words.
function greet() {
  const tell = (t) => { if ($('promise').textContent !== t) $('promise').textContent = t; };
  if (!$('promise').textContent) tell(back.promise);
  $('promise').hidden = $('you').hidden = false;
  back.line().then(tell);
  const clear = unpick(() => { greet(); $('you').firstElementChild.focus(); });
  const row = (name, key, options, dots) => chips(name, options, me.look[key], (v) => { me.look[key] = v; clear.hidden = false; keepMe(); if (now) redraw(); }, dots, 'my ');
  $('you').replaceChildren(el('summary', { textContent: 'How do you look?' }), el('p', { textContent: "What you pick carries over to every world. Where you haven't picked, the AI goes by your words." }), row('Skin tone', 'skin', colors(SKINS, me.look.skin), true), row('Hair', 'hair', HAIR), row('Hair color', 'hairColor', colors(HAIRS, me.look.hairColor), true), clear);
}

// ---------- start ----------
window.momentWorld = world; world.sound = sound;
(async () => {
  me = solo ? solo.me : await api('GET', '/api/me');
  Object.assign(sound.volume, me.volume);
  quality();
  if (solo) { show(solo); screen('ready'); } else {
    const list = await drawShelf();
    if (list.length) show(await api('GET', `/api/moments/${list[0].id}`));
    document.title = 'Moment World'; screen('home');
    if (web) { greet(); $('foot').replaceChildren(...back.foot()); }
    if (matchMedia('(pointer: fine)').matches) $('said').focus();
  }
  world.run();
})().catch(oops);

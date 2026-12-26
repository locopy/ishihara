/* Interface du test individuel et du duel : navigation, planches, pastilles, finesse, bilan, palmarès. */

/* ---------- Outils ---------- */
const $ = id => document.getElementById(id);
const on = (id, f, event = 'click') => $(id).addEventListener(event, f);
const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
/* Textes. LANG et T viennent de la page, écrits par _source/construire.py.
   tr(nom, { n: 3 }) remplit les {n} ; une entrée à plusieurs formes s'accorde avec n. */
const rules = new Intl.PluralRules(LANG);
const tr = (key, v = {}) => { const s = T[key], t = typeof s === 'string' ? s : s[rules.select(v.n)] ?? s.other; return t.replace(/\{(\w+)\}/g, (_, k) => v[k]); };
const low = t => LANG === 'de' ? t : t[0].toLocaleLowerCase(LANG) + t.slice(1);  // en milieu de phrase ; l'allemand garde ses majuscules
const shape = (c, form = 'name') => T.shapes[c][form] ?? T.shapes[c].the;
const titleOf = v => T.titles[v.key][v.lvl] ?? T.titles[v.key];                // « Deutéranomalie probable, légère »
const pct = x => tr('percent', { n: Math.round(x * 100) });
const odds = x => pct(Math.min(x, .99));                                       // une probabilité n'atteint jamais 100 %
const sure = x => x > .99 ? T.over99 : pct(x);
const num = (x, n = 2) => x.toFixed(n).replace('.', T.decimal);
const listed = a => new Intl.ListFormat(LANG).format(a);
const blank = LANG === 'ja' ? '' : ' ', comma = LANG === 'ja' ? '、' : ', ';        // entre deux phrases, entre deux mots
const icon = (c, cls = 'ic') => `<svg class="${cls}" viewBox="-108 -108 216 216" aria-hidden="true"><path d="${SHAPES[c].path}"/></svg>`;
const token = c => isShape(c) ? icon(c) : c;                                   // chiffre ou dessin de la forme
const say = s => isShape(s[0]) ? [...s].map(c => shape(c)).join(' + ') : s;   // la même chose en toutes lettres
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { } };
/* Compteur de visites (GoatCounter) : note qu'une partie du site est utilisée, jamais les réponses ni les résultats.
   Le script peut manquer (bloqueur, hors ligne) ou finir de charger après nous. */
const tally = (path, title) => {
  const send = () => { try { window.goatcounter?.count?.({ path, title, event: true }); } catch { } };
  if (document.readyState === 'complete') send(); else addEventListener('load', send, { once: true });
};
async function copyText(id, text) {
  const b = $(id);
  b.dataset.label ??= b.textContent;
  try { await navigator.clipboard.writeText(text); b.textContent = T.copied; } catch { b.textContent = T.copyDenied; }
  setTimeout(() => b.textContent = b.dataset.label, 2500);
}

/* ---------- Temps ---------- */
const pending = new Set();
const later = (f, ms) => { const id = setTimeout(() => { pending.delete(id); f(); }, ms); pending.add(id); };
let stopClock = () => { };
/* Compte à rebours. Il s'arrête quand l'onglet est masqué : personne ne perd de temps en changeant de fenêtre. */
function countdown(sec, tick, end) {
  stopClock();
  let left = sec, last = performance.now(), id;
  const f = now => {
    left -= Math.min(.1, Math.max(0, now - last) / 1000); last = now;
    tick(Math.max(0, left / sec), Math.max(0, left));
    if (left <= 0) end(); else id = requestAnimationFrame(f);
  };
  id = requestAnimationFrame(f);
  stopClock = () => cancelAnimationFrame(id);
}

/* ---------- Navigation ----------
   Chaque partie du site a son adresse (#test, #duel, #rafale, #defi=...) : le bouton « retour » ramène à l'accueil au lieu de quitter le site. */
const SCREENS = [...document.querySelectorAll('main')];
function show(id) {
  for (const m of SCREENS) m.hidden = m.id !== id;
  scrollTo(0, 0);
  $(id).querySelector('h1[tabindex]')?.focus({ preventScroll: true });
}
const VIEWS = { __proto__: null, test: openTest, duel: openDuel };             // complété par jeux.js
let view = '';                                                                 // partie affichée, vide pour l'accueil
const hash = () => location.hash.slice(1);
const leave = () => { stopClock(); for (const id of pending) clearTimeout(id); pending.clear(); };
const enter = v => { view = v; leave(); (VIEWS[v.split('=')[0]] || home)(); };
const go = v => { if (hash() !== v) location.hash = v; enter(v); };
addEventListener('hashchange', () => { if (hash() !== view) enter(hash()); });
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

/* ---------- État ----------
   st : passage affiché. solo : test individuel. duel : { players: [{ name, av, st, fine }], cur, ... }.
   Un passage se résume à sa graine et à ses réponses ; les planches se reconstruisent. */
const KEY = 'ishihara-v1', DKEY = 'ishihara-duel-v1';
const NAMES = T.types;
let st = null, plates = [], entry = '', shownAt = -1, shownTime = 0;
let duel = null, inDuel = false, solo = null, last = null;
let eyesFor = null;                                                            // { type, deg, name } à montrer dans « Dans ses yeux »
const me = () => duel.players[duel.cur];
const save = () => { if (inDuel) write(DKEY, duel); else { solo = st; write(KEY, st); } };
const load = state => { st = state; if (!st.v && st.answers.length < BASE) st.v = 2; plates = replay(st); };
const phase = () => st.answers.length < plates.length ? 'test' : st.v && !st.quick && !st.caps?.done ? 'sort' : 'result';
const score = () => st.answers.slice(0, plates.base).filter((a, j) => outcome(plates[j], a)).length;
const probs = pr => Object.keys(NAMES).map(k => `<div class="prob"><span>${NAMES[k]}</span><div class="bar"><i style="width:${(pr[k] * 100).toFixed(1)}%"></i></div><b>${odds(pr[k])}</b></div>`).join('');

/* ---------- Accueil ---------- */
const HERO = [['4', '4'], ['e'], ['8'], ['h'], ['g'], ['2', '6'], ['d']].map((f, i) => deco(4244, '#e3b34d', '#2b3a67', f.map(digit => ({ digit }))));
const CARDS = {
  cDuel: deco(20, '#f0b39c', '#33297a', [{ digit: 'd', at: [-.45, .02, .45, 0] }, { digit: 'e', at: [.45, .02, .43, 0] }]),
  cFace: deco(12, '#a9c9ef', '#7a2d10', [{ path: 'M-98-20H-52V-52L-6 0L-52 52V20H-98Z', at: [0, 0, .82, 0] }, { path: 'M98 20H52V52L6 0L52-52V-20H98Z', at: [0, 0, .82, 0] }]),
  cRafale: deco(16, '#ffd977', '#75257f', [{ path: 'M26-98L-62 18H-8L-26 98L64-26H8Z', at: [0, 0, .72, 0] }]),
  cYeux: deco(24, '#c3dc9a', '#1d4470', [{ path: 'M-98 0C-56-66 56-66 98 0C56 66-56 66-98 0Z' + hole(0, 0, 40) + disc(0, 0, 21), at: [0, 0, .86, 0] }])
};
let heroAt = 0;
function home() {
  inDuel = duelDirect = false; st = solo;
  show('home');
  const busy = duel && duel.cur < duel.players.length;
  $('duelResume').hidden = !busy;
  if (busy) $('duelResume').textContent = tr('duel.running', { name: me().name });
  const begun = solo?.answers.length > 0, start = $('start'), resume = $('resume');
  let f = 'result';
  if (begun) { load(solo); f = phase(); }
  const midway = begun && f !== 'result';
  resume.hidden = !begun;
  resume.textContent = f === 'result' ? T['resume.result'] : f === 'sort' ? T['resume.sort'] : solo.answers.length < plates.base ? tr('resume.plate', { i: solo.answers.length + 1 }) : T['resume.refine'];
  start.textContent = T[midway ? 'start.over' : begun ? 'start.redo' : 'start.new'];
  resume.className = midway ? 'go' : ''; start.className = midway ? '' : 'go';
  start[midway ? 'before' : 'after'](resume);
  drawHome();
}
const drawHome = () => { draw($('heroCv'), HERO[heroAt]); for (const id in CARDS) draw($(id), CARDS[id]); };
on('hero', () => { const from = HERO[heroAt]; heroAt = (heroAt + 1) % HERO.length; morph($('heroCv'), from, HERO[heroAt]); });
let wantNew = false;
on('start', () => { wantNew = true; go('test'); });
on('resume', () => go('test'));

/* ---------- Avant de commencer ---------- */
$('rampDark').innerHTML = [0, 10, 18, 26, 34, 42, 50, 58].map(v => `<i style="background:rgb(${v},${v},${v})"></i>`).join('');
$('rampLight').innerHTML = [212, 218, 224, 230, 236, 242, 248, 255].map(v => `<i style="background:rgb(${v},${v},${v})"></i>`).join('');
$('setIcon').innerHTML = $('dIcon').innerHTML = icon('e');
function openTest() {
  inDuel = false;
  if (!wantNew && solo?.answers.length) return begin(solo);
  wantNew = false;
  if (solo) { $('optTime').checked = !!solo.time; $('optLive').checked = !!solo.live; $('age').value = solo.age || 0; $(solo.set === 'shapes' ? 'setShapes' : 'setDigits').checked = true; }
  const warn = solo?.answers.length;
  $('readyWarn').hidden = !warn;
  if (warn) { load(solo); $('readyWarn').textContent = T[phase() === 'result' ? 'ready.loseResult' : 'ready.loseTest']; }
  show('ready');
}
on('readyGo', () => { tally('test-commence', 'Test commencé'); begin({ v: 2, seed: newSeed(), set: $('setShapes').checked ? 'shapes' : 'digits', age: +$('age').value, answers: [], ms: [], time: $('optTime').checked, live: $('optLive').checked }); });

/* ---------- Planches ---------- */
function begin(state) { load(state); entry = ''; shownAt = -1; save(); step(); }
function step() {
  extend(plates, st);
  const f = phase();
  if (f === 'result') return inDuel ? duelStep() : finish();
  leave(); show(f);
  if (f === 'test') render(); else renderSort();
}
function drawPad(set) {
  if ($('pad').dataset.set === set) return;
  $('pad').dataset.set = set;
  const shapes = set === 'shapes';
  $('pad').innerHTML = [...(shapes ? FORMS : '1234567890')].map(c => `<button data-c="${c}" aria-label="${say(c)}">${token(c)}</button>`).join('');
  $('ask').textContent = T[shapes ? 'ask.shape' : 'ask.number'];
  $('none').textContent = T[shapes ? 'none.shape' : 'none.number'];
  $('padNote').innerHTML = T[shapes ? 'pad.shapes' : 'pad.digits'];
}
function render() {
  const i = st.answers.length, { base, extra, set } = plates, x = i - base;
  drawPad(set);
  $('count').textContent = (inDuel ? me().name + ' · ' : '') + (x < 0 ? tr('count.plate', { i: i + 1, n: base }) : tr('count.refine', { i: x + 1, n: extra }));
  $('prog').style.width = (x < 0 ? i / base : x / extra) * 100 + '%';
  if (shownAt !== i) {
    shownAt = i; shownTime = Date.now();
    $('plate').setAttribute('aria-label', tr('plate.aria', { i: i + 1 }));
    draw($('plate'), plates[i]);
    leave(); $('cover').hidden = true;
    if (st.time) later(() => $('cover').hidden = false, 5000);
  }
  $('entry').innerHTML = [...entry].map(token).join('') || T[set === 'shapes' ? 'entry.shapes' : 'entry.digits'];
  if (entry) $('entry').setAttribute('aria-label', say(entry)); else $('entry').removeAttribute('aria-label');
  $('entry').className = entry ? '' : 'empty';
  $('ok').disabled = $('erase').disabled = !entry;
  $('back').hidden = !!st.live; $('back').disabled = !i;
  $('live').hidden = !st.live;
  if (!st.live) return;
  $('score').textContent = `${score()} / ${Math.min(i, base)}`;
  $('scoreNote').textContent = T[i < 8 ? 'live.early' : x < 0 ? 'live.now' : 'live.refine'];
  $('liveProb').innerHTML = i < 8 ? '' : probs(infer(plates, st.answers).prob);
}
function press(c) {
  if (isShape(c) && entry.includes(c)) entry = entry.replace(c, '');           // retoucher une forme la retire
  else if (entry.length < 2) entry += c;
  render();
}
function answer(a) {
  st.answers.push(a); (st.ms ??= []).push(Math.min(60000, Date.now() - shownTime));
  entry = ''; save(); step();
}
on('pad', e => { const b = e.target.closest('[data-c]'); if (b) press(b.dataset.c); });
on('ok', () => entry && answer(entry));
on('none', () => answer(''));
on('erase', () => { entry = ''; render(); });
on('back', () => { if (st.live || !st.answers.length) return; entry = ''; st.answers.pop(); st.ms?.pop(); plates.length = Math.max(plates.base, st.answers.length + 1); save(); render(); });
on('quit', () => go(''));
const typing = e => e.ctrlKey || e.metaKey || e.altKey;
addEventListener('keydown', e => {
  if ($('test').hidden || typing(e)) return;
  if (/^[0-9]$/.test(e.key)) press(plates.set === 'shapes' ? FORMS[(+e.key + 9) % 10] : e.key);
  else if (e.key === 'Backspace') { e.preventDefault(); entry = entry.slice(0, -1); render(); }
  else if (e.key === 'Enter' && entry) { e.preventDefault(); answer(entry); }
  else if (/^n$/i.test(e.key)) answer('');
});

/* ---------- Rangement des pastilles ---------- */
const poolOrder = () => shuffle(Array.from({ length: 15 }, (_, i) => i + 1), rng(st.seed ^ 0x5bd1));
function renderSort() {
  st.caps ??= { order: Array(15).fill(null), done: false };
  const o = st.caps.order, all = poolOrder(), name = c => tr('cap', { c: String.fromCharCode(65 + all.indexOf(c)) }), left = o.filter(x => x === null).length;
  $('slots').innerHTML = `<div class="ref" role="img" aria-label="${T['cap.first']}" style="background:${css(CAP_LMS[0])}"></div>` + o.map((c, i) => c === null ? '<div class="hole"></div>' : `<button data-i="${i}" aria-label="${tr('cap.remove', { cap: name(c), i: i + 1 })}" style="background:${css(CAP_LMS[c])}"></button>`).join('');
  $('pool').innerHTML = all.map(c => o.includes(c) ? '<div></div>' : `<button data-c="${c}" aria-label="${tr('cap.place', { cap: name(c) })}" style="background:${css(CAP_LMS[c])}"></button>`).join('');
  $('sortOk').disabled = left > 0;
  $('sortOk').textContent = T[inDuel ? 'sort.done' : 'sort.see'];
  $('sortLeft').textContent = left ? tr('sort.left', { n: left }) : T['sort.all'];
}
const setCap = (i, c) => { st.caps.order[i] = c; save(); renderSort(); };
on('pool', e => { const c = +e.target.dataset.c, i = st.caps.order.indexOf(null); if (c && i >= 0) { setCap(i, c); ($('pool').querySelector('button') || $('sortOk')).focus({ preventScroll: true }); } });
on('slots', e => { const i = e.target.dataset.i; if (i === undefined) return; const c = st.caps.order[i]; setCap(+i, null); $('pool').querySelector(`[data-c="${c}"]`).focus({ preventScroll: true }); });
on('sortClear', () => { st.caps = null; renderSort(); save(); });
const sortDone = () => { save(); if (!inDuel) tally('test-termine', 'Test terminé'); step(); };
on('sortOk', () => { st.caps.done = true; sortDone(); });
on('sortSkip', () => { st.caps = { order: null, done: true }; sortDone(); });
on('sortQuit', () => go(''));

/* ---------- Épreuve de finesse ---------- */
const fineHolder = () => inDuel ? me() : { name: '', st, fine: st.fine ??= [] };
function renderFine() {
  const { name, st: s, fine } = fineHolder(), i = fine.length, q = fineTrial(s.seed, fine);
  leave(); show('fine');
  $('fCount').textContent = (name ? name + ' · ' : '') + tr('count.grid', { i: i + 1, n: FINE });
  $('fProg').style.width = i / FINE * 100 + '%';
  $('tiles').innerHTML = Array.from({ length: 9 }, (_, k) => `<button data-k="${k}" aria-label="${tr('tile', { i: k + 1 })}" style="background:rgb(${k === q.pos ? q.rgb : GROUND[q.g]})"></button>`).join('');
  countdown(LIMIT, (part, sec) => { $('fTime').style.width = part * 100 + '%'; $('fLeft').textContent = tr('seconds', { n: Math.ceil(sec) }); }, () => pickTile(-1));
}
function pickTile(k) {
  const { fine } = fineHolder();
  fine.push(k); save();
  if (inDuel) duelStep(); else if (fine.length < FINE) renderFine(); else finish();
}
on('tiles', e => { const k = e.target.dataset.k; if (k !== undefined) pickTile(+k); });
on('fNone', () => pickTile(-1));
on('fQuit', () => { if (inDuel) go(''); else { leave(); finish(); } });
on('fineGo', () => { if (st.fine?.length >= FINE) st.fine = []; renderFine(); });
addEventListener('keydown', e => {
  if ($('fine').hidden || typing(e) || e.repeat) return;
  if (/^[1-9]$/.test(e.key)) pickTile(e.key - 1); else if (/^n$/i.test(e.key)) pickTile(-1);
});
const grade = ({ tau: t, rg, t: by }) => T.grades[rg > 2.5 && rg > 2 * by ? 'rg' : by > 2.5 && by > 2 * rg ? 'by' : t <= .7 ? 'top' : t <= 1.2 ? 'good' : t <= 2.5 ? 'fair' : 'low'];
function fineRow(name, f) {
  const pos = t => Math.min(99, Math.max(1, Math.log(t / .3) / Math.log(12 / .3) * 100));
  return `<div class="duo"><div><h3>${name ? esc(name) : T['fine.smallest']}</h3><span class="small">${name ? grade(f) : T['fine.unit']}${f.tau <= fineFloor() * 1.25 ? '<br>' + T['fine.floor'] : ''}</span></div>
    <div><span class="fig">${num(f.tau)}</span><div class="deg" style="margin-top:4px"><i style="left:${pos(Math.exp(f.m - 1.28 * f.sd))}%;right:${100 - pos(Math.exp(f.m + 1.28 * f.sd))}%"></i><b style="left:${pos(f.tau)}%"></b></div></div>
    <div class="small">${tr('fine.rg', { x: num(f.rg) })}<br>${tr('fine.by', { x: num(f.t) })}</div></div>`;
}

/* ---------- Bilan ---------- */
/* Faux quand la fourchette du degré se réduit à un seul nombre, au maximum du test surtout : « entre 100 % et 100 % » n'apprend rien. */
const spread = d => pct(d.lo) !== pct(d.hi);
/* player : joueur du duel dont on consulte le bilan ; absent pour le test individuel. */
function finish(player) {
  leave(); show('result');
  const a = st.answers, caps = st.caps?.done && st.caps.order ? scoreSort(st.caps.order) : null, v = last = verdict(plates, a, caps), extra = plates.length - plates.base, shapes = plates.set === 'shapes';
  last.player = player;
  $('again').hidden = $('rHome').hidden = !!player; $('toVersus').hidden = !player;
  $('vTitle').textContent = player ? tr('pair', { a: player.name, b: low(titleOf(v)) }) : titleOf(v);
  $('vText').textContent = v.key === 'bad' ? tr('text.bad', { n: v.bad }) :
    v.settled ? tr('text.settled', { p: pct(v.sure), type: T.axis[v.key] }) :
      v.sure < .7 ? tr('text.unsure', { p: pct(v.sure) }) :
        tr('text.sure', { p: sure(v.sure) }) + (v.bad ? blank + T['text.oneBad'] : '');
  $('vDeg').hidden = $('seeEyes').hidden = !v.deg;
  $('seeEyes').textContent = T[player ? 'eyes.asThem' : 'eyes.show'];
  if (v.deg) {
    $('dNum').textContent = pct(v.deg.mean); $('dTxt').textContent = spread(v.deg) ? tr('degree.range', { lo: pct(v.deg.lo), hi: pct(v.deg.hi) }) : T['degree.plain'];
    $('dInt').style.cssText = `left:${v.deg.lo * 100}%;right:${100 - v.deg.hi * 100}%`; $('dPos').style.left = Math.min(99, v.deg.mean * 100) + '%';
  }
  $('rScore').textContent = `${score()} / ${plates.base}`;
  $('rNote').textContent = extra ? tr('score.extra', { n: extra }) : T['score.plain'];
  $('rProb').innerHTML = v.key === 'bad' ? '' : probs(v.prob);
  $('axes').innerHTML = ['p', 'd', 't'].map(ax => {
    const c = plates.map((p, i) => ({ p, ok: outcome(p, a[i]) })).filter(x => x.p.kind === 'axis' && x.p.ax === ax).sort((x, y) => x.p.level - y.p.level), n = c.filter(x => x.ok).length;
    return `<div class="axis"><div><h3>${NAMES[ax]}</h3><span class="small">${tr('axis.read', { n, m: c.length })}</span></div><div class="cells" style="grid-template-columns:repeat(${c.length},minmax(0,1fr))">${c.map(x => `<div class="${x.ok ? 'ok' : ''}"><strong>${x.ok ? '✓' : '✕'}</strong>${pct(LEVELS[ax][x.p.level] / LEVELS[ax][0])}</div>`).join('')}</div></div>`;
  }).join('');
  showSort(v); showFine(player);
  $('meaning').innerHTML = T.meaning[v.key].map(t => `<p>${t}</p>`).join('');
  $('rTypes').hash = { p: 'protan', d: 'deutan', t: 'tritan' }[v.key] || '';     // la page des types s'ouvre sur la famille trouvée
  const none = T[shapes ? 'no.shape' : 'no.number'], KIND = { demo: T['kind.demo'], blank: T[shapes ? 'kind.noShape' : 'kind.noNumber'], vanish: T['kind.vanish'], refine: T['kind.refine'] };
  $('grid').innerHTML = plates.map((p, i) => {
    const ok = outcome(p, a[i]), part = ax => say(p.parts.find(q => q.ax === ax).digit);
    const k = p.kind === 'trans' ? tr('kind.trans', { x: say(p.alt) }) : p.kind === 'axis' ? tr('kind.axis', { axis: T.axis[p.ax], p: pct(LEVELS[p.ax][p.level] / LEVELS[p.ax][0]) }) :
      p.kind === 'class' ? tr('kind.class', { p: part('d'), d: part('p') }) : KIND[p.kind];
    return `<figure><canvas role="img" aria-label="${tr('plate', { i: i + 1 })}"></canvas><figcaption><strong>${i + 1}. ${say(p.answer) || none}</strong><br><span class="${ok ? '' : 'no'}">${ok ? T['grid.ok'] : tr('grid.ko', { x: say(a[i]) || T[shapes ? 'none.f' : 'none.m'] })}</span><br><span class="small">${k}</span></figcaption></figure>`;
  }).join('');
  viewAs('n');
}
function showFine(player) {
  const fine = player ? player.fine : st.fine || [], done = fine.length >= FINE;
  $('fineBox').hidden = player ? !done : false;
  $('fineBox').querySelector('h2').textContent = done ? tr('fine.title', { x: low(grade(finePost(st.seed, fine))) }) : T['fine.ask'];
  $('fineGo').hidden = !!player; $('fineGo').className = done ? '' : 'go';
  $('fineGo').textContent = done ? T['fine.redo'] : fine.length ? tr('fine.resume', { i: fine.length + 1 }) : T['fine.go'];
  $('fineOut').innerHTML = done ? fineRow('', finePost(st.seed, fine)) + `<p>${T['fine.scale']}</p>` :
    `<p>${tr('fine.intro', { n: FINE })}</p>`;
}
/* Schéma : pastilles à leur place dans l'espace u*v*, reliées dans l'ordre choisi. */
function showSort(v) {
  const c = v.caps;
  $('sorted').hidden = !c;
  if (!c) return;
  $('sTitle').textContent = c.type === 'ok' ? T['caps.ok'] : c.type === 'mix' ? T['caps.mix'] : tr('caps.axis', { axis: T.axis[c.type] });
  const why = v.key === 'bad' ? 'bad' : c.type === 'ok' ? (v.key === 'n' ? 'okNormal' : !v.deg ? 'okGeneral' : v.deg.mean < .65 ? 'okMild' : 'okStrong') : c.type === 'mix' ? 'mix' : v.settled ? 'settled' : c.type === v.key ? 'agree' : 'disagree';
  $('sText').innerHTML = [T.capsWhy[why], tr('caps.index', { c: num(c.C), limit: num(1.78), s: num(c.S) }), T['caps.map']].map(t => `<p>${t}</p>`).join('');
  const seq = [0, ...st.caps.order], P = i => [CAPS[i][0] - 3, -CAPS[i][1] - 3];
  $('sMap').setAttribute('aria-label', tr('caps.aria', { title: $('sTitle').textContent, list: st.caps.order.join(comma) }));
  $('sMap').innerHTML = [['p', 8.8], ['d', -7.4], ['t', -82.8]].map(([k, g]) => {
    const a = g * Math.PI / 180, x = Math.cos(a), y = -Math.sin(a), R = k === 't' ? 46 : 42;
    return `<line x1="${-x * R}" y1="${-y * R}" x2="${x * R}" y2="${y * R}" stroke="#595959" stroke-width=".35" stroke-dasharray="1.4 1.4"/><text x="${x * (R + 1.5)}" y="${y * (R + 1.5) + (k === 't' ? 3.4 : 1.2)}" text-anchor="${k === 't' ? 'middle' : 'start'}" fill="#161616">${T.axisLabel[k]}</text>`;
  }).join('') + `<polyline points="${seq.map(i => P(i).join()).join(' ')}" fill="none" stroke="#161616" stroke-width=".9" stroke-linejoin="round"/>` +
    seq.map(i => `<circle cx="${P(i)[0]}" cy="${P(i)[1]}" r="3" fill="${css(CAP_LMS[i])}" stroke="#161616" stroke-width=".4"/><text x="${P(i)[0]}" y="${P(i)[1] + 1.2}" text-anchor="middle" font-size="3.2" font-weight="700" fill="#161616">${i || T['cap.start']}</text>`).join('');
}
const SIGHTS = T.sights;
let viewRun = 0;
function viewAs(s) {
  $('sims').innerHTML = Object.keys(SIGHTS).map(k => `<button data-s="${k}" aria-pressed="${k === s}">${SIGHTS[k]}</button>`).join('');
  $('simNote').textContent = T[s === 'n' ? 'sights.real' : s === 'x' ? 'sights.solutions' : 'sights.simulated'];
  const cv = [...document.querySelectorAll('#grid canvas')], run = ++viewRun, list = plates;
  let i = 0;
  const some = () => { if (run !== viewRun) return; for (let k = 0; k < 6 && i < cv.length; k++, i++) draw(cv[i], list[i], s); if (i < cv.length) requestAnimationFrame(some); };
  some();
}
on('sims', e => { const s = e.target.dataset.s; if (s) { viewAs(s); $('sims').querySelector(`[data-s=${s}]`).focus(); } });
on('again', () => { wantNew = true; go('test'); });
on('rHome', () => go(''));
const lookAs = (v, name) => { eyesFor = { type: v.key === 'rg' ? 'd' : v.key, deg: v.deg.mean, name, back: view }; duelDirect = true; go('yeux'); };
on('seeEyes', () => lookAs(last, last.player?.name || ''));
on('copy', () => {
  const v = last;
  copyText('copy', [tr('copy.title', { x: $('vTitle').textContent }), $('vText').textContent, !v.deg ? '' : spread(v.deg) ? tr('copy.degree', { p: pct(v.deg.mean), lo: pct(v.deg.lo), hi: pct(v.deg.hi) }) : pct(v.deg.mean) + ' ' + T['degree.plain'], tr('copy.score', { x: $('rScore').textContent }),
  v.caps ? tr('copy.caps', { title: $('sTitle').textContent, x: num(v.caps.C) }) : '', v.key === 'bad' ? '' : Object.keys(NAMES).map(k => tr('pair', { a: NAMES[k], b: odds(v.prob[k]) })).join('\n'), T['copy.note']].filter(Boolean).join('\n'));
});

/* ---------- Duel : réglages ---------- */
const EMBLEMS = 'deghfjic';
const DEF = () => ({ players: [{ name: '', av: 'd' }, { name: '', av: 'e' }], quick: true, fine: true, time: false, set: 'digits', bets: true });
let draft = DEF(), duelDirect = false;
const readSetup = () => ({
  players: [...document.querySelectorAll('#names .name')].map(r => ({ name: r.querySelector('input').value, av: r.querySelector('button').dataset.av, age: $('optOld').checked ? +(r.querySelector('select')?.value || 0) : 0 })),
  quick: $('fmtQuick').checked, fine: $('optFine').checked, time: $('optDTime').checked, set: $('dShapes').checked ? 'shapes' : 'digits', bets: $('optBets').checked
});
function drawNames() {
  const { players } = draft, old = $('optOld').checked;
  $('nb').textContent = players.length; $('less').disabled = players.length <= 2; $('more').disabled = players.length >= 8;
  $('names').innerHTML = players.map((p, i) => `<div class="name${old ? ' old' : ''}"><button class="face" data-av="${p.av}" aria-label="${tr('duel.emblemOf', { name: esc(p.name || tr('player', { i: i + 1 })), shape: shape(p.av) })}">${icon(p.av)}</button>
    <input type="text" id="player${i + 1}" maxlength="20" autocomplete="off" aria-label="${tr('player.name', { i: i + 1 })}" placeholder="${tr('player', { i: i + 1 })}" value="${esc(p.name)}">${old ? `<select id="age${i + 1}" aria-label="${tr('player.age', { i: i + 1 })}">${[0, 70, 80].map(v => `<option value="${v}"${v === (p.age || 0) ? ' selected' : ''}>${T['age.' + v]}</option>`).join('')}</select>` : ''}</div>`).join('');
}
function openSetup(d) {
  draft = d;
  $(d.quick ? 'fmtQuick' : 'fmtFull').checked = $(d.set === 'shapes' ? 'dShapes' : 'dDigits').checked = true;
  $('optFine').checked = d.fine; $('optDTime').checked = d.time; $('optBets').checked = d.bets; $('optOld').checked = d.players.some(p => p.age);
  $('nameErr').hidden = true; $('lastDuel').hidden = !duel;
  drawNames(); show('setup');
}
const again = () => ({ players: duel.players.map((p, i) => ({ name: p.name, av: p.av || EMBLEMS[i], age: p.st.age || 0 })), quick: duel.quick, fine: duel.fine, time: duel.time, set: duel.set || 'digits', bets: !!duel.bets });
function openDuel() {
  const direct = duelDirect;
  duelDirect = false;
  if (duel && duel.cur < duel.players.length) {
    if (!duel.bets || duel.cur || me().st.answers.length || duel.started) return duelStep(true);
    inDuel = true; drawBets(); return show('bets');                            // page rechargée pendant les pronostics
  }
  if (duel && direct) return versus();
  openSetup(duel ? again() : DEF());
}
on('less', () => { draft = readSetup(); draft.players.pop(); drawNames(); });
on('more', () => { draft = readSetup(); draft.players.push({ name: '', av: [...EMBLEMS].find(c => !draft.players.some(p => p.av === c)) || 'a' }); drawNames(); $('player' + draft.players.length).focus(); });
on('optOld', () => { draft = readSetup(); drawNames(); }, 'change');
on('names', e => {
  const b = e.target.closest('.face');
  if (!b) return;
  draft = readSetup();
  const i = [...document.querySelectorAll('.face')].indexOf(b), used = draft.players.map(p => p.av);
  let k = FORMS.indexOf(b.dataset.av);
  do k = (k + 1) % FORMS.length; while (used.includes(FORMS[k]));
  draft.players[i].av = FORMS[k]; drawNames(); document.querySelectorAll('.face')[i].focus();
});
on('names', e => { if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return; e.preventDefault(); const n = e.target.closest('.name').nextElementSibling; (n ? n.querySelector('input') : $('duelGo')).focus(); }, 'keydown');
on('duelSee', () => versus());
on('duelGo', () => startDuel(readSetup()));
function startDuel(d) {
  const names = d.players.map((p, i) => p.name.trim() || tr('player', { i: i + 1 })), low = names.map(n => n.toLocaleLowerCase(LANG)), dup = names.find((n, i) => low.indexOf(low[i]) !== i);
  if (dup) { $('nameErr').textContent = tr('duel.twice', { name: dup }); $('nameErr').hidden = false; $('nameErr').scrollIntoView({ block: 'center' }); return; }
  duel = {
    quick: d.quick, fine: d.fine, time: d.time, set: d.set, bets: d.bets ? names.map(() => null) : null, cur: 0,
    players: names.map((name, i) => ({ name, av: d.players[i].av, fine: [], st: { v: 2, seed: newSeed(), set: d.set, age: d.players[i].age || 0, answers: [], ms: [], live: false, time: d.time, quick: d.quick } }))
  };
  inDuel = true; save(); tally('duel', 'Duel lancé');
  if (duel.bets) { drawBets(); show('bets'); } else duelStep(true);
}

/* ---------- Duel : pronostics (-1 = personne) ---------- */
function drawBets() {
  const { players: all, bets } = duel, picks = i => [...all.map((q, k) => [k, k === i ? T['bets.me'] : q.name]), [-1, T['bets.nobody']]];
  $('betRows').innerHTML = all.map((p, i) => `<div class="bet"><strong>${icon(p.av)} ${tr('bets.on', { name: esc(p.name) })}</strong>${all.length > 4 ?
    `<select data-i="${i}" aria-label="${tr('bets.of', { name: esc(p.name) })}"><option value="">${T['bets.none']}</option>${picks(i).map(([k, n]) => `<option value="${k}"${bets[i] === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` :
    `<div class="row chips" role="group" aria-label="${tr('bets.of', { name: esc(p.name) })}">${picks(i).map(([k, n]) => `<button data-i="${i}" data-k="${k}" aria-pressed="${bets[i] === k}">${esc(n)}</button>`).join('')}</div>`}</div>`).join('');
}
on('betRows', e => { const { i, k } = e.target.dataset; if (k === undefined) return; duel.bets[i] = duel.bets[i] === +k ? null : +k; save(); drawBets(); $('betRows').querySelector(`[data-i="${i}"][data-k="${k}"]`).focus(); });
on('betRows', e => { duel.bets[e.target.dataset.i] = e.target.value === '' ? null : +e.target.value; save(); }, 'change');
on('betsGo', () => { duel.started = true; save(); duelStep(true); });

/* ---------- Duel : tours ----------
   pause : passer par l'écran « au tour de... », au début d'un tour ou à la reprise. */
function duelStep(pause) {
  inDuel = true;
  if (duel.cur >= duel.players.length) return versus();
  const p = me();
  load(p.st);
  if (phase() !== 'result') return pause || !(p.st.answers.length || p.st.caps) ? handOver() : begin(p.st);
  if (duel.fine && p.fine.length < FINE) return pause || !p.fine.length ? handOver(true) : renderFine();
  duel.cur++; save(); duelStep();
}
function handOver(fine) {
  leave(); show('turn');
  const p = me(), done = p.st.answers.length;
  $('turnTitle').textContent = tr(fine ? 'turn.fine' : 'turn.title', { name: p.name });
  $('turnText').textContent = fine ? tr('turn.fineHow', { n: FINE, s: LIMIT }) + (p.fine.length ? blank + tr('turn.fineResume', { i: p.fine.length + 1 }) : '') :
    done ? tr('turn.resume', { i: done + 1 }) : (duel.cur ? tr('turn.done', { name: duel.players[duel.cur - 1].name }) + blank : '') + tr('turn.pass', { name: p.name });
  $('turnList').innerHTML = duel.players.map((q, i) => `<div>${i < duel.cur ? '✓' : i === duel.cur ? '→' : '·'} ${i === duel.cur ? `<strong>${esc(q.name)}</strong>` : esc(q.name)}</div>`).join('');
  popIn($('turnCv'), deco(p.st.seed, '#e3b34d', '#2b3a67', [{ digit: p.av || EMBLEMS[duel.cur] }]));
}
on('turnGo', () => { load(me().st); if (phase() === 'result') renderFine(); else begin(me().st); });
on('turnNew', () => openSetup(again()));

/* ---------- Duel : palmarès ---------- */
const same = (a, b) => a.length === b.length;
/* Un titre différent par joueur, dans cet ordre de priorité. Chaque titre dit ce qui l'a valu. */
function honours(c) {
  const out = new Map(), pace = x => { const m = [...x.p.st.ms || []].sort((a, b) => a - b); return m.length >= 10 ? m[m.length >> 1] / 1000 : 0; };
  const extra = x => x.p.st.answers.length - x.base;
  /* Le joueur encore sans titre qui a la plus grande valeur ; NaN = hors concours. */
  const best = value => c.rows.filter(x => !out.has(x) && !Number.isNaN(value(x))).sort((a, b) => value(b) - value(a))[0];
  const only = (test, value = () => 0) => best(x => test(x) ? value(x) : NaN);
  const give = (x, key, facts) => { if (x) out.set(x, { title: T.stars[key], why: tr('star.' + key, facts(x)) }); };
  if (c.topD.length === 1) give(c.topD[0], 'chameleon', x => ({ p: pct(x.mean) }));
  if (c.topF.length === 1) give(c.topF[0], 'lynx', x => ({ x: num(x.fine.tau) }));
  give(only(pace, x => -pace(x)), 'flash', x => ({ x: num(pace(x), 1) }));
  give(only(x => c.right.includes(x)), 'seer', () => ({}));
  give(only(x => x.score === x.base), 'perfect', x => ({ n: x.base }));
  give(only(x => extra(x) > 3, extra), 'riddle', x => ({ n: extra(x) }));
  give(only(pace, pace), 'steady', x => ({ x: num(pace(x), 1) }));
  give(only(x => x.fine, x => -x.fine.t), 'blue', x => ({ x: num(x.fine.t) }));
  give(only(x => x.fine, x => -x.fine.rg), 'red', x => ({ x: num(x.fine.rg) }));
  for (let x; x = best(q => q.streak);) give(x, 'metronome', () => ({ n: x.streak }));
  return out;
}
let lastX = null;
function versus() {
  leave(); inDuel = true;
  const c = lastX = compare(duel.players, duel.fine), bad = c.rows.filter(x => !x.valid), name = x => x.name;
  /* Pronostic juste : avoir désigné l'un des premiers, ou « personne » s'il n'y a aucun daltonien. */
  c.right = duel.bets && !bad.length ? c.rows.filter((x, i) => duel.bets[i] === null ? false : c.hits.length ? c.topD.includes(c.rows[duel.bets[i]]) : duel.bets[i] === -1) : [];
  show('versus');
  $('xTitle').textContent = !c.hits.length ? T[bad.length === c.rows.length ? 'versus.useless' : 'versus.nobody'] : c.topD.length > 1 ? tr('versus.tie', { names: listed(c.topD.map(name)) }) : tr('versus.most', { name: c.topD[0].name });
  const sub = [];
  if (c.hits.length) sub.push([...c.topD.map(x => tr('versus.line', { name: x.name, x: low(titleOf(x.v)), p: pct(x.mean) })), ...c.sure ? [tr('versus.gap', { name: c.hits[1].name, p: sure(c.sure) })] : []].join(blank));
  if (duel.fine) sub.push(c.topF.length > 1 ? (same(c.topF, c.fin) ? T['versus.fineNobody'] : tr('versus.fineTie', { names: listed(c.topF.map(name)) })) : tr('versus.fineBest', { name: c.topF[0].name, x: num(c.topF[0].fine.tau) }));
  if (duel.bets?.some(b => b !== null) && !bad.length) sub.push(c.right.length ? tr('versus.betRight', { names: listed(c.right.map(name)) }) : T['versus.betWrong']);
  if (bad.length) sub.push(tr('versus.out', { names: listed(bad.map(name)) }));
  $('xSub').innerHTML = sub.map(t => `<p>${esc(t)}</p>`).join('');
  const stars = c.stars = honours(c);
  $('xStars').innerHTML = c.rows.map(x => { const s = stars.get(x); return `<div><span class="dish" style="display:block;margin:auto"><canvas></canvas></span><strong>${s.title}</strong><span>${esc(x.name)}</span><br><span style="font-size:14px">${esc(s.why)}</span></div>`; }).join('');
  [...$('xStars').querySelectorAll('canvas')].forEach((cv, i) => later(() => popIn(cv, deco(50 + i, ['#f0c05a', '#f3b8a6', '#a9c9ef', '#c3dc9a', '#d9c2ea', '#ffd977', '#b9d9d3', '#e6cfae'][i], ['#2b3a67', '#33297a', '#7a2d10', '#1d4470', '#45216b', '#75257f', '#134e4a', '#5b2333'][i], [{ digit: duel.players[i].av || EMBLEMS[i] }])), 120 * i));
  $('xDal').innerHTML = c.dal.map(x => { const i = c.rows.indexOf(x); return `<div class="duo"><div><h3>${esc(x.name)}</h3><span class="small">${titleOf(x.v)}<br>${tr('versus.score', { n: x.score, m: x.base })}</span></div>
    <div>${!x.valid ? `<span class="small">${T['versus.unreliable']}</span>` : `<span class="fig">${pct(x.mean)}</span><div class="deg" style="margin-top:4px">${x.hit ? `<i style="left:${x.v.deg.lo * 100}%;right:${100 - x.v.deg.hi * 100}%"></i>` : ''}<b style="left:${Math.min(99, Math.max(1, x.mean * 100))}%"></b></div>`}</div>
    <div class="row"><button class="slim" data-p="${i}" aria-label="${tr('versus.reportOf', { name: esc(x.name) })}">${T['versus.report']}</button>${x.hit ? `<button class="slim" data-e="${i}" aria-label="${tr('versus.eyesOf', { name: esc(x.name) })}">${T['versus.eyes']}</button>` : ''}</div></div>`; }).join('');
  $('xFineBox').hidden = !duel.fine;
  $('xFine').innerHTML = c.fin.map(x => fineRow(x.name, x.fine)).join('');
}
on('xDal', e => {
  const { p, e: eyes } = e.target.dataset;
  if (p !== undefined) { load(duel.players[p].st); finish(duel.players[p]); }
  else if (eyes !== undefined) lookAs(lastX.rows[eyes].v, lastX.rows[eyes].name);
});
on('toVersus', () => versus());
on('xNew', () => openSetup(DEF()));
on('xAgain', () => startDuel(again()));
on('xCopy', () => copyText('xCopy', [$('xTitle').textContent, ...[...$('xSub').children].map(p => p.textContent), '', ...lastX.dal.map(x => tr('copy.player', { name: x.name, star: lastX.stars.get(x).title, x: titleOf(x.v) }) + (x.hit ? tr('copy.playerDegree', { p: pct(x.mean) }) : '') + comma + `${x.score}/${x.base}` + (x.fine ? tr('copy.playerFine', { x: num(x.fine.tau) }) : '')), '', T['copy.game']].join('\n')));

/* ---------- Démarrage ---------- */
let rz = 0, wide = innerWidth;
addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; clearTimeout(rz); rz = setTimeout(() => { if (!$('home').hidden) drawHome(); if (!$('test').hidden) draw($('plate'), plates[st.answers.length]); }, 150); });
const okSt = x => x && Number.isInteger(x.seed) && Array.isArray(x.answers) ? x : null;
const okDuel = x => x && Array.isArray(x.players) && x.players.length > 1 && x.players.every(p => okSt(p.st) && Array.isArray(p.fine)) ? x : null;
addEventListener('DOMContentLoaded', () => {
  solo = okSt(read(KEY));
  duel = okDuel(read(DKEY));
  duelDirect = true;
  enter(hash());
});

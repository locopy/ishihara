/* Les jeux : Rafale, Face-à-face et le simulateur « Dans ses yeux », avec leurs animations et leurs sons. */

/* ---------- Préférences et records, gardés dans ce navigateur ---------- */
const GKEY = 'ishihara-jeux-v1';
const prefs = { sound: true, fair: null, goal: 5, a: '', b: '', pseudo: '', top: [[], []], ...read(GKEY) };
if (!Array.isArray(prefs.top) || !prefs.top.every(Array.isArray) || prefs.top.length !== 2) prefs.top = [[], []];
const keep = o => write(GKEY, Object.assign(prefs, o));
/* « À égalité » est coché d'office si le test a trouvé une déficience rouge-vert. */
function fairStart() {
  if (prefs.fair !== null || !solo) return !!prefs.fair;
  const ps = replay(solo);
  return solo.answers.length >= ps.length && ['p', 'd', 'rg'].includes(verdict(ps, solo.answers, null).key);
}
const pickOf = (R, a) => a[R() * a.length | 0];
const some = (R, list, n) => shuffle([...list], R).slice(0, n);
const clamp = x => Math.min(1, Math.max(0, x));
/* Réagit dès le contact du doigt, sans attendre qu'il se lève. Au clavier, l'événement « click » a un detail nul. */
const onTap = (id, f) => { on(id, e => { if (!e.button) f(e); }, 'pointerdown'); on(id, e => { if (!e.detail) f(e); }); };

/* ---------- Animations ---------- */
const calm = matchMedia('(prefers-reduced-motion: reduce)'), playing = new WeakMap();
/* Appelle frame(t), t de 0 à 1. Une nouvelle animation sur le même canvas remplace la précédente. */
function animate(cv, ms, frame) {
  const id = {};
  playing.set(cv, id);
  if (calm.matches) return frame(1);
  const t0 = performance.now(), f = now => {
    if (playing.get(cv) !== id || !cv.isConnected) return;
    const t = clamp((now - t0) / ms);
    frame(t);
    if (t < 1) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}
/* Les points gonflent du centre vers le bord. */
const popIn = (cv, p) => animate(cv, 420, t => draw(cv, p, 'n', t < 1 ? (x, y) => 1 - (1 - clamp(t * 1.7 - Math.hypot(x, y) * .7)) ** 3 : null));
/* La figure bat une fois. */
const pulse = (cv, p) => animate(cv, 520, t => draw(cv, p, 'n', t < 1 ? (x, y, fig) => fig === 1 ? 1 + .4 * Math.sin(Math.PI * t) : 1 : null));
/* D'une figure à l'autre, de gauche à droite : seuls bougent les points qui changent de camp. Les deux planches ont la même graine. */
function morph(cv, from, to) {
  const a = paint(from), b = paint(to), moving = new Set(a.filter((d, i) => d[4] !== b[i][4]).map(d => d[0]));
  const at = (x, t) => clamp(t * 2 - (x + 1) / 2);
  animate(cv, 800, t => draw(cv, t < 1 ? { dots: a.map((d, i) => at(d[0], t) < .5 ? d : b[i]) } : to, 'n', t < 1 ? x => moving.has(x) ? Math.abs(1 - 2 * at(x, t)) : 1 : null));
}
/* Pluie de points. */
function party(host, colours) {
  if (calm.matches) return;
  const cv = document.createElement('canvas'), W = cv.width = innerWidth, H = cv.height = innerHeight, g = cv.getContext('2d');
  cv.id = 'party'; cv.setAttribute('aria-hidden', 'true'); host.append(cv);
  const bits = Array.from({ length: 130 }, () => ({ x: Math.random() * W, y: -Math.random() * H * .9, r: 5 + Math.random() * 13, v: .9 + Math.random() * .8, w: Math.random() * 6, c: colours[Math.random() * colours.length | 0] }));
  animate(cv, 3200, t => {
    if (t === 1) return cv.remove();
    g.clearRect(0, 0, W, H);
    for (const b of bits) { g.fillStyle = b.c; g.beginPath(); g.arc(b.x + Math.sin(t * 9 + b.w) * 14, b.y + t * H * 2.1 * b.v, b.r, 0, 7); g.fill(); }
  });
}

/* ---------- Sons : quelques notes de synthèse, aucun fichier ---------- */
let audio = null;
function notes(list, wave = 'triangle', level = .13) {
  if (!prefs.sound) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume().catch(() => { });
    for (const [freq, at, len] of list) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
      o.type = wave; o.frequency.value = freq;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(level, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len + .02);
    }
  } catch { }
}
const chime = {
  good: () => notes([[659, 0, .14], [988, .08, .22]]), bad: () => notes([[185, 0, .16], [139, .11, .28]], 'square', .05), tick: () => notes([[523, 0, .09]]), start: () => notes([[784, 0, .2]]),
  bonus: () => notes([[659, 0, .12], [831, .08, .12], [988, .16, .12], [1319, .24, .3]]), end: () => notes([[523, 0, .18], [659, .14, .18], [784, .28, .18], [1047, .42, .5]])
};

/* ---------- Rafale ----------
   Chaque mini-jeu rend { ask, right, told? } et de quoi l'afficher : plate + choices, plate + aim, tiles ou swatch + dots.
   c : contraste en multiples du seuil normal, n : numéro de manche. */
const CELLS = Array.from({ length: 9 }, (_, i) => [(i % 3 - 1) * .47, ((i / 3 | 0) - 1) * .47]);     // numérotées comme les touches 1 à 9
const evenLight = (l, Y) => { const k = Y / lum(l); return l.map(x => x * k); };
/* Couleurs à clarté égale, espacées de `amp` sur un axe : hue(k) est à k pas du fond G. */
const hues = (G, ax, amp) => { const [F, B] = pair(G, ax, amp), Y = lum(G); return k => css(evenLight(G.map((x, i) => x * (F[i] / B[i]) ** k), Y)); };
const GAMES = {
  what(R, ax, c) {
    const shapes = R() < .6, four = some(R, shapes ? FORMS : DIGITS, 4), right = R() * 4 | 0, it = four[right];
    return { ask: shapes ? 'Quelle forme se cache ici ?' : 'Quel chiffre se cache ici ?', plate: gamePlate(R, ax, c, [{ digit: it }]), choices: four, right, told: `c’était ${shapes ? SHAPES[it].the : 'le ' + it}` };
  },
  where(R, ax, c, n) {
    const [it, other] = some(R, 'abcdegh', 2), right = R() * 9 | 0, [x, y] = CELLS[right], at = (cell, s) => [...cell, s, (R() - .5) * .5];
    const parts = [{ digit: it, at: at(CELLS[right], .27) }];
    if (n >= 8) parts.push({ lure: true, digit: other, at: at(pickOf(R, CELLS.filter(q => Math.hypot(q[0] - x, q[1] - y) > .6)), .27) });
    return { ask: `Touchez ${SHAPES[it].the}`, plate: gamePlate(R, ax, c * 1.15, parts), aim: true, right };
  },
  count(R, ax, c) {
    const it = pickOf(R, 'abcdefghij'), right = R() * 4 | 0;
    return { ask: `Combien ${SHAPES[it].many} ?`, plate: gamePlate(R, ax, c * 1.15, some(R, CELLS, right + 2).map(q => ({ digit: it, at: [...q, .195, 0] }))), choices: [...'2345'], right, told: `il y en avait ${right + 2}` };
  },
  odd(R, ax, c, n) {
    const size = n < 10 ? 3 : 4, right = R() * size * size | 0, G = fromRgb(pickOf(R, GROUND)), hue = hues(G, ax, Math.max(.0025, c * .45 * UNIT[ax])), sg = R() < .5 ? 1 : -1;
    return { ask: 'Quelle case est différente ?', size, tiles: Array.from({ length: size * size }, (_, i) => hue(i === right ? sg : 0)), right };
  },
  twin(R, ax, c) {
    const G = fromRgb(pickOf(R, GROUND)), hue = hues(G, ax, Math.min(ax === 't' ? .028 : .014, c * .5 * UNIT[ax])), order = shuffle([0, 1, 2, 3], R), it = R() * 4 | 0;
    return { ask: 'Quelle pastille est identique ?', swatch: hue(0), dots: order.map(k => hue(k - it)), right: order.indexOf(it) };
  }
};
let run = null;
const board = (fair, mark) => {
  const l = prefs.top[+fair];
  return l.length ? `<h2>${fair ? 'Records en bleu-jaune' : 'Records'}</h2><table class="records">${l.map((r, i) => `<tr${r === mark ? ' class="new"' : ''}><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.pts} points</td></tr>`).join('')}</table>` : '';
};
function openRafale() {
  leave();
  $('rFair').checked = fairStart(); $('rSnd').checked = prefs.sound;
  $('rTable').innerHTML = board($('rFair').checked);
  show('rafale');
}
on('rFair', () => { keep({ fair: $('rFair').checked }); $('rTable').innerHTML = board(prefs.fair); }, 'change');
for (const id of ['rSnd', 'fSnd']) on(id, () => { keep({ sound: $(id).checked }); chime.good(); }, 'change');
on('rGo', () => startRun());
on('eAgain', () => startRun());
on('rQuit', () => openRafale());
function startRun() {
  run = { R: rng(newSeed()), n: 0, lives: 3, pts: 0, streak: 0, best: 0, rg: 0, bag: [], fair: $('rFair').checked };
  chime.start(); show('rafalePlay'); nextRound();
}
function drawHud() {
  $('rLives').innerHTML = [0, 1, 2].map(i => icon('e', i < run.lives ? 'ic' : 'ic off')).join('');
  $('rLives').setAttribute('aria-label', plural(run.lives, 'vie'));
  $('rPts').textContent = run.pts;
}
function nextRound() {
  const { R } = run, n = run.n++, c = 1.4 + 14.6 * .9 ** n, ax = pickOf(R, run.fair ? ['t'] : ['rg', 'rg', 'p', 'd', 't']);
  if (!run.bag.length) { run.bag = shuffle(Object.keys(GAMES), R); if (run.bag.at(-1) === run.q?.kind) run.bag.reverse(); }
  const kind = run.bag.pop(), q = run.q = { kind, ax, c, ...GAMES[kind](R, ax, c, n) };
  $('rAsk').textContent = q.ask;
  $('rBoard').className = 'board' + (q.tiles ? ' flat' : '') + (q.aim ? ' aim' : '');
  $('rBoard').innerHTML = q.plate ? '<canvas role="img" aria-label="Planche de points colorés"></canvas>' : q.swatch ? `<div class="swatch" style="background:${q.swatch}"></div>` :
    `<div class="grid9" style="grid-template-columns:repeat(${q.size},minmax(0,1fr))">${q.tiles.map((t, k) => `<button data-k="${k}" aria-label="Case ${k + 1}" style="background:${t}"></button>`).join('')}</div>`;
  $('rPick').innerHTML = q.choices ? q.choices.map((x, k) => `<button data-k="${k}" aria-label="${say(x)}">${token(x)}</button>`).join('') :
    q.dots ? q.dots.map((t, k) => `<button data-k="${k}" aria-label="Pastille ${k + 1}"><span class="dot" style="background:${t}"></span></button>`).join('') :
      q.aim ? '<p>Touchez la planche là où se cache la forme<span class="byKeys">, ou tapez 1 à 9 selon la zone</span>.</p>' : '';
  if (q.plate) popIn($('rBoard').firstChild, q.plate);
  drawHud();
  run.open = true;
  countdown(Math.max(4, 10 - .25 * n), part => { run.part = part; $('rTime').style.width = part * 100 + '%'; }, () => tap(-1));
}
function tap(k) {
  if (!run?.open || $('rafalePlay').hidden) return;
  run.open = false; stopClock();
  const { q } = run, ok = k === q.right, cv = $('rBoard').querySelector('canvas');
  let text;
  if (ok) {
    const won = 10 + Math.round(10 * run.part);
    run.pts += won; run.best = Math.max(run.best, ++run.streak); text = `+${won}`;
    if (run.streak % 5) chime.good();
    else { chime.bonus(); if (run.lives < 3) { run.lives++; text += ' et une vie'; } else { run.pts += 25; text += `, série de ${run.streak} : +25`; } }
    if (cv) pulse(cv, q.plate);
  } else {
    run.lives--; run.streak = 0; chime.bad();
    if (q.ax !== 't' && q.c >= 5) run.rg++;
    text = (k < 0 ? 'Trop tard' : 'Raté') + (q.told ? ` : ${q.told}` : '');
    if (cv) { playing.delete(cv); draw(cv, q.plate, 'x'); }
  }
  if (!q.aim) (q.tiles ? $('rBoard') : $('rPick')).querySelector(`[data-k="${q.right}"]`).classList.add('good');
  $('rBoard').insertAdjacentHTML('beforeend', `<p class="flash">${text}</p>`);
  drawHud();
  later(run.lives ? nextRound : endRun, ok ? 750 : 1800);
}
onTap('rPick', e => { const b = e.target.closest('[data-k]'); if (b) tap(+b.dataset.k); });
onTap('rBoard', e => {
  const b = e.target.closest('[data-k]');
  if (b) return tap(+b.dataset.k);
  if (!run?.q.aim || e.target.tagName !== 'CANVAS') return;
  const r = e.target.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, far = CELLS.map(q => Math.hypot(q[0] - x, q[1] - y)), low = Math.min(...far);
  tap(low < .4 ? far.indexOf(low) : 9);
});
addEventListener('keydown', e => { if (!$('rafalePlay').hidden && !typing(e) && !e.repeat && /^[1-9]$/.test(e.key)) { const q = run.q, k = e.key - 1; if (q.aim || k < (q.tiles || q.choices || q.dots).length) tap(k); } });
let record = null;
function endRun() {
  const list = prefs.top[+run.fair], first = !list.length, enters = run.pts > 0 && (list.length < 5 || run.pts > list.at(-1).pts);
  record = null;
  if (enters) { record = { name: prefs.pseudo || 'Sans nom', pts: run.pts }; list.push(record); list.sort((a, b) => b.pts - a.pts); list.length = Math.min(5, list.length); keep({}); }
  show('rafaleEnd');
  const best = record && list[0] === record && !first, doubt = run.rg >= 2 && !run.fair;
  $('eTitle').textContent = best ? 'Nouveau record' : 'Partie terminée';
  $('ePts').textContent = run.pts; $('eRounds').textContent = plural(run.n, 'manche');
  $('eNote').textContent = doubt ? `${run.rg} manches rouge-vert vous ont échappé alors que leurs couleurs étaient bien marquées. Le test complet dira si cela vient de votre vision ou de la vitesse du jeu.` : run.best > 1 ? `Meilleure série : ${run.best} réussites d’affilée.` : '';
  $('eTest').hidden = !doubt; $('eTest').textContent = solo?.answers.length ? 'Voir mon bilan' : 'Passer le test complet';
  $('eSave').hidden = !record; $('eName').value = prefs.pseudo;
  $('eTable').innerHTML = board(run.fair, record);
  if (best) { party($('rafaleEnd'), ['#161616', '#fff', '#f08a4b', '#2f6fc0']); chime.end(); }
}
const sign = () => { record.name = prefs.pseudo || 'Sans nom'; keep({}); $('eTable').innerHTML = board(run.fair, record); $('eSave').hidden = true; $('eAgain').focus(); };
on('eOk', sign);
on('eName', e => { if (e.key === 'Enter') { e.preventDefault(); sign(); } }, 'keydown');
on('eTest', () => go('test'));

/* ---------- Face-à-face ----------
   La planche part d'un contraste invisible et se colore en huit secondes : l'œil le plus fin la voit donc le premier. */
const CODES = [['KeyQ', 'KeyW', 'KeyA', 'KeyS'], ['KeyO', 'KeyP', 'KeyL', 'Semicolon']], PEAK = 14, RISE = 8, STOP = 11;
let caps2 = [[...'AZQS'], [...'OPLM']], match = null;
function openFace() {
  leave();
  $('fA').value = prefs.a; $('fB').value = prefs.b; $(prefs.goal === 10 ? 'g10' : 'g5').checked = true;
  $('fA').placeholder = 'Orange'; $('fB').placeholder = 'Bleu';
  $('fFair').checked = fairStart(); $('fSnd').checked = prefs.sound;
  try {                                                                        // le nom des touches selon le clavier, quand le navigateur le donne
    navigator.keyboard?.getLayoutMap?.().then(m => { caps2 = CODES.map((l, i) => l.map((k, j) => m.get(k)?.toUpperCase() || caps2[i][j])); $('kA').textContent = caps2[0].join(' '); $('kB').textContent = caps2[1].join(' '); }).catch(() => { });
  } catch { }
  show('face');
}
for (const [id, k] of [['fA', 'a'], ['fB', 'b'], ['eName', 'pseudo']]) on(id, () => keep({ [k]: $(id).value.trim() }), 'input');
on('fGo', () => { keep({ goal: $('g10').checked ? 10 : 5 }); if ($('fFair').checked !== fairStart()) keep({ fair: $('fFair').checked }); startMatch(); });
on('wAgain', () => startMatch());
on('wSet', () => openFace());
on('fStop', () => openFace());
const muteLabel = () => $('fMute').textContent = prefs.sound ? 'Couper le son' : 'Activer le son';
on('fMute', () => { keep({ sound: !prefs.sound }); muteLabel(); });
muteLabel();
function startMatch() {
  leave();
  match = { R: rng(newSeed()), n: 0, pts: [0, 0], inv: [0, 0], out: [false, false], open: false, goal: prefs.goal, fair: $('fFair').checked, names: [prefs.a || 'Orange', prefs.b || 'Bleu'] };
  muteLabel(); show('facePlay'); faceRound();
}
const sideOf = i => $(i ? 'sideB' : 'sideA');
const tell = (i, text) => sideOf(i).querySelector('.note').textContent = text;
function drawSide(i) {
  const m = match;
  sideOf(i).className = `side ${'ab'[i]}`;
  sideOf(i).innerHTML = `<div class="who"><div>${esc(m.names[i])}</div><div class="pips" role="img" aria-label="${plural(Math.min(m.pts[i], m.goal), 'point')} sur ${m.goal}">${Array.from({ length: m.goal }, (_, k) => `<i class="${k < m.pts[i] ? 'on' : ''}"></i>`).join('')}</div></div>
    <div class="keys">${m.four.map((c, k) => `<button data-k="${k}" aria-label="${SHAPES[c].name}">${icon(c)}<kbd>${caps2[i][k]}</kbd></button>`).join('')}</div><p class="note" aria-live="polite"></p>`;
}
/* La planche p à la fraction s de son contraste. */
function fade(p, s) {
  const camo = p.kind === 'camo', k = camo ? [Math.exp(p.shift * (1 - s)), Math.exp(p.shift * (s - 1))] : p.B.map((b, i) => (b / p.parts[0].F[i]) ** (1 - s));
  return { dots: paint(p).map(d => camo ? [d[0], d[1], d[2], [d[3][0], d[3][1], d[3][2] * k[d[4]]], d[4]] : d[4] ? [d[0], d[1], d[2], d[3].map((x, i) => x * k[i]), 1] : d) };
}
function faceRound() {
  const m = match, { R } = m, cv = $('fPlate');
  m.n++; m.out = [false, false]; m.open = false; m.flip = !m.fair && m.n % 5 === 0;
  m.four = some(R, FORMS, 4); m.it = pickOf(R, m.four);
  /* Téléphone à plat : la figure est couchée, ni à l'endroit ni à l'envers pour aucun des deux joueurs. */
  const turned = matchMedia('(orientation: portrait)').matches ? (R() < .5 ? 1 : -1) * Math.PI / 2 : 0, parts = [{ digit: m.it, at: [0, 0, .62, turned + (R() - .5) * .4] }];
  m.plate = m.flip ? camoPlate(R, parts, .5) : gamePlate(R, pickOf(R, m.fair ? ['t'] : ['rg', 'p', 'd', 't']), PEAK, parts);
  drawSide(0); drawSide(1);
  playing.delete(cv); draw(cv, { dots: [] });
  $('fMsg').hidden = false; $('fMsg').className = 'flash';
  if (m.flip) { $('fMsg').textContent = '2 points'; tell(0, 'Planche inversée'); tell(1, 'Planche inversée'); }
  const launch = () => {
    $('fMsg').hidden = true; m.open = true; chime.start();
    let shown = -1;
    countdown(STOP, (_, left) => { const t = Math.min(1, (STOP - left) / RISE), step = Math.floor(t * 90); if (step > shown) { shown = step; draw(cv, fade(m.plate, PEAK ** (t - 1))); } }, () => settle(-1));
  };
  if (m.n > 1) { if (!m.flip) $('fMsg').hidden = true; return later(launch, (m.flip ? 1500 : 500) + R() * 700); }
  const count = k => { if (!k) return launch(); $('fMsg').className = 'flash count'; $('fMsg').textContent = k; chime.tick(); later(() => count(k - 1), 750); };
  count(3);
}
function buzz(i, k) {
  const m = match;
  if (!m?.open || m.out[i] || $('facePlay').hidden) return;
  if (m.four[k] === m.it) return settle(i);
  m.out[i] = true; sideOf(i).classList.add('out'); tell(i, 'Raté, à la prochaine'); chime.bad();
  if (m.out[1 - i]) settle(-1);
}
/* Fin de manche. i : gagnant, ou -1 si personne n'a trouvé. */
function settle(i) {
  const m = match, cv = $('fPlate'), was = `C’était ${SHAPES[m.it].the}`;
  m.open = false; stopClock();
  if (i < 0) { draw(cv, m.plate, 'x'); tell(0, was); tell(1, was); if (!m.out[0] || !m.out[1]) chime.bad(); }
  else {
    const won = m.flip ? 2 : 1;
    m.pts[i] += won; if (m.flip) m.inv[i]++;
    drawSide(i); sideOf(1 - i).classList.add('out');
    tell(i, `+${won}`); tell(1 - i, was); chime.good();
    pulse(cv, m.plate);
  }
  for (const s of [0, 1]) sideOf(s).querySelectorAll('.keys button')[m.four.indexOf(m.it)].classList.add('good');
  later(Math.max(...m.pts) >= m.goal ? endMatch : faceRound, i < 0 ? 2100 : 1500);
}
for (const i of [0, 1]) onTap(i ? 'sideB' : 'sideA', e => { const b = e.target.closest('[data-k]'); if (b) buzz(i, +b.dataset.k); });
addEventListener('keydown', e => {
  if ($('facePlay').hidden || typing(e) || e.repeat) return;
  CODES.forEach((l, i) => { const k = l.indexOf(e.code); if (k >= 0) { e.preventDefault(); buzz(i, k); } });
});
function endMatch() {
  const m = match, w = m.pts[1] > m.pts[0] ? 1 : 0;
  show('faceEnd');
  $('faceEnd').style.background = `var(--${w ? 'cool' : 'hot'})`;
  $('wTitle').textContent = `${m.names[w]} gagne`;
  $('wText').textContent = `${m.pts[w]} à ${m.pts[1 - w]} en ${plural(m.n, 'manche')}.` + (m.inv[0] + m.inv[1] ? ` Planches inversées : ${m.names[0]} ${m.inv[0]}, ${m.names[1]} ${m.inv[1]}.` : '');
  party($('faceEnd'), ['#161616', '#fff', '#ffd24d', w ? '#2a5fa8' : '#a5401a']); chime.end();
}

/* ---------- Dans ses yeux ----------
   Des scènes dessinées par le code, ou une photo de l'utilisateur, qui ne quitte pas la page. */
const W = 900, H = 600;
const blob = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const box = (g, x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); };
const label = (g, text, x, y, size, c, align = 'center') => { g.fillStyle = c; g.font = `700 ${size}px "Zen Maru Gothic", system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(text, x, y); };
const plateScene = p => g => { box(g, 0, 0, W, H, 0, '#fff'); for (const [x, y, r, l] of paint(p)) blob(g, W / 2 + x * 285, H / 2 + y * 285, r * 285, css(l)); };
const SCENES = {
  marche: {
    name: 'Marché', p: 'Les rouges s’assombrissent, ce qui est propre au type protan. Les oranges rejoignent les citrons verts, et les prunes les myrtilles.',
    d: 'Tomates mûres ou vertes, pommes rouges ou vertes : les teintes se rejoignent. Les oranges ressemblent aux citrons verts, et les prunes aux myrtilles.',
    t: 'Les oranges deviennent roses, les citrons verts gris, et les myrtilles tirent vers le vert. Le rouge reste rouge.',
    paint(g, R) {
      box(g, 0, 0, W, H, 0, '#f6ead6');
      const fruit = (x, y, r, c) => { blob(g, x, y, r, c); g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); blob(g, x - r * .16, y - r * .2, r * 1.02, '#ffffff1f'); g.restore(); blob(g, x - r * .34, y - r * .4, r * .17, '#ffffff8c'); };
      [['Tomates', ['#cf3b25', '#8d9a35']], ['Oranges', ['#ee8a24', '#e97d1c']], ['Citrons verts', ['#a3bf3b', '#93b233']], ['Pommes', ['#b9423a', '#93a044']], ['Prunes', ['#6d3f86', '#7a4592']], ['Myrtilles', ['#4250a0', '#38478f']]].forEach(([name, colours], i) => {
        const x = 34 + i % 3 * 284, y = 178 + (i / 3 | 0) * 214, small = i === 5, r = small ? 14 : 27, cols = small ? 10 : 5;
        box(g, x, y + 8, 264, 158, 12, '#8f6237');
        for (let row = 0; row < (small ? 7 : 4); row++) for (let k = 0; k < cols - row % 2; k++) fruit(x + 132 + (k - (cols - row % 2 - 1) / 2) * r * 1.8 + (R() - .5) * 4, y + 12 + row * r * 1.12, r * (.94 + R() * .12), pickOf(R, colours));
        for (const h of [104, 138]) box(g, x - 4, y + h, 272, 30, 7, h > 110 ? '#b98550' : '#c79560');
        box(g, x + 47, y + 106, 170, 42, 10, '#fffaf0'); label(g, name, x + 132, y + 128, 24, '#2b2118');
      });
      for (let i = 0; i < 10; i++) { const c = i % 2 ? '#fffaf0' : '#b8443a'; box(g, i * 90, 0, 90, 92, 0, c); blob(g, i * 90 + 45, 92, 45, c); }
    }
  },
  prairie: {
    name: 'Prairie', p: 'Les coquelicots deviennent des taches sombres : pour un œil protan, le rouge perd une grande partie de sa luminosité.', d: 'Les coquelicots disparaissent presque dans l’herbe, et l’arbre rouge se fond parmi les verts.',
    t: 'L’herbe devient grise et les fleurs jaunes rosissent. Le ciel et les coquelicots changent peu.',
    paint(g, R) {
      const s = g.createLinearGradient(0, 0, 0, 260); s.addColorStop(0, '#a9d3ec'); s.addColorStop(1, '#e8f3f2');
      g.fillStyle = s; g.fillRect(0, 0, W, 280);
      blob(g, 730, 86, 44, '#fff3c4');
      for (const [x, y, r] of [[170, 96, 30], [208, 82, 40], [252, 98, 30], [500, 60, 20], [528, 50, 28], [558, 62, 20]]) blob(g, x, y, r, '#fffffd');
      blob(g, 180, 620, 420, '#a8bd76'); blob(g, 700, 760, 560, '#94b063');
      for (const [x, r, c] of [[70, 40, '#5f8a40'], [138, 52, '#6d9648'], [226, 44, '#5f8a40'], [612, 40, '#6d9648'], [690, 58, '#b8573b'], [778, 46, '#5f8a40'], [850, 54, '#6d9648']]) { box(g, x - 5, 236, 10, 50, 3, '#6b4a2e'); blob(g, x, 222, r, c); blob(g, x - r * .5, 238, r * .6, c); blob(g, x + r * .55, 236, r * .62, c); }
      g.fillStyle = '#659437'; g.fillRect(0, 272, W, 330);
      const deep = t => 276 + t * t * 330;
      for (let i = 0; i < 1500; i++) { const t = Math.sqrt(i / 1500); blob(g, R() * W, deep(t), 3 + t * 11, pickOf(R, ['#6b9a3a', '#5f8c33', '#73a240', '#588530'])); }
      for (let i = 0; i < 330; i++) {
        const t = Math.sqrt((i + 6) / 336), x = R() * W, y = deep(t), r = 2.5 + t * 13, k = R();
        if (k < .74) { const c = pickOf(R, ['#de4a30', '#d2452c', '#e6553a']); for (const a of [0, 2.1, 4.2]) blob(g, x + Math.cos(a) * r * .45, y + Math.sin(a) * r * .38, r * .72, c); blob(g, x, y, r * .26, '#33201c'); }
        else if (k < .87) { for (const a of [0, 1.26, 2.51, 3.77, 5.03]) blob(g, x + Math.cos(a) * r * .42, y + Math.sin(a) * r * .42, r * .34, '#fffef6'); blob(g, x, y, r * .28, '#efc22f'); }
        else for (const a of [0, 1.57, 3.14, 4.71]) blob(g, x + Math.cos(a) * r * .32, y + Math.sin(a) * r * .32, r * .36, '#f0cf3f');
      }
    }
  },
  metro: {
    name: 'Plan de métro', rg: 'Les lignes 1, 3 et 5 se ressemblent, la 2 et la 6 aussi. Sans les numéros, le plan devient difficile à suivre.', t: 'La ligne 2 ressemble à la 3, la 4 à la 6, et le jaune de la 7 vire au rose.',
    paint(g) {
      box(g, 0, 0, W, H, 0, '#fbfaf5');
      g.lineWidth = 15; g.lineCap = g.lineJoin = 'round';
      const LINES = [['#c43a2f', [[70, 130], [250, 130], [420, 300], [640, 300], [830, 490]]], ['#6a55b0', [[70, 480], [240, 480], [420, 300], [540, 180], [830, 180]]], ['#5d8a3a', [[190, 45], [190, 340], [320, 470], [600, 470], [670, 540], [830, 540]]],
        ['#2b8f8a', [[70, 380], [340, 380], [500, 540]]], ['#8c5e34', [[70, 220], [280, 220], [390, 110], [830, 110]]], ['#3a6fc4', [[560, 555], [560, 45]]], ['#e8bd2e', [[830, 380], [720, 270], [720, 45]]]];
      for (const [c, l] of LINES) { g.strokeStyle = c; g.beginPath(); l.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      LINES.forEach(([c, l], n) => {
        for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], [x, y] = l[i], k = Math.max(1, Math.round(Math.hypot(x - a, y - b) / 82)); for (let j = 1; j <= k; j++) if (i < l.length - 1 || j < k) { const u = a + (x - a) * j / k, v = b + (y - b) * j / k; blob(g, u, v, 10, '#2a2a2a'); blob(g, u, v, 6.5, '#fff'); } }
        for (const [x, y] of [l[0], l.at(-1)]) { blob(g, x, y, 23, c); label(g, n + 1, x, y + 1, 26, n === 6 ? '#1c1c1c' : '#fff'); }
      });
    }
  },
  planche: { name: 'Planche classique', rg: 'La figure disparaît : c’est ainsi que le test repère une déficience rouge-vert.', t: 'La figure reste visible : cette planche ne teste que le rouge et le vert.', paint: plateScene(gamePlate(rng(5), 'rg', 16, [{ digit: 'h' }])) },
  camo: { name: 'Planche inversée', rg: 'Les points roses et verts brouillent la figure pour une vision normale. Privé de cette différence, l’œil daltonien la voit mieux.', t: 'La figure ne tient qu’à une nuance de bleu : elle disparaît ici.', paint: plateScene(camoPlate(rng(8), [{ digit: 'd' }], .24)) }
};
const KINDS = { p: 'Protan (rouge)', d: 'Deutan (vert)', t: 'Tritan (bleu)' };
const eye = { scene: 'marche', type: 'd', deg: 1, back: '' };
let photo = null;
$('yScenes').innerHTML = Object.keys(SCENES).map(k => `<button data-k="${k}">${SCENES[k].name}</button>`).join('') + '<label class="btn">Choisir une photo<input type="file" id="yFile" accept="image/*"></label>';
$('yTypes').innerHTML = Object.keys(KINDS).map(k => `<button data-k="${k}">${KINDS[k]}</button>`).join('');
function openEyes() {
  const who = eyesFor;
  eyesFor = null;
  if (who) Object.assign(eye, { type: who.type, deg: Math.max(.05, Math.round(who.deg * 20) / 20) });
  eye.back = who?.back || '';
  $('yTitle').textContent = !who ? 'Dans ses yeux' : who.name ? `Dans les yeux de ${who.name}` : 'Ce que vous voyez';
  $('yDeg').value = eye.deg * 100; $('yCut').value = 50; $('viewer').style.setProperty('--cut', '50%');
  show('eyes'); setScene(eye.scene);
  document.fonts?.load('700 24px "Zen Maru Gothic"').then(() => { if (!$('eyes').hidden) setScene(eye.scene); }).catch(() => { });
}
function setScene(k) {
  const a = $('eA'), s = SCENES[k], z = Math.min(1600, Math.max(W, $('viewer').clientWidth * (devicePixelRatio || 1))) / W;
  eye.scene = k;
  a.width = s ? W * z : photo.width; a.height = s ? H * z : photo.height;
  const g = a.getContext('2d', { willReadFrequently: true });
  if (s) { g.scale(z, z); s.paint(g, rng(21)); } else g.drawImage(photo, 0, 0);
  $('viewer').style.aspectRatio = a.width + '/' + a.height;
  $('viewer').style.maxWidth = `calc(64vh * ${a.width / a.height})`;
  for (const b of $('yScenes').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.k === k);
  drawEyes();
}
function drawEyes() {
  const a = $('eA'), b = $('eB'), s = SCENES[eye.scene], shown = eye.scene === 'photo' ? 'votre photo' : s.name.toLowerCase();
  b.width = a.width; b.height = a.height;
  b.getContext('2d').putImageData(simulateImage(a.getContext('2d').getImageData(0, 0, a.width, a.height), eye.type, eye.deg ? lossOf(eye.deg) : 0), 0, 0);
  a.setAttribute('aria-label', `Vision normale : ${shown}`); b.setAttribute('aria-label', `Vision simulée : ${shown}`);
  $('yTag').textContent = `${KINDS[eye.type].split(' ')[0]}, ${pct(eye.deg)}`; $('yOut').textContent = pct(eye.deg);
  $('yNote').textContent = !s ? 'Repérez ce qui change : les rouges, les verts, les roses et les violets sont les plus touchés par un daltonisme rouge-vert.' : eye.deg < .35 ? 'À ce degré, la différence reste discrète : surtout les teintes pâles sont touchées.' : s[eye.type] || s.rg;
  for (const c of $('yTypes').children) c.setAttribute('aria-pressed', c.dataset.k === eye.type);
}
on('yCut', () => $('viewer').style.setProperty('--cut', $('yCut').value + '%'), 'input');
on('yScenes', e => { if (e.target.dataset.k) setScene(e.target.dataset.k); });
on('yTypes', e => { if (e.target.dataset.k) { eye.type = e.target.dataset.k; drawEyes(); } });
let drawing = 0;
on('yDeg', () => { eye.deg = $('yDeg').value / 100; cancelAnimationFrame(drawing); drawing = requestAnimationFrame(drawEyes); }, 'input');
on('yFile', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
    photo = cv; setScene('photo');
  } catch { $('yNote').textContent = 'Cette image n’a pas pu être ouverte. Essayez avec un fichier JPEG ou PNG.'; }
  e.target.value = '';
}, 'change');
on('yBack', () => go(eye.back));

Object.assign(VIEWS, { rafale: openRafale, 'face-a-face': openFace, yeux: openEyes });

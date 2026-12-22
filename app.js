/* Interface du test individuel et du duel : navigation, planches, pastilles, finesse, bilan, palmarès. */

/* ---------- Outils ---------- */
const $ = id => document.getElementById(id);
const on = (id, f, event = 'click') => $(id).addEventListener(event, f);
const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const pct = x => Math.round(x * 100) + '\u00a0%';
const num = (x, n = 2) => x.toFixed(n).replace('.', ',');
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const listed = a => new Intl.ListFormat('fr').format(a);
const icon = (c, cls = 'ic') => `<svg class="${cls}" viewBox="-108 -108 216 216" aria-hidden="true"><path d="${SHAPES[c].path}"/></svg>`;
const token = c => isShape(c) ? icon(c) : c;                                   // chiffre ou dessin de la forme
const say = s => isShape(s[0]) ? [...s].map(c => SHAPES[c].name).join(' + ') : s;   // la même chose en toutes lettres
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { } };
async function copyText(id, text) {
  const b = $(id);
  b.dataset.label ??= b.textContent;
  try { await navigator.clipboard.writeText(text); b.textContent = 'Copié'; } catch { b.textContent = 'Copie refusée par le navigateur'; }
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
   Chaque partie du site a son adresse (#test, #duel, #rafale...) : le bouton « retour » ramène à l'accueil au lieu de quitter le site. */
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
const enter = v => { view = v; leave(); (VIEWS[v] || home)(); };
const go = v => { if (hash() !== v) location.hash = v; enter(v); };
addEventListener('hashchange', () => { if (hash() !== view) enter(hash()); });
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

/* ---------- État ----------
   st : passage affiché. solo : test individuel. duel : { players: [{ name, av, st, fine }], cur, ... }.
   Un passage se résume à sa graine et à ses réponses ; les planches se reconstruisent. */
const KEY = 'ishihara-v1', DKEY = 'ishihara-duel-v1';
const NAMES = { n: 'Vision normale', p: 'Protan (rouge)', d: 'Deutan (vert)', t: 'Tritan (bleu)', g: 'Autre / général' };
let st = null, plates = [], entry = '', shownAt = -1, shownTime = 0;
let duel = null, inDuel = false, solo = null, last = null;
let eyesFor = null;                                                            // { type, deg, name } à montrer dans « Dans ses yeux »
const me = () => duel.players[duel.cur];
const save = () => { if (inDuel) write(DKEY, duel); else { solo = st; write(KEY, st); } };
const load = state => { st = state; if (!st.v && st.answers.length < BASE) st.v = 2; plates = replay(st); };
const phase = () => st.answers.length < plates.length ? 'test' : st.v && !st.quick && !st.caps?.done ? 'sort' : 'result';
const score = () => st.answers.slice(0, plates.base).filter((a, j) => outcome(plates[j], a)).length;
const probs = pr => Object.keys(NAMES).map(k => `<div class="prob"><span>${NAMES[k]}</span><div class="bar"><i style="width:${(pr[k] * 100).toFixed(1)}%"></i></div><b>${pct(pr[k])}</b></div>`).join('');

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
  if (busy) $('duelResume').textContent = `En cours : ${me().name}`;
  const begun = solo?.answers.length > 0, start = $('start'), resume = $('resume');
  let f = 'result';
  if (begun) { load(solo); f = phase(); }
  const midway = begun && f !== 'result';
  resume.hidden = !begun;
  resume.textContent = f === 'result' ? 'Revoir mon dernier bilan' : f === 'sort' ? 'Reprendre au rangement' : solo.answers.length < plates.base ? `Reprendre à la planche ${solo.answers.length + 1}` : 'Reprendre l’affinage';
  start.textContent = midway ? 'Recommencer à zéro' : begun ? 'Refaire le test' : 'Commencer le test';
  resume.className = midway ? 'go' : ''; start.className = midway ? '' : 'go';
  start.parentNode[midway ? 'prepend' : 'append'](resume);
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
  if (warn) { load(solo); $('readyWarn').textContent = phase() === 'result' ? 'Votre dernier bilan sera remplacé par le nouveau.' : 'Votre test en cours sera remplacé par le nouveau.'; }
  show('ready');
}
on('readyGo', () => begin({ v: 2, seed: newSeed(), set: $('setShapes').checked ? 'shapes' : 'digits', age: +$('age').value, answers: [], ms: [], time: $('optTime').checked, live: $('optLive').checked }));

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
  $('ask').textContent = shapes ? 'Quelle forme voyez-vous ?' : 'Quel nombre voyez-vous ?';
  $('none').textContent = shapes ? 'Je ne vois aucune forme' : 'Je ne vois aucun nombre';
  $('padNote').innerHTML = shapes ? 'Une ou deux formes par planche, dans n’importe quel ordre. Si vous n’en distinguez qu’une sur deux, touchez seulement celle-là.<span class="byKeys"> Au clavier : 1 à 9 puis 0 dans l’ordre des boutons, Entrée pour valider, N pour «&nbsp;aucune&nbsp;».</span>' :
    'Un ou deux chiffres. Si vous n’en distinguez qu’un sur deux, tapez seulement celui-là.<span class="byKeys"> Au clavier : chiffres, Entrée pour valider, N pour «&nbsp;aucun&nbsp;».</span>';
}
function render() {
  const i = st.answers.length, { base, extra, set } = plates, x = i - base;
  drawPad(set);
  $('count').textContent = (inDuel ? me().name + ' · ' : '') + (x < 0 ? `Planche ${i + 1} sur ${base}` : `Planche d’affinage ${x + 1} (${extra} au maximum)`);
  $('prog').style.width = (x < 0 ? i / base : x / extra) * 100 + '%';
  if (shownAt !== i) {
    shownAt = i; shownTime = Date.now();
    $('plate').setAttribute('aria-label', `Planche ${i + 1}, points colorés`);
    draw($('plate'), plates[i]);
    leave(); $('cover').hidden = true;
    if (st.time) later(() => $('cover').hidden = false, 5000);
  }
  $('entry').innerHTML = [...entry].map(token).join('') || (set === 'shapes' ? 'Touchez votre réponse' : 'Tapez votre réponse');
  if (entry) $('entry').setAttribute('aria-label', say(entry)); else $('entry').removeAttribute('aria-label');
  $('entry').className = entry ? '' : 'empty';
  $('ok').disabled = $('erase').disabled = !entry;
  $('back').hidden = !!st.live; $('back').disabled = !i;
  $('live').hidden = !st.live;
  if (!st.live) return;
  $('score').textContent = `${score()} / ${Math.min(i, base)}`;
  $('scoreNote').textContent = i < 8 ? 'Planches réussies. L’estimation du type s’affiche après 8 réponses.' : x < 0 ? 'Planches réussies. Estimation provisoire :' : 'Planches réussies. L’affinage, réglé près de votre seuil, ne compte pas dans le score. Estimation provisoire :';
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
  const o = st.caps.order, all = poolOrder(), name = c => 'Pastille ' + String.fromCharCode(65 + all.indexOf(c)), left = o.filter(x => x === null).length;
  $('slots').innerHTML = `<div class="ref" role="img" aria-label="Pastille de départ" style="background:${css(CAP_LMS[0])}"></div>` + o.map((c, i) => c === null ? '<div class="hole"></div>' : `<button data-i="${i}" aria-label="Retirer ${name(c)}, position ${i + 1}" style="background:${css(CAP_LMS[c])}"></button>`).join('');
  $('pool').innerHTML = all.map(c => o.includes(c) ? '<div></div>' : `<button data-c="${c}" aria-label="Placer ${name(c)}" style="background:${css(CAP_LMS[c])}"></button>`).join('');
  $('sortOk').disabled = left > 0;
  $('sortOk').textContent = inDuel ? 'J’ai terminé' : 'Voir mon bilan';
  $('sortLeft').textContent = left ? `Encore ${left} à placer` : 'Toutes les pastilles sont placées';
}
const setCap = (i, c) => { st.caps.order[i] = c; save(); renderSort(); };
on('pool', e => { const c = +e.target.dataset.c, i = st.caps.order.indexOf(null); if (c && i >= 0) { setCap(i, c); ($('pool').querySelector('button') || $('sortOk')).focus({ preventScroll: true }); } });
on('slots', e => { const i = e.target.dataset.i; if (i === undefined) return; const c = st.caps.order[i]; setCap(+i, null); $('pool').querySelector(`[data-c="${c}"]`).focus({ preventScroll: true }); });
on('sortClear', () => { st.caps = null; renderSort(); save(); });
on('sortOk', () => { st.caps.done = true; save(); step(); });
on('sortSkip', () => { st.caps = { order: null, done: true }; save(); step(); });
on('sortQuit', () => go(''));

/* ---------- Épreuve de finesse ---------- */
const fineHolder = () => inDuel ? me() : { name: '', st, fine: st.fine ??= [] };
function renderFine() {
  const { name, st: s, fine } = fineHolder(), i = fine.length, q = fineTrial(s.seed, fine);
  leave(); show('fine');
  $('fCount').textContent = (name ? name + ' · ' : '') + `Grille ${i + 1} sur ${FINE}`;
  $('fProg').style.width = i / FINE * 100 + '%';
  $('tiles').innerHTML = Array.from({ length: 9 }, (_, k) => `<button data-k="${k}" aria-label="Case ${k + 1}" style="background:rgb(${k === q.pos ? q.rgb : GROUND[q.g]})"></button>`).join('');
  countdown(LIMIT, (part, sec) => { $('fTime').style.width = part * 100 + '%'; $('fLeft').textContent = Math.ceil(sec) + ' s'; }, () => pickTile(-1));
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
const grade = ({ tau: t, rg, t: by }) => rg > 2.5 && rg > 2 * by ? 'Limité sur le rouge-vert' : by > 2.5 && by > 2 * rg ? 'Limité sur le bleu-jaune' : t <= .7 ? 'Œil très fin' : t <= 1.2 ? 'Œil fin' : t <= 2.5 ? 'Dans la moyenne attendue' : 'Distingue mal les teintes proches';
function fineRow(name, f) {
  const pos = t => Math.min(99, Math.max(1, Math.log(t / .3) / Math.log(12 / .3) * 100));
  return `<div class="duo"><div><h3>${name ? esc(name) : 'Plus petit écart repéré'}</h3><span class="small">${name ? grade(f) : 'En ΔE2000'}${f.tau <= fineFloor() * 1.25 ? '<br>Limite de l’écran atteinte' : ''}</span></div>
    <div><span class="fig">${num(f.tau)}</span><div class="deg" style="margin-top:4px"><i style="left:${pos(Math.exp(f.m - 1.28 * f.sd))}%;right:${100 - pos(Math.exp(f.m + 1.28 * f.sd))}%"></i><b style="left:${pos(f.tau)}%"></b></div></div>
    <div class="small">Rouge-vert ${num(f.rg)}<br>Bleu-jaune ${num(f.t)}</div></div>`;
}

/* ---------- Bilan ---------- */
const MEAN = {
  n: ['Vos réponses correspondent à une vision des couleurs normale.', 'Manquer quelques planches très pâles est courant : elles sont placées près du seuil de perception.'],
  p: ['L’axe protan concerne les cônes L, sensibles aux grandes longueurs d’onde (rouge).', 'Confusions fréquentes : rouge et brun, rouge sombre et noir, rose et gris, vert et beige. Les rouges paraissent plus sombres.'],
  d: ['L’axe deutan concerne les cônes M, sensibles aux longueurs d’onde moyennes (vert). C’est la forme la plus courante de daltonisme.', 'Confusions fréquentes : vert et brun, vert et orange, rose et gris, violet et bleu. La luminosité des rouges reste normale.'],
  t: ['L’axe tritan concerne les cônes S, sensibles au bleu. La forme héréditaire est très rare.', 'Vérifiez d’abord qu’aucun filtre de lumière bleue n’est actif, et que votre âge est bien indiqué dans les réglages : après 70 ans, le seuil normal est à peu près deux fois plus élevé qu’à 30 ans.', 'Confusions fréquentes : bleu et vert, jaune et rose pâle. Si le résultat se répète, parlez-en à un ophtalmologiste, car cette atteinte est souvent acquise.'],
  rg: ['Les axes protan (cônes L) et deutan (cônes M) sont voisins, et vos réponses ne suffisent pas à les départager.', 'C’est fréquent pour une atteinte légère. Un anomaloscope tranche avec certitude.'],
  g: ['Vous avez manqué des planches sur tous les axes à la fois, ce qui ne ressemble pas à un daltonisme classique.', 'Causes possibles : écran trop sombre ou trop loin, filtre de couleur actif, correction visuelle inadaptée ou, plus rarement, une atteinte globale de la vision des couleurs.'],
  bad: ['Des planches de contrôle, lisibles par tous ou volontairement vides, ont reçu une réponse inattendue.', 'Vérifiez l’écran et la distance, puis recommencez en répondant « je ne vois rien » dès que vous hésitez.']
};
/* player : joueur du duel dont on consulte le bilan ; absent pour le test individuel. */
function finish(player) {
  leave(); show('result');
  const a = st.answers, caps = st.caps?.done && st.caps.order ? scoreSort(st.caps.order) : null, v = last = verdict(plates, a, caps), extra = plates.length - plates.base, shapes = plates.set === 'shapes';
  last.player = player;
  $('again').hidden = $('rHome').hidden = !!player; $('toVersus').hidden = !player;
  $('vTitle').textContent = player ? `${player.name} : ${v.title.toLowerCase()}` : v.title;
  $('vText').textContent = v.key === 'bad' ? `${v.bad} planches de contrôle sur 4 ont échoué : le type et le degré ne seraient pas fiables.` :
    v.settled ? `Déficience rouge-vert à ${pct(v.sure)} d’après les planches, qui hésitent entre protan et deutan. Le rangement des pastilles penche pour ${v.key === 'p' ? 'protan' : 'deutan'}.` :
      v.sure < .7 ? `Tendance à ${pct(v.sure)} seulement : vous êtes proche de la limite. Refaites le test pour confirmer.` :
        `Probabilité estimée d’après les planches : ${v.sure > .99 ? 'plus de 99\u00a0%' : pct(v.sure)}.${v.bad ? ' Une planche de contrôle a échoué : résultat à confirmer.' : ''}`;
  $('vDeg').hidden = $('seeEyes').hidden = !v.deg;
  $('seeEyes').textContent = player ? 'Voir avec ses yeux' : 'Montrer ce que je vois';
  if (v.deg) {
    $('dNum').textContent = pct(v.deg.mean); $('dTxt').textContent = `degré d’atteinte estimé (entre ${pct(v.deg.lo)} et ${pct(v.deg.hi)})`;
    $('dInt').style.cssText = `left:${v.deg.lo * 100}%;right:${100 - v.deg.hi * 100}%`; $('dPos').style.left = Math.min(99, v.deg.mean * 100) + '%';
  }
  $('rScore').textContent = `${score()} / ${plates.base}`;
  $('rNote').textContent = 'planches réussies' + (extra ? `, plus ${plural(extra, 'planche')} d’affinage hors score` : '');
  $('rProb').innerHTML = v.key === 'bad' ? '' : probs(v.prob);
  $('axes').innerHTML = ['p', 'd', 't'].map(ax => {
    const c = plates.map((p, i) => ({ p, ok: outcome(p, a[i]) })).filter(x => x.p.kind === 'axis' && x.p.ax === ax).sort((x, y) => x.p.level - y.p.level), n = c.filter(x => x.ok).length;
    return `<div class="axis"><div><h3>${NAMES[ax]}</h3><span class="small">${plural(n, 'lue')} sur ${c.length}</span></div><div class="cells" style="grid-template-columns:repeat(${c.length},minmax(0,1fr))">${c.map(x => `<div class="${x.ok ? 'ok' : ''}"><strong>${x.ok ? '✓' : '✕'}</strong>${pct(LEVELS[ax][x.p.level] / LEVELS[ax][0])}</div>`).join('')}</div></div>`;
  }).join('');
  showSort(v); showFine(player);
  $('meaning').innerHTML = MEAN[v.key].map(t => `<p>${t}</p>`).join('');
  const none = shapes ? 'Aucune forme' : 'Aucun nombre', KIND = { demo: 'Contrôle, lisible par tous', blank: shapes ? 'Contrôle, sans forme' : 'Contrôle, sans nombre', vanish: 'Dépistage rouge-vert', refine: 'Affinage près du seuil' };
  $('grid').innerHTML = plates.map((p, i) => {
    const ok = outcome(p, a[i]), part = ax => say(p.parts.find(q => q.ax === ax).digit);
    const k = p.kind === 'trans' ? `Transformation : ${say(p.alt)} si déficience rouge-vert` : p.kind === 'axis' ? `Axe ${{ p: 'protan', d: 'deutan', t: 'tritan' }[p.ax]}, contraste ${pct(LEVELS[p.ax][p.level] / LEVELS[p.ax][0])}` :
      p.kind === 'class' ? `Classement : ${part('d')} si protan, ${part('p')} si deutan` : KIND[p.kind];
    return `<figure><canvas role="img" aria-label="Planche ${i + 1}"></canvas><figcaption><strong>${i + 1}. ${say(p.answer) || none}</strong><br><span class="${ok ? '' : 'no'}">${ok ? '✓ réussie' : '✕ réponse : ' + (say(a[i]) || (shapes ? 'aucune' : 'aucun'))}</span><br><span class="small">${k}</span></figcaption></figure>`;
  }).join('');
  viewAs('n');
}
function showFine(player) {
  const fine = player ? player.fine : st.fine || [], done = fine.length >= FINE;
  $('fineBox').hidden = player ? !done : false;
  $('fineBox').querySelector('h2').textContent = done ? 'Finesse : ' + grade(finePost(st.seed, fine)).toLowerCase() : 'Et votre finesse ?';
  $('fineGo').hidden = !!player; $('fineGo').className = done ? '' : 'go';
  $('fineGo').textContent = done ? 'Refaire l’épreuve' : fine.length ? `Reprendre à la grille ${fine.length + 1}` : 'Mesurer ma finesse';
  $('fineOut').innerHTML = done ? fineRow('', finePost(st.seed, fine)) + '<p>Plus le chiffre est petit, plus l’œil est fin. Un écart de 1 est à peine visible pour la plupart des gens.</p>' :
    `<p>Les planches repèrent une déficience. Cette épreuve cherche l’inverse : ${FINE} grilles où une case diffère de très peu, pour trouver le plus petit écart de teinte que vous percevez.</p>`;
}
/* Schéma : pastilles à leur place dans l'espace u*v*, reliées dans l'ordre choisi. */
function showSort(v) {
  const c = v.caps;
  $('sorted').hidden = !c;
  if (!c) return;
  const T = { p: 'protan', d: 'deutan', t: 'tritan' };
  $('sTitle').textContent = c.type === 'ok' ? 'Pastilles : rangement dans la norme' : c.type === 'mix' ? 'Pastilles : erreurs sans axe net' : `Pastilles : confusions sur l’axe ${T[c.type]}`;
  const text = v.key === 'bad' ? 'Ce rangement ne suffit pas, seul, à conclure : refaites le test complet.' :
    c.type === 'ok' ? (v.key === 'n' ? 'Cela concorde avec les planches.' : !v.deg ? 'Les planches montrent pourtant une difficulté générale : vérifiez l’écran et recommencez.' : v.deg.mean < .65 ? 'C’est compatible avec les planches : ce test ne repère en général que les atteintes marquées.' : 'C’est inattendu pour une atteinte forte : refaites le test pour confirmer.') :
      c.type === 'mix' ? 'Les erreurs partent dans plusieurs directions. Cela vient souvent d’un rangement trop rapide ou d’un écran mal réglé.' :
        v.settled ? 'Les planches seules ne départageaient pas protan et deutan. Ce rangement fait pencher le bilan.' : c.type === v.key ? 'Les deux mesures concordent, ce qui renforce le résultat.' : 'Les deux mesures ne concordent pas : refaites le test, si possible sur un autre écran.';
  $('sText').innerHTML = [text, `Indice de confusion : ${num(c.C)} (1 pour un rangement parfait, anormal ici à partir de 1,78). Sélectivité : ${num(c.S)}.`, 'Le trait suit l’ordre choisi. Une vision normale fait à peu près le tour du cercle ; des allers-retours parallèles à une ligne pointillée révèlent l’axe de confusion.'].map(t => `<p>${t}</p>`).join('');
  const seq = [0, ...st.caps.order], P = i => [CAPS[i][0] - 3, -CAPS[i][1] - 3];
  $('sMap').setAttribute('aria-label', $('sTitle').textContent + '. Ordre choisi : ' + st.caps.order.join(', '));
  $('sMap').innerHTML = [['p', 8.8, 'Protan'], ['d', -7.4, 'Deutan'], ['t', -82.8, 'Tritan']].map(([k, g, n]) => {
    const a = g * Math.PI / 180, x = Math.cos(a), y = -Math.sin(a), R = k === 't' ? 46 : 42;
    return `<line x1="${-x * R}" y1="${-y * R}" x2="${x * R}" y2="${y * R}" stroke="#595959" stroke-width=".35" stroke-dasharray="1.4 1.4"/><text x="${x * (R + 1.5)}" y="${y * (R + 1.5) + (k === 't' ? 3.4 : 1.2)}" text-anchor="${k === 't' ? 'middle' : 'start'}" fill="#161616">${n}</text>`;
  }).join('') + `<polyline points="${seq.map(i => P(i).join()).join(' ')}" fill="none" stroke="#161616" stroke-width=".9" stroke-linejoin="round"/>` +
    seq.map(i => `<circle cx="${P(i)[0]}" cy="${P(i)[1]}" r="3" fill="${css(CAP_LMS[i])}" stroke="#161616" stroke-width=".4"/><text x="${P(i)[0]}" y="${P(i)[1] + 1.2}" text-anchor="middle" font-size="3.2" font-weight="700" fill="#161616">${i || 'D'}</text>`).join('');
}
const SIGHTS = { n: 'Couleurs réelles', x: 'Solutions', p: 'Vue par un protanope', d: 'Vue par un deutéranope', t: 'Vue par un tritanope' };
let viewRun = 0;
function viewAs(s) {
  $('sims').innerHTML = Object.keys(SIGHTS).map(k => `<button data-s="${k}" aria-pressed="${k === s}">${SIGHTS[k]}</button>`).join('');
  $('simNote').textContent = s === 'n' ? '« Solutions » montre en noir et gris ce que cache chaque planche, même celles que vous ne voyez pas.' :
    s === 'x' ? 'En noir et gris, tout le monde voit les figures. Sur les planches à transformation, la partie noire est celle qui échappe à un daltonien rouge-vert.' : 'Simulation approximative, pour comprendre le principe : les figures de l’axe concerné se fondent dans le disque.';
  const cv = [...document.querySelectorAll('#grid canvas')], run = ++viewRun;
  let i = 0;
  const some = () => { if (run !== viewRun) return; for (let k = 0; k < 6 && i < cv.length; k++, i++) draw(cv[i], plates[i], s); if (i < cv.length) requestAnimationFrame(some); };
  some();
}
on('sims', e => { const s = e.target.dataset.s; if (s) { viewAs(s); $('sims').querySelector(`[data-s=${s}]`).focus(); } });
on('again', () => { wantNew = true; go('test'); });
on('rHome', () => go(''));
const lookAs = (v, name) => { eyesFor = { type: v.key === 'rg' ? 'd' : v.key, deg: v.deg.mean, name, back: view }; duelDirect = true; go('yeux'); };
on('seeEyes', () => lookAs(last, last.player?.name || ''));
on('copy', () => {
  const v = last;
  copyText('copy', [`Test d’Ishihara : ${$('vTitle').textContent}`, $('vText').textContent, v.deg ? `Degré : ${pct(v.deg.mean)} (${pct(v.deg.lo)} à ${pct(v.deg.hi)})` : '', `Score : ${$('rScore').textContent}`,
  v.caps ? `${$('sTitle').textContent} (indice ${num(v.caps.C)})` : '', v.key === 'bad' ? '' : Object.keys(NAMES).map(k => `${NAMES[k]} : ${pct(v.prob[k])}`).join('\n'), 'Auto-évaluation sur écran, sans valeur de diagnostic.'].filter(Boolean).join('\n'));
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
  $('names').innerHTML = players.map((p, i) => `<div class="name${old ? ' old' : ''}"><button class="face" data-av="${p.av}" aria-label="Emblème de ${esc(p.name || 'Joueur ' + (i + 1))} : ${SHAPES[p.av].name}. Changer">${icon(p.av)}</button>
    <input type="text" id="player${i + 1}" maxlength="20" autocomplete="off" aria-label="Pseudo du participant ${i + 1}" placeholder="Joueur ${i + 1}" value="${esc(p.name)}">${old ? `<select id="age${i + 1}" aria-label="Âge du participant ${i + 1}">${[[0, 'Moins de 70 ans'], [70, '70 à 79 ans'], [80, '80 ans ou plus']].map(([v, t]) => `<option value="${v}"${v === (p.age || 0) ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}</div>`).join('');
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
  const names = d.players.map((p, i) => p.name.trim() || `Joueur ${i + 1}`), low = names.map(n => n.toLocaleLowerCase('fr')), dup = names.find((n, i) => low.indexOf(low[i]) !== i);
  if (dup) { $('nameErr').textContent = `Deux participants s’appellent « ${dup} ». Changez l’un des pseudos.`; $('nameErr').hidden = false; $('nameErr').scrollIntoView({ block: 'center' }); return; }
  duel = {
    quick: d.quick, fine: d.fine, time: d.time, set: d.set, bets: d.bets ? names.map(() => null) : null, cur: 0,
    players: names.map((name, i) => ({ name, av: d.players[i].av, fine: [], st: { v: 2, seed: newSeed(), set: d.set, age: d.players[i].age || 0, answers: [], ms: [], live: false, time: d.time, quick: d.quick } }))
  };
  inDuel = true; save();
  if (duel.bets) { drawBets(); show('bets'); } else duelStep(true);
}

/* ---------- Duel : pronostics (-1 = personne) ---------- */
function drawBets() {
  const { players: all, bets } = duel, picks = i => [...all.map((q, k) => [k, k === i ? 'Moi' : q.name]), [-1, 'Personne']];
  $('betRows').innerHTML = all.map((p, i) => `<div class="bet"><strong>${icon(p.av)} ${esc(p.name)} parie sur</strong>${all.length > 4 ?
    `<select data-i="${i}" aria-label="Pari de ${esc(p.name)}"><option value="">Pas de pari</option>${picks(i).map(([k, n]) => `<option value="${k}"${bets[i] === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` :
    `<div class="row chips" role="group" aria-label="Pari de ${esc(p.name)}">${picks(i).map(([k, n]) => `<button data-i="${i}" data-k="${k}" aria-pressed="${bets[i] === k}">${esc(n)}</button>`).join('')}</div>`}</div>`).join('');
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
  $('turnTitle').textContent = fine ? `${p.name}, place à la finesse` : `Au tour de ${p.name}`;
  $('turnText').textContent = fine ? `${FINE} grilles de neuf cases. Touchez celle dont la teinte diffère, en ${LIMIT} secondes au plus. Quand vous ne voyez plus rien, c’est normal : on cherche votre limite.` + (p.fine.length ? ` Reprise à la grille ${p.fine.length + 1}.` : '') :
    done ? `Reprise à la planche ${done + 1}. Le reste de la partie est intact.` : `${duel.cur ? `Terminé pour ${duel.players[duel.cur - 1].name}. ` : ''}Passez l’écran à ${p.name}. Les autres ne regardent pas et ne soufflent pas.`;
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
  const give = (x, title, why) => { if (x) out.set(x, { title, why: why(x) }); };
  if (c.topD.length === 1) give(c.topD[0], 'Caméléon', x => `le plus daltonien, degré ${pct(x.mean)}`);
  if (c.topF.length === 1) give(c.topF[0], 'Œil de lynx', x => `repère un écart de ${num(x.fine.tau)} ΔE`);
  give(only(pace, x => -pace(x)), 'Éclair', x => `répond en ${num(pace(x), 1)} s, temps médian`);
  give(only(x => c.right.includes(x)), 'Devin', () => 'son pronostic était juste');
  give(only(x => x.score === x.base), 'Sans faute', x => `${x.base} planches sur ${x.base}`);
  give(only(x => extra(x) > 3, extra), 'Énigme', x => `il a fallu ${extra(x)} planches de plus pour cerner sa vision`);
  give(only(pace, pace), 'Force tranquille', x => `prend son temps : ${num(pace(x), 1)} s par planche`);
  give(only(x => x.fine, x => -x.fine.t), 'Expert du bleu', x => `repère ${num(x.fine.t)} ΔE entre deux bleus`);
  give(only(x => x.fine, x => -x.fine.rg), 'Expert du rouge', x => `repère ${num(x.fine.rg)} ΔE entre rouge et vert`);
  for (let x; x = best(q => q.streak);) give(x, 'Métronome', () => `${plural(x.streak, 'planche')} d’affilée`);
  return out;
}
let lastX = null;
function versus() {
  leave(); inDuel = true;
  const c = lastX = compare(duel.players, duel.fine), bad = c.rows.filter(x => !x.valid), name = x => x.name;
  /* Pronostic juste : avoir désigné l'un des premiers, ou « personne » s'il n'y a aucun daltonien. */
  c.right = duel.bets && !bad.length ? c.rows.filter((x, i) => duel.bets[i] === null ? false : c.hits.length ? c.topD.includes(c.rows[duel.bets[i]]) : duel.bets[i] === -1) : [];
  show('versus');
  $('xTitle').textContent = !c.hits.length ? (bad.length === c.rows.length ? 'Aucun résultat exploitable' : 'Aucun daltonien détecté dans le groupe') : c.topD.length > 1 ? `Égalité en daltonisme : ${listed(c.topD.map(name))}` : `Le plus daltonien du groupe : ${c.topD[0].name}`;
  const sub = [];
  if (c.hits.length) sub.push(c.topD.map(x => `${x.name} : ${x.v.title.toLowerCase()}, degré ${pct(x.mean)}`).join('. ') + '.' + (c.sure ? ` Écart avec ${c.hits[1].name} réel à ${c.sure > .99 ? 'plus de 99\u00a0%' : pct(c.sure)}.` : ''));
  if (duel.fine) sub.push(c.topF.length > 1 ? (same(c.topF, c.fin) ? 'Finesse : personne ne se détache nettement.' : `Œil le plus fin : égalité entre ${listed(c.topF.map(name))}.`) : `Œil le plus fin : ${c.topF[0].name}, qui repère un écart de ${num(c.topF[0].fine.tau)} ΔE.`);
  if (duel.bets?.some(b => b !== null) && !bad.length) sub.push(c.right.length ? `Pronostic juste : ${listed(c.right.map(name))}.` : 'Pronostics : personne n’avait vu juste.');
  if (bad.length) sub.push(`Hors classement daltonisme : ${listed(bad.map(name))} (résultat non interprétable, à refaire).`);
  $('xSub').innerHTML = sub.map(t => `<p>${esc(t)}</p>`).join('');
  const stars = c.stars = honours(c);
  $('xStars').innerHTML = c.rows.map(x => { const s = stars.get(x); return `<div><span class="dish" style="display:block;margin:auto"><canvas></canvas></span><strong>${s.title}</strong><span>${esc(x.name)}</span><br><span style="font-size:14px">${esc(s.why)}</span></div>`; }).join('');
  [...$('xStars').querySelectorAll('canvas')].forEach((cv, i) => later(() => popIn(cv, deco(50 + i, ['#f0c05a', '#f3b8a6', '#a9c9ef', '#c3dc9a', '#d9c2ea', '#ffd977', '#b9d9d3', '#e6cfae'][i], ['#2b3a67', '#33297a', '#7a2d10', '#1d4470', '#45216b', '#75257f', '#134e4a', '#5b2333'][i], [{ digit: duel.players[i].av || EMBLEMS[i] }])), 120 * i));
  $('xDal').innerHTML = c.dal.map(x => { const i = c.rows.indexOf(x); return `<div class="duo"><div><h3>${esc(x.name)}</h3><span class="small">${x.v.title}<br>${plural(x.score, 'planche')} réussie${x.score > 1 ? 's' : ''} sur ${x.base}</span></div>
    <div>${!x.valid ? '<span class="small">Pas de degré : le résultat n’est pas fiable.</span>' : `<span class="fig">${pct(x.mean)}</span><div class="deg" style="margin-top:4px">${x.hit ? `<i style="left:${x.v.deg.lo * 100}%;right:${100 - x.v.deg.hi * 100}%"></i>` : ''}<b style="left:${Math.min(99, Math.max(1, x.mean * 100))}%"></b></div>`}</div>
    <div class="row"><button class="slim" data-p="${i}" aria-label="Voir le bilan de ${esc(x.name)}">Son bilan</button>${x.hit ? `<button class="slim" data-e="${i}" aria-label="Voir avec les yeux de ${esc(x.name)}">Ses yeux</button>` : ''}</div></div>`; }).join('');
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
on('xCopy', () => copyText('xCopy', [$('xTitle').textContent, ...[...$('xSub').children].map(p => p.textContent), '', ...lastX.dal.map(x => `${x.name}, « ${lastX.stars.get(x).title} » : ${x.v.title}${x.hit ? `, degré ${pct(x.mean)}` : ''}, ${x.score}/${x.base}${x.fine ? `, finesse ${num(x.fine.tau)} ΔE` : ''}`), '', 'Jeu sur écran, sans valeur de diagnostic.'].join('\n')));

/* ---------- Démarrage ---------- */
let rz = 0, wide = innerWidth;
addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; clearTimeout(rz); rz = setTimeout(() => { if (!$('home').hidden) drawHome(); if (!$('test').hidden) draw($('plate'), plates[st.answers.length]); }, 150); });
const okSt = x => x && Number.isInteger(x.seed) && Array.isArray(x.answers) ? x : null;
const okDuel = x => x && Array.isArray(x.players) && x.players.length > 1 && x.players.every(p => okSt(p.st) && Array.isArray(p.fine)) ? x : null;
window.claude?.hot?.snapshot(() => ({ solo, duel, view, draft: $('setup').hidden ? null : readSetup() }));
function boot(d) {
  solo = okSt(d) || okSt(d?.solo) || okSt(read(KEY));
  duel = okDuel(d?.duel) || okDuel(read(DKEY));
  duelDirect = true;
  if (d?.view) go(d.view); else enter(hash());
  if (d?.draft?.players) openSetup(d.draft);
}
addEventListener('DOMContentLoaded', () => window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data));

/* Modèle de vision, planches et mesures.
   Ce fichier ne touche pas à l'interface : il calcule, et dessine sur le canvas qu'on lui donne.
   Une même graine redonne toujours les mêmes planches : c'est ce qui permet de rouvrir un ancien bilan. */

/* ---------- Couleurs : RVB linéaire <-> cônes L, M, S ---------- */
const TO_LMS = [[17.8824, 43.5161, 4.11935], [3.45565, 27.1554, 3.86714], [.0299566, .184309, 1.46709]];
const TO_XYZ = [[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]];
const mul = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const inv = m => {
  const [[a, b, c], [d, e, f], [g, h, i]] = m, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]].map(r => r.map(x => x / D));
};
const TO_RGB = inv(TO_LMS), FROM_XYZ = inv(TO_XYZ), WHITE = mul(TO_LMS, [1, 1, 1]);
const toLin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const gamma = c => c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055;
const toS = c => Math.round(255 * gamma(Math.min(1, Math.max(0, c))));
const fromRgb = c => mul(TO_LMS, c.map(v => toLin(v / 255)));
const hex = h => fromRgb([1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const css = l => `rgb(${mul(TO_RGB, l).map(toS)})`;
const uv = l => { const [x, y, z] = mul(TO_XYZ, mul(TO_RGB, l)), d = x + 15 * y + 3 * z; return [4 * x / d, 9 * y / d]; };
const gap = (a, b) => { const p = uv(a), q = uv(b); return Math.hypot(p[0] - q[0], p[1] - q[1]); };

/* Déplacer une couleur sur un axe de confusion = ne changer que le signal d'un seul cône.
   p, d, t : cônes L, M, S ; rg : à mi-chemin des axes protan et deutan. */
const move = (l, ax, t) => { const e = { p: [t, 0, 0], d: [0, -t, 0], t: [0, 0, t], rg: [t / 2, -t / 2, 0] }[ax]; return l.map((x, i) => x * Math.exp(e[i])); };
/* Deux couleurs centrées sur G, séparées de `amp` en chromaticité u'v'. */
const pair = (G, ax, amp) => {
  let a = 0, b = 8;
  for (let i = 0; i < 40; i++) { const t = (a + b) / 2; gap(move(G, ax, t / 2), move(G, ax, -t / 2)) < amp ? a = t : b = t; }
  return [move(G, ax, a / 2), move(G, ax, -a / 2)];
};
/* Couleur à distance `amp` de G, d'un seul côté de l'axe. */
const side = (G, ax, amp) => {
  let a = 0, b = 2;
  for (let k = 0; k < 30; k++) { const m = (a + b) / 2; gap(move(G, ax, m), G) < amp ? a = m : b = m; }
  return move(G, ax, a);
};

/* ---------- Observateur modèle ---------- */
const TH_RG = .0167, TH_BY = .1;               // seuils d'une vision normale, en écart logarithmique des signaux
const GMAX = 24;                               // contraste maximal des planches / seuil normal
const signal = (l, type, q) => {
  let [a, b, c] = l.map((x, i) => x / WHITE[i]);
  if (type === 'p') a = (1 - q) * a + q * b;
  if (type === 'd') b = (1 - q) * b + q * a;
  const y = .66 * a + .34 * b;
  if (type === 't') c = (1 - q) * c + q * y;
  return [Math.log(a / b), Math.log(c / y)];
};
/* Le seuil bleu-jaune normal monte avec l'âge : médianes de Paramei et Oakley (2014), 58 à 30 ans, 119 après 70 ans, 188 après 80 ans.
   Nos seuils de base (50, 50 et 80 x 10^-4 en u'v') valent pour un adulte de moins de 70 ans. */
const AGES = { 70: 1.5, 80: 2.4 };
/* Contraste perçu entre deux couleurs, en multiples du seuil normal. */
const contrast = (F, B, noise, type, q, by = 1) => {
  const f = signal(F, type, q), b = signal(B, type, q);
  return Math.hypot((f[0] - b[0]) / TH_RG, (f[1] - b[1]) / Math.hypot(TH_BY * by, .35 * noise));
};
const phi = x => { const t = 1 / (1 + .2316419 * Math.abs(x)), d = .3989423 * Math.exp(-x * x / 2) * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - d : d; };
const pRead = c => .03 + .95 * phi(Math.log(Math.max(c, 1e-6)) / .35);

/* ---------- Type et degré : comparaison bayésienne des réponses à des profils de vision ----------
   Profils : type x degré x sensibilité générale (écran, éclairage, fatigue). */
const DEG = Array.from({ length: 21 }, (_, i) => .15 + i * .05);
const PRIOR = { n: .7, p: .08, d: .11, t: .04, g: .07 }, HY = [];
for (const [k, w] of [[.6, .1], [.8, .25], [1, .3], [1.3, .25], [1.8, .1]]) {
  HY.push({ type: 'n', d: 0, q: 0, k, w: PRIOR.n * w });
  for (const type of ['p', 'd', 't']) for (const d of DEG) HY.push({ type, d, q: 1 - GMAX ** -d, k, w: PRIOR[type] * w / DEG.length });
}
for (const k of [3, 4.5, 7, 11, 18, 40]) HY.push({ type: 'g', d: 0, q: 0, k, w: PRIOR.g / 6 });

const isCheck = p => p.kind === 'demo' || p.kind === 'blank';
/* Une réponse est une chaîne : un caractère par figure vue. L'ordre compte pour les chiffres (37 n'est pas 73), pas pour les formes. */
const isShape = c => c in SHAPES;
const sorted = s => [...s].sort().join('');
const outcome = (p, ans) => ans === p.answer || (ans.length > 1 && isShape(ans[0]) && sorted(ans) === sorted(p.answer));
const readParts = (p, ans) => p.parts.map((q, i) => ans.length === p.parts.length && !isShape(q.digit) ? ans[i] === q.digit : ans.includes(q.digit));
const failed = (ps, a) => ps.filter((p, i) => i < a.length && isCheck(p) && !outcome(p, a[i])).length;

function infer(plates, answers) {
  const logs = HY.map(h => Math.log(h.w));
  plates.forEach((p, n) => {
    const ans = answers[n];
    if (ans === undefined || isCheck(p)) return;
    const memo = {}, r = readParts(p, ans);
    HY.forEach((h, j) => {
      const c = memo[h.type + h.d] ??= (p.kind === 'trans' ? [[p.E, p.B], [p.C, p.B]] : p.parts.map(q => [q.F, p.B])).map(([F, B]) => contrast(F, B, p.noise, h.type, h.q, plates.by));
      const P = c.map(x => pRead(x / h.k));
      if (p.kind === 'trans') {
        const full = P[0] * P[1], alt = (1 - P[0]) * P[1];
        logs[j] += Math.log(ans === p.answer ? full : ans === p.alt ? alt : Math.max(.02, 1 - full - alt));
      } else r.forEach((ok, i) => logs[j] += Math.log(ok ? P[i] : 1 - P[i]));
    });
  });
  const m = Math.max(...logs), w = logs.map(x => Math.exp(x - m)), s = w.reduce((a, b) => a + b);
  const prob = { n: 0, p: 0, d: 0, t: 0, g: 0 };
  HY.forEach((h, i) => prob[h.type] += w[i] / s);
  const degree = types => {
    const by = DEG.map(() => 0);
    HY.forEach((h, i) => { if (types.includes(h.type)) by[Math.round((h.d - .15) / .05)] += w[i]; });
    const T = by.reduce((a, b) => a + b) || 1;
    let cum = 0, lo = null, hi = null, mean = 0;
    by.forEach((x, i) => { mean += Math.min(1, DEG[i]) * x / T; cum += x / T; if (lo === null && cum >= .1) lo = DEG[i]; if (hi === null && cum >= .9) hi = DEG[i]; });
    return { mean, lo: Math.min(1, lo ?? 0), hi: Math.min(1, hi ?? 1) };
  };
  return { prob, degree, w: w.map(x => x / s) };
}

function verdict(plates, answers, caps) {
  const { prob, degree } = infer(plates, answers), bad = failed(plates, answers), rg = prob.p + prob.d;
  let key = Object.keys(prob).reduce((a, b) => prob[b] > prob[a] ? b : a), settled = false;
  if (bad >= 2) key = 'bad';
  else if (rg > .5 && Math.max(prob.p, prob.d) / rg < .75) {
    key = 'rg';
    if (caps && (caps.type === 'p' || caps.type === 'd')) { key = caps.type; settled = true; }
  }
  const deg = 'pdt'.includes(key) ? degree([key]) : key === 'rg' ? degree(['p', 'd']) : null;
  const lvl = deg && (deg.mean < .35 ? 'légère' : deg.mean < .65 ? 'modérée' : deg.mean < .92 ? 'sévère' : 'totale');
  const stem = { p: 'Protan', d: 'Deutéran', t: 'Tritan' }[key];
  const title = key === 'n' ? 'Vision des couleurs normale' : key === 'g' ? 'Difficulté sur tous les axes' : key === 'bad' ? 'Résultat non interprétable' :
    key === 'rg' ? 'Déficience rouge-vert, type indéterminé' : lvl === 'totale' ? `${stem}opie probable` : `${stem}omalie probable, ${lvl}`;
  return { key, prob, deg, lvl, sure: key === 'rg' || settled ? rg : prob[key] ?? 0, title, bad, settled, caps };
}

/* ---------- Hasard reproductible ---------- */
const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const newSeed = () => Math.random() * 2 ** 31 | 0;
const shuffle = (a, R) => { for (let i = a.length - 1; i > 0; i--) { const j = R() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- Figures : huit chiffres et dix formes ----------
   Repère de -1 à 1. Le 8 contient exactement 3, 5, 6 et 9 : c'est ce qui permet les planches « à transformation ». */
const arc = (cy, r, a, b) => Array.from({ length: 19 }, (_, i) => { const t = (a + (b - a) * i / 18) * Math.PI / 180; return [r * Math.cos(t), cy + r * Math.sin(t)]; });
const upper = (a, b) => arc(-.4, .4, a, b), lower = (a, b) => arc(.42, .42, a, b);
const GLYPH = {
  2: [[...arc(-.36, .44, 195, 390), [-.44, .84], [.46, .84]]], 3: [upper(200, 450), lower(-90, 160)], 4: [[[.18, .84], [.18, -.8], [-.5, .36], [.52, .36]]],
  5: [[...upper(330, 90)], lower(-90, 160)], 6: [upper(330, 90), lower(0, 360)], 7: [[[-.46, -.8], [.46, -.8], [-.12, .84]]], 8: [upper(0, 360), lower(0, 360)], 9: [upper(0, 360), lower(-90, 160)]
};
const FIVE = [[[.4, -.8], [-.32, -.8], [-.38, -.06], ...arc(.3, .5, -125, 150)]];
const near = (strokes, x, y) => {
  let m = 9;
  for (const s of strokes) for (let i = 1; i < s.length; i++) {
    const [a, b] = s[i - 1], [c, d] = s[i], u = c - a, v = d - b, L = u * u + v * v || 1e-9, t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / L));
    m = Math.min(m, Math.hypot(x - a - t * u, y - b - t * v));
  }
  return m;
};

/* Une lettre par forme. Le même tracé sert aux planches et aux boutons (repère de -100 à 100). */
const disc = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;
const hole = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const spin = (n, f) => Array.from({ length: n }, (_, i) => f((i * 360 / n - 90) * Math.PI / 180, i));
const SHAPES = {
  a: { name: 'cercle', the: 'le cercle', many: 'de cercles', path: disc(0, 0, 84) },
  b: { name: 'carré', the: 'le carré', many: 'de carrés', path: 'M-76-76H76V76H-76Z' },
  c: { name: 'triangle', the: 'le triangle', many: 'de triangles', path: 'M0-90L98 76H-98Z' },
  d: { name: 'étoile', the: 'l’étoile', many: 'd’étoiles', path: 'M' + spin(10, (t, i) => { const r = i % 2 ? 44 : 102; return `${(r * Math.cos(t)).toFixed(1)} ${(r * Math.sin(t) + 6).toFixed(1)}`; }).join('L') + 'Z' },
  e: { name: 'cœur', the: 'le cœur', many: 'de cœurs', path: 'M0 86C-58 44-98 12-98-28C-98-62-74-84-48-84C-25-84-8-72 0-46C8-72 25-84 48-84C74-84 98-62 98-28C98 12 58 44 0 86Z' },
  f: { name: 'lune', the: 'la lune', many: 'de lunes', path: 'M24-86A88 88 0 1 0 82 32A70 70 0 1 1 24-86Z' },
  g: { name: 'maison', the: 'la maison', many: 'de maisons', path: 'M0-98L92-20H66V88H-66V-20H-92Z' },
  h: { name: 'poisson', the: 'le poisson', many: 'de poissons', path: disc(-32, 0, 60) + 'M14 0L100-62V62Z' },
  i: { name: 'sablier', the: 'le sablier', many: 'de sabliers', path: 'M-76-92H76L12 0L76 92H-76L-12 0Z' },
  j: { name: 'flèche', the: 'la flèche', many: 'de flèches', path: 'M0-98L94-6H27V92H-27V-6H-94Z' }
};
const DIGITS = '23456789', FORMS = Object.keys(SHAPES).join('');
/* Planches à transformation : [ce qu'on voit, ce que voit un daltonien rouge-vert, tracé de la partie qui lui reste]. */
const SWAPS = {
  digits: [['8', '3'], ['8', '6'], ['8', '9'], ['8', '5'], ['9', '3'], ['6', '5']],
  shapes: [['g', 'b', 'M-66-20H66V88H-66Z'], ['g', 'c', 'M0-98L92-20H-92Z'], ['j', 'c', 'M0-98L94-6H-94Z'], ['i', 'c', 'M-12 0H12L76 92H-76Z'], ['i', 'c', 'M-76-92H76L12 0H-12Z'], ['h', 'a', disc(-32, 0, 60)]]
};
const probe = document.createElement('canvas').getContext('2d'), paths = new Map();
const inPath = (d, x, y) => { if (!paths.has(d)) paths.set(d, new Path2D(d)); return probe.isPointInPath(paths.get(d), x * 100, y * 100); };
const inFigure = (q, x, y) => q.path ? inPath(q.path, x, y) : isShape(q.digit) ? inPath(SHAPES[q.digit].path, x, y) : near(q.digit === '5' ? FIVE : GLYPH[q.digit], x, y) < .17;

/* ---------- Fabrication des planches ---------- */
const WARM = ['#a09a90', '#b0a080', '#b8a878', '#a89c94', '#c0a890'], COOL = ['#a09a90', '#b09c98', '#a8a0a0'];
const LEVELS = { p: [.12, .081, .0545, .0367, .0247, .0166, .0112, .0075], t: [.24, .156, .102, .0666, .0434, .0283, .0184, .012] };
LEVELS.d = LEVELS.p;
const BASE = 44;

function build(seed, quick, set = 'digits') {
  const R = rng(seed), pick = a => a[R() * a.length | 0], dig = () => pick(set === 'shapes' ? FORMS : DIGITS), out = [];
  const two = () => { const a = dig(); let b = dig(); while (b === a) b = dig(); return [a, b]; };
  const add = o => out.push({ noise: 0, seed: R() * 1e9 | 0, ...o });
  const demoB = hex('#e3b34d'), demoF = hex('#2b3a67');
  const demo = () => { const d = two(); return { kind: 'demo', B: demoB, parts: d.map(digit => ({ digit, F: demoF })), answer: d.join('') }; };
  for (const [a, b, inner] of SWAPS[set]) {
    const [E, B] = pair(hex(pick(WARM)), 'rg', .06);
    add({ kind: 'trans', B, E, C: move(E, 't', .6), parts: [{ digit: a }], answer: a, alt: b, noise: .3, ...(inner && { inner }) });
  }
  [.065, .06, .052, .045, .038, .03].forEach((amp, i) => {
    let [F, B] = pair(hex(pick(WARM)), 'rg', amp);
    if (i % 2) [F, B] = [B, F];
    const d = i % 3 ? [dig()] : two();
    add({ kind: 'vanish', B, parts: d.map(digit => ({ digit, F })), answer: d.join(''), noise: .3 });
  });
  [.12, .12, .105, .09].forEach((amp, i) => {   // rouge = axe L, pourpre = axe M, sur le même fond
    const G = hex(['#a09a90', '#a89c94', '#a8a080', '#a0a0a0'][i]), c = i % 2 ? ['d', 'p'] : ['p', 'd'], d = two();
    add({ kind: 'class', B: G, parts: c.map((ax, k) => ({ digit: d[k], ax, F: side(G, ax, amp) })), answer: d.join('') });
  });
  for (const ax of ['p', 'd', 't']) LEVELS[ax].forEach((amp, level) => {
    let [F, B] = pair(hex(pick(ax === 't' ? COOL : WARM)), ax, amp);
    if (R() < .5) [F, B] = [B, F];
    const digit = dig();
    add({ kind: 'axis', ax, level, B, parts: [{ digit, F }], answer: digit });
  });
  for (let i = 0; i < 2; i++) add({ kind: 'blank', B: pair(hex(pick(WARM)), 'rg', .05)[i], parts: [], answer: '', noise: .3 });
  add(demo());
  shuffle(out, R);
  out.unshift({ noise: 0, seed: R() * 1e9 | 0, ...demo() });
  /* Format rapide : 20 planches tirées des 44, mêmes difficultés pour tous. */
  const left = { trans: 3, vanish: 2, class: 2 };
  const list = quick ? out.filter(p => isCheck(p) || (p.kind === 'axis' ? [1, 4, 6].includes(p.level) : left[p.kind]-- > 0)) : out;
  list.base = list.length; list.extra = quick ? 10 : 15; list.set = set;
  return list;
}

/* ---------- Affinage adaptatif ----------
   Tant que le type ou le degré reste incertain, on choisit la planche dont la réponse
   devrait réduire le plus l'incertitude (gain d'information attendu). */
const zone = d => d < .35 ? 0 : d < .65 ? 1 : d < .92 ? 2 : 3;
const CELL = HY.map(h => h.type === 'n' ? 0 : h.type === 'g' ? 1 : 2 + 'pdt'.indexOf(h.type) * 4 + zone(h.d));
const entropy = (m, T) => { let e = 0; for (const x of m) if (x > 0) e -= x / T * Math.log(x / T); return e; };
function unsure(inf) {
  const k = Object.keys(inf.prob).reduce((a, b) => inf.prob[b] > inf.prob[a] ? b : a);
  if (inf.prob[k] < .92) return true;
  if (!'pdt'.includes(k)) return false;
  const d = inf.degree([k]);
  return d.hi - d.lo > .26;
}
const cands = {};
function candidates(by = 1) {
  if (cands[by]) return cands[by];
  const amps = ax => Array.from({ length: 11 }, (_, i) => (ax === 't' ? .012 : .0075) * (ax === 't' ? 20 : 16) ** (i / 10));
  const table = (F, B) => { const memo = {}; return HY.map(h => pRead((memo[h.type + h.d] ??= contrast(F, B, 0, h.type, h.q, by)) / h.k)); };
  const G = hex('#a0a0a0'), one = ax => amps(ax).map(amp => ({ ax, amp, P: table(side(G, ax, amp), G) })), p = one('p'), d = one('d');
  const t = amps('t').map(amp => { const [F, B] = pair(hex('#a09a90'), 't', amp); return [{ ax: 't', amp, P: table(F, B) }]; });
  return cands[by] = [...p.flatMap(x => d.map(y => [x, y])), ...t];
}
function refine(plates, answers, seed) {
  const n = answers.length - plates.base;
  if (n >= plates.extra || failed(plates, answers) >= 2) return null;
  const inf = infer(plates, answers);
  if (!unsure(inf)) return null;
  let best = null, low = 9;
  for (const c of candidates(plates.by)) {
    const N = 1 << c.length, m = Array.from({ length: N }, () => new Float64Array(14)), T = new Float64Array(N);
    for (let i = 0; i < HY.length; i++) {
      const w = inf.w[i];
      if (w < 1e-7) continue;
      for (let o = 0; o < N; o++) { let x = w; c.forEach((q, k) => x *= o >> k & 1 ? q.P[i] : 1 - q.P[i]); m[o][CELL[i]] += x; T[o] += x; }
    }
    let e = 0;
    for (let o = 0; o < N; o++) if (T[o] > 0) e += T[o] * entropy(m[o], T[o]);
    if (e < low - 1e-9) { low = e; best = c; }
  }
  const R = rng((seed ^ (n + 1) * 7919) | 0), D = shuffle([...(plates.set === 'shapes' ? FORMS : DIGITS)], R), base = { noise: 0, seed: R() * 1e9 | 0, kind: 'refine' };
  if (best.length === 1) { const [F, B] = pair(hex('#a09a90'), 't', best[0].amp); return { ...base, B, parts: [{ digit: D[0], ax: 't', F }], answer: D[0] }; }
  const G = hex('#a0a0a0'), q = R() < .5 ? best : [...best].reverse();
  return { ...base, B: G, parts: q.map((x, k) => ({ digit: D[k], ax: x.ax, F: side(G, x.ax, x.amp) })), answer: D[0] + D[1] };
}
/* Ajoute les planches d'affinage que les réponses déjà données appellent.
   s.v absent : bilan enregistré avant l'affinage, à rouvrir tel quel. */
function extend(ps, s) {
  if (s.v) while (s.answers.length >= ps.length) { const p = refine(ps, s.answers.slice(0, ps.length), s.seed); if (!p) break; ps.push(p); }
  return ps;
}
/* Reconstruit toutes les planches d'un passage à partir de sa graine et de ses réponses. */
function replay(s) {
  const ps = build(s.seed, s.quick, s.set);
  ps.by = AGES[s.age];
  return extend(ps, s);
}

/* ---------- Classement des pastilles : principe du Farnsworth D-15 ----------
   Coordonnées u*, v* des pastilles et cotation de Vingrys et King-Smith (1988). */
const CAPS = [[-21.54, -38.39], [-23.26, -25.56], [-22.41, -15.53], [-23.11, -7.45], [-22.45, 1.1], [-21.67, 7.35], [-14.08, 18.74], [-2.72, 28.13], [14.84, 31.13], [23.87, 26.35], [31.82, 14.76], [31.42, 6.99], [29.79, .1], [26.64, -9.38], [22.92, -18.65], [11.2, -24.61]];
const CAP_LMS = CAPS.map(([u, v]) => { const w = uv(WHITE), a = u / (13 * 51.57) + w[0], b = v / (13 * 51.57) + w[1], Y = .3; return mul(TO_LMS, mul(FROM_XYZ, [Y * 9 * a / (4 * b), Y, Y * (12 - 3 * a - 20 * b) / (4 * b)])); });
function scoreSort(order) {
  const seq = [0, ...order], du = [], dv = [];
  for (let i = 1; i < seq.length; i++) { du.push(CAPS[seq[i]][0] - CAPS[seq[i - 1]][0]); dv.push(CAPS[seq[i]][1] - CAPS[seq[i - 1]][1]); }
  let a = 0, b = 0;
  du.forEach((u, i) => { a += 2 * u * dv[i]; b += u * u - dv[i] ** 2; });
  const rad = t => Math.sqrt(du.reduce((x, u, i) => x + (dv[i] * Math.cos(t) - u * Math.sin(t)) ** 2, 0) / du.length);
  let t = Math.atan2(a, b) / 2, lo = rad(t), hi = rad(t + Math.PI / 2);
  if (lo > hi) { [lo, hi] = [hi, lo]; t += Math.PI / 2; }
  let angle = t * 180 / Math.PI;
  while (angle > 90) angle -= 180;
  while (angle <= -90) angle += 180;
  const C = hi / 9.234668, S = hi / lo;
  return { angle, C, S, type: C < 1.78 ? 'ok' : S < 1.8 ? 'mix' : angle > .7 && angle < 60 ? 'p' : angle <= .7 && angle > -45 ? 'd' : 't' };
}

/* ---------- Dessin ---------- */
const packs = [];
/* Remplit un disque de points de tailles variées. Le tirage ignore la figure : aucun contour ne peut la trahir. */
function pack(seed) {
  const R = rng(seed), dots = [], N = 40, cell = new Map(), space = .005;
  for (const r of [.041, .037, .033, .029, .025, .021, .018, .015, .012]) for (let k = 0; k < 3500; k++) {
    const a = R() * 6.2832, q = Math.sqrt(R()) * (1 - r), x = q * Math.cos(a), y = q * Math.sin(a), cx = (x + 1) * N / 2 | 0, cy = (y + 1) * N / 2 | 0;
    let ok = true;
    for (let i = cx - 3; i <= cx + 3 && ok; i++) for (let j = cy - 3; j <= cy + 3 && ok; j++) for (const d of cell.get(i * 99 + j) || []) if (Math.hypot(d[0] - x, d[1] - y) < d[2] + r + space) { ok = false; break; }
    if (ok) { const d = [x, y, r], key = cx * 99 + cy; dots.push(d); cell.has(key) ? cell.get(key).push(d) : cell.set(key, [d]); }
  }
  return dots;
}
const getPack = i => packs[i] ??= pack(101 + i * 7);

/* Place par défaut des figures : [x, y, échelle, rotation]. */
const place = (p, i) => {
  const q = p.parts[i], two = p.parts.length === 2, shape = q.path || isShape(q.digit);
  return q.at || (two ? shape ? [i ? .42 : -.42, 0, .39, 0] : [i ? .38 : -.38, 0, .5, 0] : [0, 0, shape ? .6 : .62, 0]);
};
/* Liste des points d'une planche : [x, y, rayon, couleur LMS, 0 = fond | 1 = figure | 2 = part visible par un daltonien, ou leurre d'un jeu]. */
function paint(p) {
  if (p.dots) return p.dots;
  const R = rng(p.seed), rot = R() * 6.2832, co = Math.cos(rot), si = Math.sin(rot);
  const cols = p.kind === 'trans' ? [p.B, p.E, p.C] : [p.B, ...(p.B2 ? [p.B2] : []), ...p.parts.map(q => q.F).filter(Boolean)];
  let mx = 0;
  for (const c of cols) for (const s of [-1, 1]) mx = Math.max(mx, ...mul(TO_RGB, move(c, 't', s * (p.shift || p.noise))));
  const k = .86 / mx, lo = p.kind === 'demo' ? .75 : p.kind === 'camo' ? .7 : .5;
  const spots = p.parts.map((q, i) => { const [x, y, s, a] = place(p, i); return { q, x, y, s, c: Math.cos(a || 0), n: Math.sin(a || 0) }; });
  return p.dots = getPack(p.seed % 4).map(([a, b, r]) => {
    const x = a * co - b * si, y = a * si + b * co;
    let c = p.B, fig = 0;
    for (const { q, x: qx, y: qy, s, c: qc, n: qn } of spots) {
      const u = (x - qx) / s, v = (y - qy) / s, X = u * qc + v * qn, Y = v * qc - u * qn;
      if (!inFigure(q, X, Y)) continue;
      fig = q.lure ? 2 : 1; c = q.F;
      if (p.kind === 'trans') { const kept = p.inner ? inPath(p.inner, X, Y) : near(GLYPH[p.alt], X, Y) < .17; c = kept ? p.C : p.E; fig = kept ? 2 : 1; }
    }
    if (p.kind === 'camo') c = move(R() < .5 ? p.B : p.B2, 't', fig ? p.shift : -p.shift);
    const f = k * (lo + (1 - lo) * R()), s = Math.exp(p.noise * (2 * R() - 1));
    return [x, y, r, [c[0] * f, c[1] * f, c[2] * f * s], fig];
  });
}

/* Dichromatie simulée : le signal du cône absent est déduit des deux autres.
   Protan et deutan : un plan, Viénot, Brettel et Mollon (1999). Tritan : deux demi-plans qui se joignent sur l'axe des gris
   et passent par les couleurs de 660 et 485 nm, Brettel, Viénot et Mollon (1997). */
const TRITAN = [[.1649, .061, 0], [.05795, .1693, .6162]].map(xyz => {
  const [l, m, s] = mul(TO_LMS, mul(FROM_XYZ, xyz)), [L, M, S] = WHITE, D = L * m - M * l;
  return [(S * m - M * s) / D, (L * s - S * l) / D, 0];
});
const LACK = {
  p: [[[0, 2.02344, -2.52581], [0, 1, 0], [0, 0, 1]]], d: [[[1, 0, 0], [.494207, 0, 1.24827], [0, 0, 1]]],
  t: TRITAN.map(s => [[1, 0, 0], [0, 1, 0], s])
};
const greener = l => l[1] * WHITE[0] > l[0] * WHITE[1];                         // de quel côté des gris : 0 vers le rouge, 1 vers le vert
const SIM = { n: l => l };
for (const k in LACK) SIM[k] = l => mul(LACK[k][greener(l) ? 1 : 0] || LACK[k][0], l);
/* La même simulation pour une image entière. q : part du signal perdue, de 0 à 1. */
const matMul = (a, b) => a.map(r => [0, 1, 2].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const LIN = Float32Array.from({ length: 256 }, (_, i) => toLin(i / 255)), GAM = Uint8ClampedArray.from({ length: 4097 }, (_, i) => Math.round(255 * gamma(i / 4096)));
function simulateImage({ data, width, height }, type, q) {
  const M = [0, 1].flatMap(k => matMul(TO_RGB, matMul(LACK[type][k] || LACK[type][0], TO_LMS)).flatMap((r, i) => r.map((x, j) => q * x + (i === j ? 1 - q : 0))));
  const [a, b, c] = TO_LMS[1].map((x, j) => x * WHITE[0] - TO_LMS[0][j] * WHITE[1]), out = new ImageData(width, height), o = out.data;
  const put = v => GAM[v <= 0 ? 0 : v >= 1 ? 4096 : v * 4096 + .5 | 0];
  for (let i = 0; i < data.length; i += 4) {
    const r = LIN[data[i]], v = LIN[data[i + 1]], u = LIN[data[i + 2]], k = a * r + b * v + c * u > 0 ? 9 : 0;
    o[i] = put(M[k] * r + M[k + 1] * v + M[k + 2] * u); o[i + 1] = put(M[k + 3] * r + M[k + 4] * v + M[k + 5] * u); o[i + 2] = put(M[k + 6] * r + M[k + 7] * v + M[k + 8] * u); o[i + 3] = data[i + 3];
  }
  return out;
}
/* Degré d'atteinte (0 à 1, l'indice du bilan) -> part du signal perdu. */
const lossOf = deg => deg >= .99 ? 1 : 1 - GMAX ** -deg;
const REVEAL = ['#d4d4d4', '#161616', '#6b6b6b'];
/* sim : n, p, d, t, ou x pour montrer la solution en gris. grow(x, y, fig) : facteur de taille, pour les animations. */
function draw(cv, p, sim = 'n', grow) {
  const w = Math.max(120, Math.round((cv.clientWidth || 300) * Math.min(2, devicePixelRatio || 1))), g = cv.getContext('2d'), h = w / 2;
  if (cv.width !== w || cv.height !== w) cv.width = cv.height = w; else g.clearRect(0, 0, w, w);
  for (const [x, y, r, l, fig] of paint(p)) {
    const f = grow ? grow(x, y, fig) : 1;
    if (f <= 0) continue;
    g.fillStyle = sim === 'x' ? REVEAL[fig] : css(SIM[sim](l));
    g.beginPath(); g.arc(h + x * h * .99, h + y * h * .99, r * h * f, 0, 7); g.fill();
  }
}
/* Planche purement décorative, lisible par tous : figure sombre sur fond clair. */
const deco = (seed, ground, figure, parts) => ({ kind: 'demo', noise: 0, seed, B: hex(ground), parts: parts.map(q => ({ ...q, F: hex(figure) })) });

/* ---------- Planches des jeux ---------- */
const UNIT = { p: .005, d: .005, rg: .005, t: .008 }, REACH = { p: .12, d: .12, rg: .1, t: .24 };
/* c : contraste en multiples du seuil d'une vision normale. */
function gamePlate(R, ax, c, parts) {
  const pick = a => a[R() * a.length | 0];
  let [F, B] = pair(hex(pick(ax === 't' ? COOL : WARM)), ax, Math.min(REACH[ax], c * UNIT[ax]));
  if (R() < .5) [F, B] = [B, F];
  return { kind: 'game', ax, B, parts: parts.map(q => ({ ...q, F })), noise: ax === 'rg' ? .3 : 0, seed: R() * 1e9 | 0 };
}
/* Planche inversée : la figure tient à une nuance bleu-jaune, noyée dans un mélange de points roses et verts.
   Ce mélange disparaît pour un daltonien rouge-vert, à qui la figure saute aux yeux. */
function camoPlate(R, parts, shift = .2) {
  const [B, B2] = pair(hex(['#a09a90', '#b0a080', '#a89c94'][R() * 3 | 0]), 'rg', .12);
  return { kind: 'camo', B, B2, shift, parts, noise: 0, seed: R() * 1e9 | 0 };
}

/* ---------- Finesse : repérer un écart de teinte minuscule ----------
   Couleurs entières sur 8 bits, à clarté égale, écart mesuré en CIEDE2000. Escalier bayésien par axe. */
const lab = l => { const n = mul(TO_XYZ, mul(TO_RGB, WHITE)), [x, y, z] = mul(TO_XYZ, mul(TO_RGB, l)).map((v, i) => { v /= n[i]; return v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116; }); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
function deltaE([L1, a1, b1], [L2, a2, b2]) {
  const D = Math.PI / 180, p7 = x => x ** 7, Cm = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = .5 * (1 - Math.sqrt(p7(Cm) / (p7(Cm) + 25 ** 7)));
  const x1 = a1 * (1 + G), x2 = a2 * (1 + G), C1 = Math.hypot(x1, b1), C2 = Math.hypot(x2, b2);
  const an = (b, a) => a || b ? (Math.atan2(b, a) / D + 360) % 360 : 0, h1 = an(b1, x1), h2 = an(b2, x2);
  let dh = C1 * C2 ? h2 - h1 : 0;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  let H = h1 + h2;
  if (C1 * C2) H = Math.abs(h1 - h2) <= 180 ? H / 2 : H < 360 ? H / 2 + 180 : H / 2 - 180;
  const L = (L1 + L2) / 2 - 50, C = (C1 + C2) / 2, cos = x => Math.cos(x * D);
  const T = 1 - .17 * cos(H - 30) + .24 * cos(2 * H) + .32 * cos(3 * H + 6) - .2 * cos(4 * H - 63);
  const SL = 1 + .015 * L * L / Math.sqrt(20 + L * L), SC = 1 + .045 * C, SH = 1 + .015 * C * T;
  const RT = -Math.sin(60 * Math.exp(-(((H - 275) / 25) ** 2)) * D) * 2 * Math.sqrt(p7(C) / (p7(C) + 25 ** 7));
  const l = (L2 - L1) / SL, c = (C2 - C1) / SC, h = 2 * Math.sqrt(C1 * C2) * Math.sin(dh / 2 * D) / SH;
  return Math.sqrt(l * l + c * c + h * h + RT * c * h);
}
const FINE = 24, LIMIT = 12, lum = l => mul(TO_XYZ, mul(TO_RGB, l))[1];
const GROUND = [[150, 150, 150], [168, 148, 128], [128, 152, 160], [152, 140, 160]];
let sets = null;
/* Pour chaque fond et chaque axe, les couleurs affichables rangées par écart croissant. */
function fineSets() {
  return sets ??= GROUND.map(g => {
    const G = fromRgb(g), Lg = lab(G), Y = lum(G), o = {};
    for (const ax of ['rg', 't']) for (const sg of [1, -1]) {
      const seen = new Map();
      for (let k = 0; k < 90; k++) {
        const t = sg * (ax === 't' ? .012 : .0025) * 1.055 ** k, m = move(G, ax, t), f = Y / lum(m), c = mul(TO_RGB, m.map(x => x * f));
        if (c.some(x => x < 0 || x > 1)) break;
        const e = c.map(v => 255 * gamma(v));
        let best = null, low = 1e9;
        for (let b = 0; b < 8; b++) {
          const q = e.map((v, i) => b >> i & 1 ? Math.ceil(v) : Math.floor(v));
          if (q.join() === g.join()) continue;
          const l = lab(fromRgb(q)), z = Math.hypot(...q.map((v, i) => v - e[i])) + 12 * Math.max(0, Math.abs(l[0] - Lg[0]) - .15);
          if (z < low && Math.abs(l[0] - Lg[0]) < .25) { low = z; best = { rgb: q, e: deltaE(Lg, l) }; }
        }
        if (best) seen.set(best.rgb.join(), best);
      }
      o[ax + sg] = [...seen.values()].sort((a, b) => a.e - b.e);
    }
    return o;
  });
}
const closest = (list, e) => list.reduce((a, b) => Math.abs(Math.log(b.e / e)) < Math.abs(Math.log(a.e / e)) ? b : a);
const TAU = Array.from({ length: 46 }, (_, i) => .25 * 1.095 ** i);        // seuils envisagés, de 0,25 à 15 ΔE
const pFind = (e, t) => 1 / 9 + (1 - 1 / 9 - .03) * phi(Math.log(e / t) / .4);
/* Loi a posteriori du seuil sur chaque axe, d'après les cases touchées. */
function finePost(seed, picks) {
  const post = { rg: TAU.map(t => Math.exp(-(Math.log(t / 1.3) ** 2) / 3)), t: TAU.map(t => Math.exp(-(Math.log(t / 1.6) ** 2) / 3)) };
  picks.forEach((pick, i) => {
    const q = trialFrom(seed, i, post), ok = pick === q.pos;
    post[q.ax] = post[q.ax].map((w, j) => w * (ok ? pFind(q.e, TAU[j]) : 1 - pFind(q.e, TAU[j])));
    const s = post[q.ax].reduce((a, b) => a + b);
    post[q.ax] = post[q.ax].map(w => w / s);
  });
  const stats = p => { const s = p.reduce((a, b) => a + b), m = p.reduce((a, w, j) => a + w * Math.log(TAU[j]), 0) / s; return { m, v: p.reduce((a, w, j) => a + w * (Math.log(TAU[j]) - m) ** 2, 0) / s }; };
  const a = stats(post.rg), b = stats(post.t);
  return { post, rg: Math.exp(a.m), t: Math.exp(b.m), m: (a.m + b.m) / 2, sd: Math.sqrt(a.v + b.v) / 2, tau: Math.exp((a.m + b.m) / 2) };
}
function trialFrom(seed, i, post) {
  const R = rng(seed ^ (i + 1) * 104729), ax = i % 2 ? 't' : 'rg', g = (i >> 1) % 4, p = post[ax], s = p.reduce((a, b) => a + b), m = p.reduce((a, w, j) => a + w * Math.log(TAU[j]), 0) / s;
  const want = i < 2 ? 6 : Math.exp(m) * 1.25, list = fineSets()[g][ax + (R() < .5 ? 1 : -1)], c = closest(list, want);
  return { ax, g, rgb: c.rgb, e: c.e, pos: R() * 9 | 0 };
}
const fineTrial = (seed, picks) => trialFrom(seed, picks.length, finePost(seed, picks).post);
const fineFloor = () => Math.min(...fineSets().flatMap(o => Object.values(o).map(l => l[0].e)));

/* ---------- Comparaison des joueurs d'un duel ----------
   Loi du degré de chacun (0 = vision normale), puis probabilité que l'un dépasse l'autre. */
function compare(players, withFine) {
  const rows = players.map(p => {
    const ps = replay(p.st), v = verdict(ps, p.st.answers, p.st.caps?.order ? scoreSort(p.st.caps.order) : null), w = infer(ps, p.st.answers).w, bin = Array(22).fill(0);
    HY.forEach((h, i) => { if (h.type !== 'g') bin[h.type === 'n' ? 0 : 1 + Math.round((Math.min(1, h.d) - .15) / .05)] += w[i]; });
    const T = bin.reduce((a, b) => a + b) || 1, valid = v.key !== 'bad' && v.key !== 'g', hit = valid && v.key !== 'n', good = p.st.answers.slice(0, ps.base).map((a, i) => outcome(ps[i], a));
    let run = 0, streak = 0;
    for (const ok of good) { run = ok ? run + 1 : 0; streak = Math.max(streak, run); }
    return { name: p.name, p, v, valid, hit, bin: bin.map(x => x / T), mean: hit ? v.deg.mean : 0, score: good.filter(Boolean).length, streak, base: ps.base, fine: withFine ? finePost(p.st.seed, p.fine) : null };
  });
  const over = (a, b) => { let s = 0; a.bin.forEach((x, i) => b.bin.forEach((y, j) => s += x * y * (i > j ? 1 : i === j ? .5 : 0))); return s; };
  const finer = (a, b) => phi((b.fine.m - a.fine.m) / Math.hypot(a.fine.sd, b.fine.sd));
  const dal = [...rows].sort((a, b) => b.valid - a.valid || b.hit - a.hit || b.mean - a.mean), hits = dal.filter(x => x.hit);
  const topD = hits.filter((x, i) => !i || over(hits[0], x) < .75);
  const fin = withFine ? [...rows].sort((a, b) => a.fine.m - b.fine.m) : [], topF = fin.filter((x, i) => !i || finer(fin[0], x) < .75);
  return { rows, dal, hits, topD, fin, topF, sure: hits.length > 1 && topD.length === 1 ? over(hits[0], hits[1]) : null };
}

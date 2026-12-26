// Shop fronts of the streets round Seoul Nat'l Univ. station: data/snu-station/fronts/<area>.json -> public/data/storefronts/<area>.json
//   node scripts/snu-station/fronts.mjs                         checks every area and writes the small files the game reads
//   node scripts/snu-station/fronts.mjs --draft AREA WALLS.json  first draft of an area from the names of its shops (WALLS.json: walls.mjs).
//                                                                Walls that are in the file already are kept.
//   node scripts/snu-station/fronts.mjs --list AREA WALLS.json   walls of an area with their shops, and what stands there now
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { HOODS, KINDS, LAMPS, OUT, S, WINDOWS, rnd } from '../../public/props-ext/storefront-kit.js';
import { FILES } from '../../public/props-ext/storefronts.js';
import { LINE } from '../../public/props-ext/sharosu-gil.js';
const root = new URL('../../', import.meta.url), src = a => new URL(`data/snu-station/fronts/${a}.json`, root), dst = a => new URL(`public/data/storefronts/${a}.json`, root);

const toLine = (x, z) => { let b = 1e9; for (let i = 1; i < LINE.length; i++) { const [ax, az] = LINE[i - 1], dx = LINE[i][0] - ax, dz = LINE[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); b = Math.min(b, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return b; };
/** Which area a wall belongs to. Every wall has exactly one, so two areas never touch the same shop. */
export function areaOf(x, z) {
  if (x < -2760 || x > -1480 || z < 9120 || z > 9960) return null;
  if (x > -2246 && toLine(x, z) < 15) return 'sharosu';
  const nambu = x < -2255 ? 9440 + (x + 2300) * .11 : 9490 + (x + 2150) * .49; // the middle of Nambusunhwan-ro
  if (x >= -1990) return 'nakseongdae';
  if (z < nambu) return 'north';
  return x < -2255 ? 'gwanak-west' : 'station-back';
}

// What the name of a shop says about its front. First match counts. The choice is an estimate.
const RULES = [
  [/주점|포차|호프|맥주|비어|펍|pub|beer|술집|와인|칵테일|바$|bar/i, ['pub', 'dark', 'izakaya']], [/이자카야|사케|오뎅|꼬치|야키|스시|초밥|라멘|돈카츠|돈까스|우동|소바|텐동|규동|일식|참치/, ['izakaya', 'noodle']],
  [/카페|커피|coffee|cafe|디저트|베이커리|제과|빵|케이크|와플|로스터|찻집|티/i, ['cafe', 'painted', 'brick', 'bistro']], [/파스타|스테이크|비스트로|키친|다이닝|피자|버거|타코|쿠바|멕시|브런치|레스토랑|pasta|kitchen/i, ['bistro', 'painted', 'brick']],
  [/고기|갈비|삼겹|곱창|막창|구이|숯불|정육|한우|족발|보쌈|닭|치킨|오리|돼지|양꼬치|회|수산|횟집|낙지|조개|쭈꾸미/, ['grill', 'grill', 'pub', 'noodle']], [/분식|떡볶이|김밥|순대|튀김|만두|토스트|도시락|핫도그/, ['snack']],
  [/국수|냉면|칼국수|쌀국수|면|국밥|찌개|해장국|설렁탕|백반|식당|밥|찜|탕|집$|옥$|가$/, ['noodle', 'old', 'grill']], [/편의점|GS25|CU|세븐|이마트|미니스톱|은행|부동산|공인중개|사무|병원|의원|치과|한의원|약국|학원|교회|법무|세무|통신|텔레콤|휴대폰|PC|피씨/i, ['clean', 'none', 'none']],
  [/옷|패션|의류|빈티지|소품|문구|꽃|플라워|안경|가방|신발|액세/, ['shop', 'painted', 'cafe']], [/미용|헤어|네일|hair|nail|바버|이용|피부|뷰티/i, ['shop', 'dark', 'clean']], [/세탁|수선|철물|열쇠|마트|슈퍼|상회|청과|방앗간|떡/, ['old', 'shop']],
];
const TINT = {
  izakaya: ['#3d2517', '#4a2d1b', '#2a1c14', '#5a2f1c'], pub: ['#1d1d1f', '#23262b', '#2d1f1c'], cafe: ['#e8e2d5', '#d9cdb8', '#f0ede6', '#c9b9a3'], painted: ['#58b7b2', '#d9a13b', '#3f6fa3', '#c2543f', '#7f9f7a', '#e0b7b0', '#5b4a86'],
  bistro: ['#24443a', '#2b3a4f', '#5a2430', '#3a3a36'], brick: ['#8a4530', '#9c5a40', '#6e3b2e'], grill: ['#8b8d8c', '#6b6e6f', '#a19a8d'], snack: ['#e9e6dc', '#f2dfae'], noodle: ['#b98a52', '#9a6e3e', '#7d5531'],
  shop: ['#f0eee8', '#dcdad2', '#cfd8d6', '#e7ddd0'], old: ['#b9b3a4', '#a8aca4', '#c9c0ae'], clean: ['#b7b2a8', '#c6c4be', '#8f9293'], dark: ['#2a2c2f', '#3a3532', '#23292c'],
};
const HC = { cloth: ['#d8cfbd', '#24443a', '#7a2c2c', '#33506b', '#c89b3c', '#4a4a48'], stripes: ['#c4352b', '#2f6f4f', '#2f5f9a'], metal: ['#262729', '#7d8a92', '#5f87a0', '#7a4a34', '#3f6b5a'], shingle: ['#3a3a3c', '#5a4a3f', '#4c5258'], flat: ['#1b1c1e', '#2b2420', '#8a8c8c'] };
export function draft(w) {
  const base = Math.abs(Math.round(w.at[0] * 7 + w.at[1] * 13)) % 9973, h = (i, k) => rnd(base * .37 + i * 5.1, k), pick = (l, v) => l[Math.floor(v * l.length)], tall = w.top > 32;
  let last = null;
  return w.shops.map((names, i) => {
    let kind = null;
    for (const n of names) for (const [re, kinds] of RULES) if (!kind && re.test(n)) kind = pick(kinds, h(i, 1));
    if (!kind && names.length) kind = pick(['shop', 'painted', 'old', 'dark', 'clean', 'none'], h(i, 1));
    // a wide shop runs over the next bay too; other bays without a name keep the game's front or get a plain old one
    if (!kind) { if (last && h(i, 2) < .45) return { ...last, out: [] }; kind = tall || h(i, 3) < .5 ? 'none' : pick(['old', 'grill', 'shop', 'noodle', 'brick', 'dark'], h(i, 4)); }
    if (kind === 'none') { last = null; return null; }
    const o = { k: kind, c: pick(TINT[kind], h(i, 5)) }, d = KINDS[kind];
    let hood = d.hood; if (h(i, 6) < .25) hood = hood ? 'none' : pick(['cloth', 'metal', 'flat'], h(i, 7)); if (hood !== d.hood) o.hood = hood; if (hood && hood !== 'none') o.hc = pick(HC[hood], h(i, 8));
    const out = d.out.filter((_, j) => h(i, 10 + j) < .7); if (h(i, 14) < .25) out.push(pick(['banner', 'tub', 'menu', 'crates', 'deck'], h(i, 15))); o.out = out;
    last = o; return o;
  });
}

const HEX = /^#[0-9a-f]{6}$/i, FIELD = { k: v => v in KINDS, wall: v => v in S, top: v => v === null || v in S, win: v => WINDOWS.includes(v), hood: v => v === null || v === 'none' || HOODS.includes(v), lamp: v => v === null || LAMPS.includes(v), out: v => Array.isArray(v) && v.every(t => OUT.includes(t)), sill: v => v >= 0 && v <= 1.3, deep: v => v >= .4 && v <= 1.5 };
export function check(area, j) {
  const seen = [], bad = [];
  for (const w of j.walls) {
    const at = `${area} ${w.at}`;
    if (areaOf(...w.at) !== area) bad.push(`${at}: belongs to ${areaOf(...w.at)}`);
    if (!(w.face >= 0 && w.face <= 360) || !w.bays?.length) bad.push(`${at}: face or bays missing`);
    if (!w.note) bad.push(`${at}: note missing (what was looked at, or "estimate")`);
    if (seen.some(q => Math.hypot(q.at[0] - w.at[0], q.at[1] - w.at[1]) < .6 && Math.abs(q.face - w.face) < 20)) bad.push(`${at}: twice`);
    seen.push(w);
    for (const o of w.bays || []) if (o) { if (!o.k) bad.push(`${at}: a bay without k`); for (const [k, v] of Object.entries(o)) if (!(FIELD[k] ? FIELD[k](v) : ['c', 'c2', 'hc', 'tc', 'trim', 'pc', 'bc', 'lc'].includes(k) && HEX.test(v))) bad.push(`${at}: ${k} = ${JSON.stringify(v)}`); }
  }
  return bad;
}
// one line a wall, so that two people's changes show as single lines
export const print = j => '{\n' + Object.entries(j).filter(([k]) => k !== 'walls').map(([k, v]) => JSON.stringify(k) + ': ' + JSON.stringify(v) + ',\n').join('') + '"walls": [\n' + j.walls.map(w => JSON.stringify(w)).join(',\n') + '\n]\n}\n';
export const small = j => JSON.stringify({ walls: j.walls.filter(w => w.bays.some(Boolean)).map(({ at, face, bays }) => ({ at, face, bays })) }) + '\n';

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [mode, area, file] = process.argv.slice(2);
  if (mode === '--draft' || mode === '--list') {
    const walls = JSON.parse(fs.readFileSync(file)).filter(w => areaOf(...w.at) === area), j = JSON.parse(fs.readFileSync(src(area)));
    const has = w => j.walls.find(q => Math.hypot(q.at[0] - w.at[0], q.at[1] - w.at[1]) < .6 && Math.abs(q.face - w.face) < 20);
    if (mode === '--list') for (const w of walls) console.log(JSON.stringify(w.at), 'face', w.face, 'top', w.top, 'bay', w.w, w.shops.map((s, i) => `[${s.join(', ')}: ${has(w)?.bays[i]?.k || '-'}]`).join(' '));
    else {
      let added = 0; for (const w of walls) if (!has(w)) { const bays = draft(w); if (bays.some(Boolean)) { j.walls.push({ at: w.at, face: w.face, bays, note: 'estimate' }); added++; } }
      fs.writeFileSync(src(area), print(j)); console.log(area, added, 'walls added,', j.walls.length, 'in all');
    }
  }
  if (mode !== '--list') for (const a of FILES) {
    const j = JSON.parse(fs.readFileSync(src(a))), bad = check(a, j); if (bad.length) { console.error(bad.slice(0, 20).join('\n')); process.exitCode = 1; continue; }
    fs.writeFileSync(dst(a), small(j)); console.log(a, j.walls.length, 'walls', j.walls.flatMap(w => w.bays).filter(Boolean).length, 'fronts', (fs.statSync(dst(a)).size / 1024).toFixed(0) + ' KB');
  }
}

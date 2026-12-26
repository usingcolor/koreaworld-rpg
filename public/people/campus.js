// University students around the campuses of Seoul: where the campuses are, and the department jacket ("gwajam") each one wears.
// Read by walkers.js (the far crowd), street.js (the citizens), npc/npc.js (who walks there) and scripts/people/campus-jackets.mjs,
// which paints one picture of `jacket-varsity` for every row. No THREE, no page.
//
// Places: main buildings and gates of public/data/landmarks-meta.json and the official bus stops of data/bus/routes/seoul. `r` is a circle about as
// large as the grounds, not their outline (simplified).
// Colours: ESTIMATED from the colour each university is known by, unless `seen` says where it comes from. Real jackets differ by
// department and year. The lettering is the plain English name in a plain block type: no emblem and no real design is copied.
// `town`: a student quarter away from the grounds, with the share of students there (estimate): the station and Nokdu street of Seoul National.
// Shares and hours are estimates too, nobody has counted them. Known is only the habit: the university's colour, capital letters on
// the chest, the English name in an arc on the back, most of all in early spring and late autumn
// (https://en.wikipedia.org/wiki/Gwa-jam). Military cadets wear uniform and graduate schools have no such jacket: not listed.
const WHITE = '#e9e6de', CREAM = '#ddd3bd', GREY = '#a9abae', BLACK = '#1c1c1f', GOLD = '#cfae62';
// The Korean name stands behind each row: the game never shows it. id, letters on the back, on the chest, [lat, lon, r] of every campus, body, sleeves, more
const row = (id, back, chest, at, body, sleeve = WHITE, more = {}) => ({ id, back, chest, at, body, sleeve, ink: WHITE, under: 'UNIVERSITY', ...more });
export const SCHOOLS = [
  row('snu', "SEOUL NAT'L", 'S', [[37.4640, 126.9510, 620], [37.4545, 126.9510, 560], [37.5800, 126.9992, 260]], '#16284f', WHITE, { town: [[37.4812, 126.9527, 260, .5], [37.4705, 126.9370, 240, .6]] }), // 서울대학교
  row('yonsei', 'YONSEI', 'Y', [[37.5648, 126.9385, 620]], '#123c8f', WHITE, { seen: 'blue, https://namu.moe/w/%EA%B3%BC%EC%9E%A0' }), // 연세대학교
  row('korea', 'KOREA', 'K', [[37.5893, 127.0325, 560]], '#7d1228', WHITE, { seen: 'crimson, https://namu.moe/w/%EA%B3%BC%EC%9E%A0' }), // 고려대학교
  row('ewha', 'EWHA', 'E', [[37.5618, 126.9468, 420]], '#00462a', WHITE, { women: true, seen: 'https://ewha.ac.kr/ewhaen/intro/ui-si04.do' }), // 이화여자대학교
  row('sogang', 'SOGANG', 'SG', [[37.5509, 126.9405, 330]], '#8a1b26', GREY), // 서강대학교
  row('hongik', 'HONGIK', 'H', [[37.5510, 126.9252, 300]], '#1b2135', CREAM), // 홍익대학교
  row('skku', 'SUNGKYUNKWAN', 'S', [[37.5875, 126.9942, 330]], '#11402f', CREAM), // 성균관대학교
  row('hanyang', 'HANYANG', 'HY', [[37.5568, 127.0452, 420]], '#17407c', WHITE), // 한양대학교
  row('cau', 'CHUNG-ANG', 'CAU', [[37.5053, 126.9572, 330]], '#1b3f86', WHITE), // 중앙대학교
  row('khu', 'KYUNG HEE', 'KH', [[37.5962, 127.0522, 430]], '#6d1631', CREAM), // 경희대학교
  row('hufs', 'HUFS', 'H', [[37.5971, 127.0588, 240]], '#15304a', GREY, { under: 'FOREIGN STUDIES' }), // 한국외국어대학교
  row('uos', 'UOS', 'UOS', [[37.5831, 127.0593, 400]], '#123f80', WHITE, { under: 'UNIVERSITY OF SEOUL' }), // 서울시립대학교
  row('konkuk', 'KONKUK', 'KU', [[37.5415, 127.0772, 480]], '#0f5236', WHITE), // 건국대학교
  row('dongguk', 'DONGGUK', 'D', [[37.5580, 126.9997, 330]], '#1f1f22', GREY, { ink: '#e08a3a' }), // 동국대학교
  row('kookmin', 'KOOKMIN', 'K', [[37.6112, 126.9966, 320]], '#184a8a', WHITE), // 국민대학교
  row('soongsil', 'SOONGSIL', 'SSU', [[37.4963, 126.9577, 340]], '#174a66', WHITE), // 숭실대학교
  row('sejong', 'SEJONG', 'SJ', [[37.5507, 127.0740, 290]], '#8c1c33', WHITE), // 세종대학교
  row('kwangwoon', 'KWANGWOON', 'KW', [[37.6198, 127.0594, 270]], '#5f1c2c', CREAM), // 광운대학교
  row('myongji', 'MYONGJI', 'MJ', [[37.5805, 126.9232, 260]], '#1a3466', GREY), // 명지대학교
  row('sangmyung', 'SANGMYUNG', 'SM', [[37.6022, 126.9552, 220]], '#0e207f', WHITE, { seen: 'https://www.smu.ac.kr/kor/intro/uiColor.do' }), // 상명대학교
  row('sungshin', 'SUNGSHIN', 'S', [[37.5911, 127.0217, 220], [37.6306, 127.0252, 170]], '#4a3180', WHITE, { women: true, seen: 'violet, https://www.sungshin.ac.kr/main_eng/15015/subview.do' }), // 성신여자대학교
  row('sookmyung', 'SOOKMYUNG', 'SM', [[37.5453, 126.9645, 250]], '#1c3f8c', WHITE, { women: true }), // 숙명여자대학교
  row('dongduk', 'DONGDUK', 'DD', [[37.6064, 127.0420, 200]], '#6e1f3a', WHITE, { women: true }), // 동덕여자대학교
  row('duksung', 'DUKSUNG', 'DS', [[37.6518, 127.0160, 280]], '#7a2740', CREAM, { women: true }), // 덕성여자대학교
  row('swu', "SEOUL WOMEN'S", 'SW', [[37.6276, 127.0912, 350]], '#7b2433', WHITE, { women: true }), // 서울여자대학교
  row('seoultech', 'SEOULTECH', 'ST', [[37.6322, 127.0785, 440]], '#1a3a6b', WHITE), // 서울과학기술대학교
  row('hansung', 'HANSUNG', 'HS', [[37.5825, 127.0107, 190]], '#1c3564', WHITE), // 한성대학교
  row('seokyeong', 'SEOKYEONG', 'SK', [[37.6148, 127.0128, 220]], '#24427a', GREY), // 서경대학교
  row('sahmyook', 'SAHMYOOK', 'SYU', [[37.6428, 127.1058, 380]], '#1d4b7d', WHITE), // 삼육대학교
  row('catholic', 'CATHOLIC', 'C', [[37.5861, 127.0050, 180], [37.5006, 127.0060, 200]], '#1c3f7a', WHITE, { seen: 'blue, https://www.catholic.ac.kr/en/about/symbol.do' }), // 가톨릭대학교
  row('snue', 'SNUE', 'S', [[37.4895, 127.0158, 210]], '#22503f', CREAM, { under: 'EDUCATION' }), // 서울교육대학교
  row('knsu', 'KNSU', 'K', [[37.5195, 127.1311, 240]], '#1b4486', WHITE, { under: 'SPORT UNIVERSITY' }), // 한국체육대학교
  row('karts', 'K-ARTS', 'K', [[37.6058, 127.0578, 300]], '#202024', BLACK, { under: 'SCHOOL OF ARTS' }), // 한국예술종합학교
  row('chongshin', 'CHONGSHIN', 'C', [[37.4895, 126.9665, 180]], '#1d3a66', WHITE), // 총신대학교
  row('skhu', 'SKHU', 'S', [[37.4878, 126.8252, 190]], '#4a1f3a', CREAM), // 성공회대학교
  row('kgu', 'KYONGGI', 'K', [[37.5652, 126.9618, 160]], '#1c3f78', GREY), // 경기대학교
  row('mtu', 'METHODIST', 'M', [[37.5673, 126.9620, 110]], '#3a2233', CREAM), // 감리교신학대학교
  row('gcu', 'GANGSEO', 'GS', [[37.5489, 126.8540, 160]], '#1f4a5e', WHITE), // 강서대학교
  row('puts', 'PRESBYTERIAN', 'P', [[37.5498, 127.1035, 170]], '#23324f', CREAM), // 장로회신학대학교
  row('chugye', 'CHUGYE', 'C', [[37.5627, 126.9545, 120]], '#28282c', GREY), // 추계예술대학교
  row('kbu', 'KOREAN BIBLE', 'KBU', [[37.6485, 127.0640, 130]], '#1f3f63', WHITE), // 한국성서대학교
  row('scu', 'CHRISTIAN', 'SCU', [[37.6028, 126.9094, 130]], '#2a3558', CREAM, { under: 'SEOUL' }), // 서울기독대학교
  row('hyu', 'HANYOUNG', 'HY', [[37.4965, 126.8513, 120]], '#21456b', GREY), // 서울한영대학교
  row('dongyang', 'DONGYANG', 'DY', [[37.5000, 126.8680, 170]], '#1b4a7c', WHITE), // 동양미래대학교
  row('mjc', 'MYONGJI', 'MJC', [[37.5845, 126.9250, 160]], '#24386a', WHITE, { under: 'COLLEGE' }), // 명지전문대학
  row('baewha', 'BAEWHA', 'B', [[37.5789, 126.9655, 110]], '#5b2140', WHITE, { women: true }), // 배화여자대학교
  row('shu', 'SAHMYOOK', 'SH', [[37.5889, 127.0657, 100]], '#1f5a6b', WHITE, { under: 'HEALTH UNIVERSITY' }), // 삼육보건대학교
  row('snjc', "SEOUL WOMEN'S", 'SN', [[37.5966, 126.9480, 100]], '#2a4f7a', WHITE, { women: true, under: 'COLLEGE OF NURSING' }), // 서울여자간호대학교
  row('seoil', 'SEOIL', 'SI', [[37.5868, 127.0975, 180]], '#1f3d70', WHITE), // 서일대학교
  row('sewc', 'SOONGEUI', 'SE', [[37.5581, 126.9870, 110]], '#5a1d38', CREAM, { women: true }), // 숭의여자대학교
  row('induk', 'INDUK', 'ID', [[37.6312, 127.0551, 220]], '#1e4c84', WHITE), // 인덕대학교
  row('hywoman', "HANYANG WOMEN'S", 'HY', [[37.5583, 127.0505, 120]], '#23407a', CREAM, { women: true }), // 한양여자대학교
  row('kopo', 'POLYTECH', 'KP', [[37.5499, 126.8425, 140], [37.5311, 126.9983, 120]], '#1f3b66', GREY, { under: 'KOREA' }), // 한국폴리텍대학
  row('baekseok', 'BAEKSEOK', 'BU', [[37.4811, 126.9969, 100]], '#1f1f24', GOLD, { under: 'ARTS UNIVERSITY' }), // 백석예술대학교
  row('jeonghwa', 'JEONGHWA', 'JH', [[37.5597, 126.9833, 90]], '#2a2430', GREY, { under: 'ARTS UNIVERSITY' }), // 정화예술대학교
];
export const schoolOf = id => SCHOOLS.find(s => s.id === id) || null;

// The map: metres east and south of City Hall, as everywhere in the game.
const X = lon => (lon - 126.978) * 88237.38, Z = lat => (37.5665 - lat) * 110950;
export const SITES = SCHOOLS.flatMap(s => [...s.at, ...(s.town || [])].map(([lat, lon, r, k = 1]) => ({ school: s, x: X(lon), z: Z(lat), r, k })));

const REACH = 550;          // metres beyond the grounds where its students are still seen: the station, the food streets (estimate)
export const reachOf = site => Math.min(REACH, 150 + site.r);          // a small college fills no quarter
// how much of a campus somebody at (x, z) is in: k (1) on the grounds, falling to 0 at the end of its reach
export function pull(site, x, z) { const d = Math.hypot(site.x - x, site.z - z) - site.r; return site.k * (d <= 0 ? 1 : Math.max(0, 1 - d / reachOf(site))); }
// the campuses that can be seen from here, the strongest first. extra: metres to look ahead
export function around(x, z, extra = 0, most = 3) {
  const found = []; for (const s of SITES) { const d = Math.hypot(s.x - x, s.z - z) - s.r - reachOf(s) - extra; if (d < 0) found.push([d, s]); }
  return found.sort((a, b) => a[0] - b[0]).slice(0, most).map(f => f[1]);
}
// whose student somebody at this spot is, by one number from 0 to 1. A college for women has no men in its jacket.
export function schoolAt(x, z, female, u, list = SITES) {
  let all = 0; const mine = []; for (const s of list) { if (s.school.women && !female) continue; const k = pull(s, x, z) * s.r; if (k > 0) { all += k; mine.push([s.school, k]); } }
  let q = u * all; for (const [s, k] of mine) if ((q -= k) <= 0) return s; return mine.at(-1)?.[0] || null;
}

// How many of the students around a campus have their jacket on, by the degrees outside. Early spring and late autumn are its season;
// in hard frost long padded coats go over or instead of it, in summer it stays at home (estimates).
const WORN = [[-10, .12], [-3, .2], [4, .3], [9, .36], [16, .34], [20, .18], [24, .03], [26, 0]];
export function wearing({ season, temp } = {}) {
  const t = Number.isFinite(temp) ? temp : season === 'w' ? 1 : season === 's' ? 28 : 14, i = WORN.findIndex(p => t < p[0]); if (i <= 0) return WORN.at(i)[1];
  const [a, x] = WORN[i - 1], [b, y] = WORN[i]; return x + (y - x) * (t - a) / (b - a);
}
// How many of the grown up people walking there are students. Fewer at night and at weekends, about half in the holidays (estimates:
// lectures run from March to the middle of June and from September to the middle of December).
export const holidays = (month, day) => month === 1 || month === 2 || month === 7 || month === 8 || month === 6 && day > 21 || month === 12 && day > 21;
export function students(k, { hour = 14, weekend = false, off = false } = {}) {
  const h = hour < 6 ? .35 : hour < 8 ? .4 : hour < 19 ? 1 : hour < 23 ? .8 : .5; return .85 * k * h * (weekend ? .6 : 1) * (off ? .6 : 1);
}
export const strongest = (x, z) => { let k = 0; for (const s of SITES) k = Math.max(k, pull(s, x, z)); return k; };

// Dresses a look of wardrobe.js in the jacket of a school: what is under it is plain, the rest stays as it was.
const UNDER = ['#e9e6df', '#8b8d90', '#2a2c31', '#cfcac0', '#55585e'], BAGS = ['#1c1d20', '#23304a', '#3b3f47', '#55585e'];
export function wearJacket(look, school, n, piece, cold = false) {
  const legs = look.wear.filter(w => /^(jeans|slacks|chinos|cargo|jogger|sweatpants|track-pants|leggings|skirt|shorts)/.test(w.name)); if (!legs.length) return false;          // a dress
  if (legs.some(w => /^skirt-(plaid|tiered)/.test(w.name))) legs.splice(0, 9, piece('jeans-wide', '#46597a'));          // they need a short top
  look.wear = [...legs, piece(cold ? 'sweater' : 'tee', UNDER[n % UNDER.length]), { name: 'jacket-varsity', tint: [1, 1, 1], print: school.id }];
  look.props = (look.props || []).filter(p => !/^(tie|backpack|crossbody)$/.test(p.name)); if ((n >>> 4) % 5 < 3) look.props.push({ name: 'backpack', colour: BAGS[(n >>> 8) % BAGS.length] });
  return true;
}

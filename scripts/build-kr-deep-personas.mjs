// Deterministic builder for research/seoulsim/data/kr-deep-personas.json
// Generates a 360-citizen KOSIS-stratified synthetic Korean deep persona corpus
// covering all 17 provinces (sido) and all 25 Seoul districts (gu).
// Zero external dependencies; reads only local repository reference tables.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hashStr, profile as psycheProfile } from '../public/npc/psyche.js';
import { TENURE_SIDO, TENURE_NAT, OWN_AGE, OWN_SIZE, JEONSE_SOLO, JEONSE_REST } from '../public/lib/tenure.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');

export const PERSONA_CORPUS_SCHEMA = 'koop-kr-deep-personas/1';
export const DEFAULT_CORPUS_PATH = path.join(REPO_ROOT, 'research/seoulsim/data/kr-deep-personas.json');
export const DEFAULT_SEED = 2026;
export const DEFAULT_COUNT = 360;

export const AGE_BANDS_6 = Object.freeze(['18-29', '30-39', '40-49', '50-59', '60-69', '70+']);
export const KOSIS_AGE_BAND_WEIGHTS_6 = Object.freeze({
  '18-29': 0.1549,
  '30-39': 0.1493,
  '40-49': 0.1740,
  '50-59': 0.1962,
  '60-69': 0.1762,
  '70+': 0.1494,
});

export const INCOME_TIERS = Object.freeze(['low', 'mid_low', 'mid', 'mid_high', 'high']);
export const HOUSEHOLD_TYPES = Object.freeze([
  'single_youth',
  'dual_income',
  'single_earner_family',
  'single_senior',
  'multi_gen',
  'student_jobseeker',
]);
export const HOUSING_TENURES = Object.freeze(['owner', 'jeonse', 'wolse', 'family']);

export const KOSIS_SEOUL_25GU_WEIGHTS = Object.freeze({
  '종로구': 0.0150,
  '중구': 0.0130,
  '용산구': 0.0226,
  '성동구': 0.0297,
  '광진구': 0.0361,
  '동대문구': 0.0367,
  '중랑구': 0.0405,
  '성북구': 0.0457,
  '강북구': 0.0306,
  '도봉구': 0.0326,
  '노원구': 0.0532,
  '은평구': 0.0496,
  '서대문구': 0.0328,
  '마포구': 0.0389,
  '양천구': 0.0462,
  '강서구': 0.0598,
  '구로구': 0.0422,
  '금천구': 0.0247,
  '영등포구': 0.0403,
  '동작구': 0.0406,
  '관악구': 0.0513,
  '서초구': 0.0434,
  '강남구': 0.0587,
  '송파구': 0.0697,
  '강동구': 0.0461,
});

export const SEOUL_25_GU = Object.freeze(Object.keys(KOSIS_SEOUL_25GU_WEIGHTS));

const SIDO_TO_TENURE_KEY = Object.freeze({
  '서울': 'seoul', '부산': 'busan', '대구': 'daegu', '인천': 'incheon',
  '광주': 'gwangju', '대전': 'daejeon', '울산': 'ulsan', '세종': 'sejong',
  '경기': 'gyeonggi', '강원': 'gangwon', '충북': 'chungbuk', '충남': 'chungnam',
  '전북': 'jeonbuk', '전남': 'jeonnam', '경북': 'gyeongbuk', '경남': 'gyeongnam',
  '제주': 'jeju',
});

const INTERVIEW_QUESTIONS = Object.freeze([
  ['life', '삶의 이야기'],
  ['housing', '주거와 주거비'],
  ['household', '가구와 돌봄'],
  ['commute', '출퇴근과 일과'],
  ['work', '일과 소득'],
  ['social', '관계와 외로움'],
  ['values', '핵심 가치'],
  ['trust', '이웃 신뢰'],
  ['outlook', '물가와 전망'],
  ['wish', '동네 바람'],
]);

const BANNED_PUNCT_RE = new RegExp('[' + String.fromCharCode(0x2013, 0x2014, 0x00b7) + ']', 'g');
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f-\x9f\ufeff]/g;

function cleanZero(v) {
  return Object.is(v, -0) || v === 0 ? 0 : v;
}

function roundN(v, digits = 4) {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** digits;
  return cleanZero(Math.round(v * f) / f);
}

function cl(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function scrubText(s, maxLen = 260) {
  let out = String(s ?? '');
  if (typeof out.toWellFormed === 'function') out = out.toWellFormed();
  out = out.replace(BANNED_PUNCT_RE, ',').replace(CONTROL_CHAR_RE, ' ').replace(/\s+/g, ' ').trim();
  if (out.length <= maxLen) return out;
  let end = maxLen;
  if (end > 0) {
    const code = out.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  }
  return out.slice(0, Math.max(0, end)).trim();
}

function u01(key) {
  return (hashStr(String(key)) >>> 0) / 4294967296;
}

function pickWeighted(weights, u) {
  let tot = 0;
  for (let i = 0; i < weights.length; i++) tot += Math.max(0, weights[i] || 0);
  if (tot <= 0) return 0;
  const target = cl(u, 0, 0.9999999) * tot;
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += Math.max(0, weights[i] || 0);
    if (target < acc) return i;
  }
  return weights.length - 1;
}

function hamiltonApportion(weights, total, minQuota = 0) {
  const n = weights.length;
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  const quotas = new Array(n).fill(minQuota);
  const remaining = total - minQuota * n;
  if (remaining <= 0) return quotas;
  const exact = weights.map(w => (Math.max(0, w) / sumW) * remaining);
  const floors = exact.map(x => Math.floor(x));
  let used = 0;
  for (let i = 0; i < n; i++) {
    quotas[i] += floors[i];
    used += floors[i];
  }
  const rems = exact.map((x, idx) => ({ idx, rem: x - floors[idx] }));
  rems.sort((a, b) => (b.rem - a.rem) || (a.idx - b.idx));
  let k = 0;
  while (used < remaining) {
    quotas[rems[k % n].idx] += 1;
    used += 1;
    k += 1;
  }
  return quotas;
}

function computeKosisAdultTables(koreaTargets) {
  const provinces = koreaTargets.provinces;
  const reg = koreaTargets.ageStructure.registration2024;
  const bandLabels = reg.bands;
  const bandIdx = Object.fromEntries(bandLabels.map((b, i) => [b, i]));

  const sidoTotals = new Array(provinces.length).fill(0);
  const sidoBandTotals = provinces.map(() => new Array(6).fill(0));
  const sidoBandFemaleShare = provinces.map(() => new Array(6).fill(0.5));
  const natBandTotals = new Array(6).fill(0);

  for (let p = 0; p < provinces.length; p++) {
    const mArr = reg.male[p];
    const fArr = reg.female[p];
    const getBand = (label, frac = 1) => {
      const idx = bandIdx[label];
      return { m: (mArr[idx] || 0) * frac, f: (fArr[idx] || 0) * frac };
    };
    const groups = [
      [getBand('15-19', 0.4), getBand('20-24'), getBand('25-29')],
      [getBand('30-34'), getBand('35-39')],
      [getBand('40-44'), getBand('45-49')],
      [getBand('50-54'), getBand('55-59')],
      [getBand('60-64'), getBand('65-69')],
      [getBand('70-74'), getBand('75-79'), getBand('80-84'), getBand('85-89'), getBand('90-94'), getBand('95-99'), getBand('100+')],
    ];
    for (let b = 0; b < 6; b++) {
      let gm = 0;
      let gf = 0;
      for (const g of groups[b]) {
        gm += g.m;
        gf += g.f;
      }
      const tot = gm + gf;
      sidoBandTotals[p][b] = tot;
      sidoBandFemaleShare[p][b] = tot > 0 ? gf / tot : 0.5;
      sidoTotals[p] += tot;
      natBandTotals[b] += tot;
    }
  }
  const grandTotal = sidoTotals.reduce((a, b) => a + b, 0);
  const sidoShares = sidoTotals.map(v => v / grandTotal);
  const natBandShares = natBandTotals.map(v => v / grandTotal);
  return { provinces, sidoTotals, sidoShares, sidoBandTotals, sidoBandFemaleShare, natBandShares, grandTotal };
}

// Synthetic Korean surname + given name syllables (non-celebrity common combinations)
const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '류', '전', '홍', '고', '문', '양', '손', '배', '백', '허', '유', '남'];
const MALE_GIVEN_YOUNG = ['도윤', '하준', '서준', '민준', '지호', '시우', '예준', '주원', '건우', '현우', '유준', '준서', '태윤', '승현', '재윤', '우진', '민성', '지훈', '동현', '성민'];
const MALE_GIVEN_MID = ['정훈', '성훈', '영호', '상현', '재현', '동훈', '승우', '태형', '진우', '광수', '경수', '민호', '철수', '영수', '병철', '기훈', '상우', '진수', '종현', '현수'];
const MALE_GIVEN_SENIOR = ['영철', '성호', '광호', '병수', '종수', '기철', '상철', '만수', '춘식', '용호', '정식', '재철', '봉수', '덕수', '순호', '창수', '명수', '태수', '인수', '원식'];
const FEMALE_GIVEN_YOUNG = ['서연', '서윤', '지우', '하윤', '민서', '지민', '수아', '채원', '지유', '예은', '소윤', '다은', '하은', '유진', '수빈', '지원', '시은', '연우', '아린', '나연'];
const FEMALE_GIVEN_MID = ['은주', '미영', '지영', '현정', '수진', '혜진', '선영', '정아', '미선', '윤정', '은영', '영미', '경미', '성희', '소영', '진영', '보람', '효진', '민정', '현주'];
const FEMALE_GIVEN_SENIOR = ['순자', '영숙', '정숙', '미숙', '경숙', '영자', '옥순', '정자', '명숙', '혜숙', '춘자', '말숙', '현숙', '복순', '순희', '영희', '경자', '정희', '숙자', '선희'];

// Blocklist of real Korean politicians and major political figures (presidents, PMs,
// party leaders, cabinet ministers, governors, mayors, prominent sitting/former lawmakers).
// Enforced strictly so synthetic personas never collide with real Korean politicians.
export const BLOCKED_POLITICIAN_NAMES = new Set([
  // Presidents & former presidents
  '이승만', '윤보선', '박정희', '최규하', '전두환', '노태우', '김영삼', '김대중',
  '노무현', '이명박', '박근혜', '문재인', '윤석열', '이재명',
  // Prime ministers & deputy PMs / prominent ministers
  '한덕수', '김부겸', '정세균', '이낙연', '황교안', '이완구', '정홍원', '김황식',
  '정운찬', '한승수', '한명숙', '이해찬', '고건', '김석수', '이한동', '박태준',
  '김종필', '최상목', '홍남기', '강만수', '유일호', '현오석', '박재완', '윤증현',
  '김동연', '추경호', '원희룡', '한동훈', '박범계', '추미애', '조국', '이상민',
  '박진', '조태열', '강경화', '정의용', '유은혜', '박영선', '김현미', '전해철',
  '권영세', '김문수', '신원식', '김용현', '안덕근', '유인촌', '이주호', '조규홍',
  '박상우', '김완섭', '박성재', '송미령', '유상임', '오영주', '강도형', '김영호',
  '정진석', '이관섭', '김대기', '노영민', '임종석', '성태윤',
  // Party leaders, presidential candidates, metropolitan mayors & governors
  '안철수', '오세훈', '홍준표', '이준석', '유승민', '심상정', '나경원', '김기현',
  '박형준', '유정복', '김진태', '박원순', '안희정', '김경수', '김종인', '송영길',
  '손학규', '정동영', '이회창', '김무성', '최경환', '우원식', '박찬대', '권성동',
  '김민석', '정청래', '박지원', '김영록', '이철우', '박완수', '김관영', '김태흠',
  '김영환', '오영훈', '강기정', '이장우', '김두겸', '최민호', '노회찬', '권영길',
  '김근태', '이인제', '서병수', '안상수', '송철호', '염태영',
  // Prominent sitting & former National Assembly lawmakers
  '박용진', '주호영', '윤재옥', '천하람', '송언석', '윤상현', '조경태', '이인영',
  '우상호', '정성호', '고민정', '서영교', '전현희', '강훈식', '이광재', '안규백',
  '김병기', '진성준', '조정훈', '전혜숙', '김정훈', '최민희', '김태년', '김성환',
  '한정애', '남인순', '박주민', '김영주', '윤호중', '박홍근', '김교흥', '박광온',
  '홍익표', '김한규', '이탄희', '장철민', '김용민', '박성준', '이소영', '장경태',
  '전용기', '안호영', '신정훈', '서삼석', '이개호', '문진석', '어기구', '임호선',
  '송기헌', '허영', '민형배', '윤건영', '이해식', '최재형', '김태호', '윤한홍',
  '정점식', '박대출', '김도읍', '장제원', '이철규', '김석기', '김정재', '임이자',
  '이만희', '윤영석', '성일종', '박덕흠', '이종배', '배현진', '김은혜', '김재섭',
  '박정훈', '신동욱', '진종오', '유용원', '조은희', '김용태', '용혜인', '한창민',
  '김선민', '황운하', '신장식', '이해민', '김준형', '차규근', '박은정', '서왕진',
  '김재연', '윤종오', '정혜경', '전종덕', '하태경', '유의동', '최형두', '배준영',
  '김미애', '박정하', '김승수', '권영진', '주진우', '곽규택', '이헌승', '조승환',
  '허은아', '김병민', '김웅', '이언주', '한준호', '김병주', '박정', '윤후덕',
  '김주영', '박상혁', '권칠승', '이학영', '이재정', '강득구', '민병덕', '김영배',
  '오기형', '김남국', '최강욱', '김의겸', '류호정', '장혜영', '이은주', '김종대',
  '조승래', '박수현', '김종민', '황정아', '이성윤', '한병도', '김윤덕', '이춘석',
  '백혜련', '김승원', '김영진', '소병훈', '송옥주', '박지현', '김상욱', '서범수',
]);

function syntheticName(sex, ageBandIdx, slotKey) {
  const gList = sex === '남성'
    ? (ageBandIdx <= 1 ? MALE_GIVEN_YOUNG : ageBandIdx <= 3 ? MALE_GIVEN_MID : MALE_GIVEN_SENIOR)
    : (ageBandIdx <= 1 ? FEMALE_GIVEN_YOUNG : ageBandIdx <= 3 ? FEMALE_GIVEN_MID : FEMALE_GIVEN_SENIOR);
  for (let attempt = 0; attempt < 64; attempt++) {
    const salt = attempt === 0 ? '' : `:alt${attempt}`;
    const sIdx = hashStr(slotKey + salt + ':sur') % SURNAMES.length;
    const gIdx = hashStr(slotKey + salt + ':giv') % gList.length;
    const candidate = SURNAMES[sIdx] + gList[gIdx];
    if (!BLOCKED_POLITICIAN_NAMES.has(candidate)) return candidate;
  }
  return `시민${(hashStr(slotKey + ':fallback') % 9000) + 1000}`;
}

const JOB_TITLES_BY_KSCO = Object.freeze({
  '관리자': ['기업 팀장', '지점 관리자', '공공기관 과장', '프로젝트 매니저'],
  '전문가': ['소프트웨어 개발자', '간호사', '중등 교사', '회계 담당자', '연구원', '디자이너'],
  '사무': ['일반 사무직', '금융 창구 직원', '인사 총무 담당', '물류 사무 직원'],
  '서비스': ['카페 운영자', '외식 조리사', '돌봄 서비스 종사자', '미용 서비스 종사자'],
  '판매': ['유통 매장 직원', '소매점 자영업자', '영업 담당자', '온라인 판매 운영자'],
  '농림어업': ['지역 농가 경영인', '시설 원예 농부', '연안 어업 종사자'],
  '기능원': ['전기 설비 기사', '건축 시공 기술자', '자동차 정비 기사', '제빵 기술자'],
  '장치조작': ['제조 공정 기사', '시내버스 운전기사', '화물 운송 기사', '반도체 장비 기사'],
  '단순노무': ['물류 센터 직원', '시설 관리 직원', '배송 보조 직원', '환경 미화 직원'],
});

function pickSigunguType(sido, u) {
  if (sido === '서울') return 'seoul_gu';
  if (sido === '세종') return 'special_city';
  if (['부산', '대구', '인천', '광주', '대전', '울산'].includes(sido)) {
    return u < 0.86 ? 'metro_gu' : 'county_gun';
  }
  if (sido === '경기') return u < 0.90 ? 'city_si' : 'county_gun';
  if (sido === '제주') return 'city_si';
  return u < 0.62 ? 'city_si' : 'county_gun';
}

function sampleAgeInBand(bandIdx, key) {
  const ranges = [[18, 29], [30, 39], [40, 49], [50, 59], [60, 69], [70, 86]];
  const [lo, hi] = ranges[bandIdx];
  return lo + (hashStr(key + ':age') % (hi - lo + 1));
}

function sampleHouseholdType(bandIdx, employed, key) {
  const u = u01(key + ':hh');
  // Target overall 1-person household share near 0.361 (Statistics Korea 2024 Census)
  if (bandIdx === 0) {
    if (!employed) return u < 0.56 ? 'student_jobseeker' : (u < 0.86 ? 'single_youth' : 'multi_gen');
    return u < 0.56 ? 'single_youth' : (u < 0.82 ? 'dual_income' : 'multi_gen');
  }
  if (bandIdx === 1) {
    return u < 0.36 ? 'single_youth' : (u < 0.72 ? 'dual_income' : (u < 0.93 ? 'single_earner_family' : 'multi_gen'));
  }
  if (bandIdx === 2) {
    return u < 0.22 ? 'single_youth' : (u < 0.63 ? 'dual_income' : (u < 0.89 ? 'single_earner_family' : 'multi_gen'));
  }
  if (bandIdx === 3) {
    return u < 0.22 ? 'single_youth' : (u < 0.57 ? 'dual_income' : (u < 0.84 ? 'single_earner_family' : 'multi_gen'));
  }
  if (bandIdx === 4) {
    return u < 0.30 ? 'single_senior' : (u < 0.60 ? 'dual_income' : (u < 0.82 ? 'single_earner_family' : 'multi_gen'));
  }
  return u < 0.48 ? 'single_senior' : (u < 0.76 ? 'single_earner_family' : 'multi_gen');
}

function householdSizeOf(householdType, key) {
  const u = u01(key + ':fz');
  if (householdType === 'single_youth' || householdType === 'single_senior') return 1;
  if (householdType === 'student_jobseeker') return u < 0.45 ? 1 : (u < 0.75 ? 3 : 4);
  if (householdType === 'dual_income') return u < 0.42 ? 2 : (u < 0.78 ? 3 : 4);
  if (householdType === 'single_earner_family') return u < 0.35 ? 2 : (u < 0.74 ? 3 : 4);
  return u < 0.55 ? 3 : (u < 0.88 ? 4 : 5);
}

function sampleHousingTenure(sido, age, householdType, fz, key) {
  const tKey = SIDO_TO_TENURE_KEY[sido] || 'seoul';
  const base = (TENURE_SIDO[tKey] || TENURE_NAT).slice();
  const ageIdx = cl(Math.floor(age / 10) - 2, 0, 6);
  const szIdx = fz <= 1 ? 0 : (fz === 2 ? 1 : 2);
  const rent = base[1] + base[2];
  const jMult = (szIdx > 0 || ageIdx > 1) ? JEONSE_REST : (JEONSE_SOLO[ageIdx] ?? 0.65);
  const j = base[1] * jMult;
  base[0] *= Math.exp((OWN_AGE[ageIdx] ?? 0) + (OWN_SIZE[szIdx] ?? 0));
  base[1] = rent * j / (j + base[2]);
  base[2] = rent * base[2] / (j + base[2]);
  if (householdType === 'student_jobseeker' && fz >= 3) {
    base[3] += 35;
  }
  const idx = pickWeighted(base, u01(key + ':ten'));
  return HOUSING_TENURES[idx];
}

function computeIncomeAndTier(bandIdx, employed, householdType, ksco, sido, key, incMed5) {
  const medIdx = Math.min(4, bandIdx);
  let baseInc = incMed5[medIdx] || 420;
  if (sido === '서울' || sido === '경기' || sido === '세종') baseInc *= 1.12;
  else if (['전남', '강원', '경북', '전북', '제주'].includes(sido)) baseInc *= 0.89;

  if (householdType === 'single_youth' || householdType === 'single_senior') baseInc *= 0.62;
  else if (householdType === 'student_jobseeker') baseInc *= 0.42;
  else if (householdType === 'dual_income') baseInc *= 1.24;
  else if (householdType === 'multi_gen') baseInc *= 1.14;

  if (!employed) baseInc *= bandIdx >= 4 ? 0.60 : 0.52;
  else if (ksco === '관리자' || ksco === '전문가') baseInc *= 1.22;
  else if (ksco === '사무') baseInc *= 1.06;
  else if (ksco === '단순노무' || ksco === '농림어업') baseInc *= 0.78;

  // Log-normal spread deterministic from hash
  const u1 = Math.max(1e-6, u01(key + ':inc1'));
  const u2 = u01(key + ':inc2');
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const incManKrw = Math.round(cl(baseInc * Math.exp(0.32 * z), 75, 1650));

  let incomeTier = 'mid';
  if (incManKrw < 210) incomeTier = 'low';
  else if (incManKrw < 360) incomeTier = 'mid_low';
  else if (incManKrw < 560) incomeTier = 'mid';
  else if (incManKrw < 800) incomeTier = 'mid_high';
  else incomeTier = 'high';

  return { incManKrw, incomeTier };
}

function computeDsrRatio(ageBandIdx, housingTenure, incomeTier, sido, employed, key) {
  if (housingTenure === 'family' && !employed) return 0;
  let base = 0.14;
  if (housingTenure === 'jeonse') base = 0.36;
  else if (housingTenure === 'owner') base = ageBandIdx <= 3 ? 0.31 : 0.11;
  else if (housingTenure === 'wolse') base = 0.24;
  else base = 0.06;

  if (sido === '서울' || sido === '경기' || sido === '인천') base += 0.06;
  if (incomeTier === 'low' || incomeTier === 'mid_low') base += 0.05;
  if (incomeTier === 'high') base -= 0.05;
  if (ageBandIdx >= 5) base *= 0.45;
  const jitter = (u01(key + ':dsr') - 0.5) * 0.18;
  return roundN(cl(base + jitter, 0, 0.65), 3);
}

function sampleSpeechRegister(bandIdx, registers, registerAge, key) {
  const tier3 = bandIdx === 0 ? 0 : (bandIdx <= 3 ? 1 : 2);
  const w = registerAge[tier3].slice();
  if (bandIdx === 0) {
    // Allow small deterministic share of casual peer register 해체 for 18-29 so all 4 registers are represented
    w[0] = 0.09;
  } else if (bandIdx === 1) {
    w[0] = 0.03;
  }
  const idx = pickWeighted(w, u01(key + ':reg'));
  return registers[idx];
}

function sampleHobbies(bandIdx, hobbies, hobbyAge, key) {
  const tier3 = bandIdx === 0 ? 0 : (bandIdx <= 3 ? 1 : 2);
  const baseW = hobbyAge[tier3].slice();
  const count = u01(key + ':hcnt') < 0.55 ? 2 : 3;
  const picked = [];
  const w = baseW.slice();
  for (let k = 0; k < count; k++) {
    const idx = pickWeighted(w, u01(`${key}:hob:${k}`));
    picked.push(hobbies[idx]);
    w[idx] = 0;
  }
  return picked;
}

function computeBoundedRationality(b5Obj, psycheObj, age, incomeTier, dsrRatio, nunchi, register, key) {
  const sig = v => 1 / (1 + Math.exp(-v));
  const O = sig(b5Obj.O);
  const C = sig(b5Obj.C);
  const E = sig(b5Obj.E);
  const A = sig(b5Obj.A);
  const N = sig(b5Obj.N);
  const j1 = (u01(key + ':br1') - 0.5) * 1.15;
  const j2 = (u01(key + ':br2') - 0.5) * 0.28;
  const j3 = (u01(key + ':br3') - 0.5) * 0.26;
  const j4 = (u01(key + ':br4') - 0.5) * 0.18;

  const incStress = incomeTier === 'low' ? 0.30 : incomeTier === 'mid_low' ? 0.14 : incomeTier === 'high' ? -0.22 : 0;
  const lossAversionLambda = roundN(
    cl(2.12 + 0.65 * (N - 0.5) + 0.42 * dsrRatio + incStress + (psycheObj.stress ? 0.16 : 0) + j1, 1.4, 3.2),
    3,
  );
  const statusQuoBias = roundN(
    cl(0.46 + 0.22 * (C - 0.5) - 0.14 * (O - 0.5) + 0.0045 * (age - 42) + j2, 0.15, 0.95),
    3,
  );
  const decoySensitivity = roundN(
    cl(0.44 + 0.18 * (1 - C) + 0.14 * (E - 0.5) + 0.08 * (N - 0.5) + j3, 0.10, 0.85),
    3,
  );
  const presentBiasBeta = roundN(
    cl(0.81 - 0.14 * (1 - C) - 0.10 * dsrRatio - (psycheObj.stress ? 0.06 : 0) + 0.002 * (age - 35) + j4, 0.55, 0.98),
    3,
  );
  const longRunDiscountDelta = roundN(
    cl(0.94 + 0.03 * (C - 0.5) + 0.0005 * (age - 40) + (u01(key + ':br5') - 0.5) * 0.03, 0.88, 0.995),
    4,
  );
  const priceElasticity = roundN(
    cl(-1.05 - (incomeTier === 'low' ? 0.52 : incomeTier === 'mid_low' ? 0.26 : incomeTier === 'high' ? -0.34 : 0) - 0.65 * dsrRatio + (u01(key + ':br6') - 0.5) * 0.35, -2.2, -0.25),
    3,
  );
  const regBonus = register === '서비스경어' ? 0.12 : register === '하십시오체' ? 0.07 : register === '해체' ? -0.06 : 0.02;
  const socialDesirabilityBias = roundN(
    cl(0.32 + 0.24 * (nunchi / 100 - 0.5) + 0.16 * (A - 0.5) + regBonus + (u01(key + ':br7') - 0.5) * 0.14, 0.05, 0.75),
    3,
  );

  return {
    lossAversionLambda,
    statusQuoBias,
    decoySensitivity,
    presentBiasBeta,
    longRunDiscountDelta,
    priceElasticity,
    socialDesirabilityBias,
  };
}

function computeDigitalAdoption(ageBandIdx, incomeTier, ksicCode, key) {
  // Calibrated to Korea Media Panel 2024->2025 headline shifts:
  // GenAI: 13.7% (2024) -> 31.6% (2025) (+17.9pp)
  // Short-form video: 69.6% (2024) -> 86.5% (2025) (+16.9pp)
  const genAiAge24 = [0.31, 0.24, 0.15, 0.08, 0.04, 0.02][ageBandIdx];
  const genAiAge25 = [0.62, 0.49, 0.35, 0.23, 0.13, 0.06][ageBandIdx];
  const sfAge24 = [0.91, 0.85, 0.76, 0.66, 0.52, 0.36][ageBandIdx];
  const sfAge25 = [0.97, 0.94, 0.90, 0.85, 0.78, 0.66][ageBandIdx];

  const ictBoost = (ksicCode === 'ICT' || ksicCode === 'PRO' || ksicCode === 'EDU') ? 0.12 : 0;
  const incBoost = incomeTier === 'high' ? 0.06 : incomeTier === 'mid_high' ? 0.03 : incomeTier === 'low' ? -0.04 : 0;

  const uGen = u01(key + ':genai');
  const uSf = u01(key + ':sfvid');
  const pGen24 = cl(genAiAge24 + ictBoost * 0.7 + incBoost, 0.01, 0.95);
  const pGen25 = cl(Math.max(pGen24, genAiAge25 + ictBoost + incBoost), 0.02, 0.98);
  const pSf24 = cl(sfAge24 + incBoost * 0.5, 0.10, 0.98);
  const pSf25 = cl(Math.max(pSf24, sfAge25 + incBoost * 0.4), 0.20, 0.99);

  return {
    genAi2024: uGen < pGen24,
    genAi2025: uGen < pGen25,
    shortForm2024: uSf < pSf24,
    shortForm2025: uSf < pSf25,
  };
}

function buildPreSimBehavioralHistory(p, br, psycheObj, digital, key) {
  const highPressure = p.incomeTier === 'low' || p.incomeTier === 'mid_low' || p.dsrRatio >= 0.35;
  const spU = u01(key + ':bh:sp');
  let spAction = 'maintain_budget';
  let spOutcome = 0.05;
  if (highPressure || br.lossAversionLambda >= 2.35) {
    spAction = spU < 0.58 ? 'cut_discretionary' : 'precautionary_save';
    spOutcome = spAction === 'precautionary_save' ? 0.18 : -0.16;
  } else if (p.incomeTier === 'high' && spU < 0.42) {
    spAction = 'maintain_spending';
    spOutcome = 0.24;
  } else if (br.presentBiasBeta < 0.70 && spU < 0.35) {
    spAction = 'impulse_spend';
    spOutcome = -0.22;
  }

  const hoU = u01(key + ':bh:ho');
  let hoAction = 'renew_current';
  let hoOutcome = 0.08;
  if (p.housingTenure === 'owner') {
    hoAction = 'stay_owner_wait';
    hoOutcome = p.dsrRatio > 0.35 ? -0.10 : 0.25;
  } else if (p.housingTenure === 'wolse') {
    hoAction = p.dsrRatio > 0.32 ? (hoU < 0.5 ? 'downsize_move' : 'shift_to_wolse') : 'renew_current';
    hoOutcome = hoAction === 'downsize_move' ? -0.18 : -0.05;
  } else if (p.housingTenure === 'jeonse') {
    hoAction = hoU < 0.45 ? 'seek_jeonse' : 'renew_current';
    hoOutcome = p.dsrRatio > 0.38 ? -0.14 : 0.12;
  }

  const cmU = u01(key + ':bh:cm');
  let cmAction = 'subway_bus';
  let cmOutcome = 0.05;
  if (!p.employed && p.age >= 65) {
    cmAction = cmU < 0.55 ? 'walk_bike' : 'staggered_transit';
    cmOutcome = 0.22;
  } else if ((p.ksicCode === 'ICT' || p.ksicCode === 'PRO') && cmU < 0.42) {
    cmAction = 'remote_wfh';
    cmOutcome = 0.35;
  } else if (p.sido !== '서울' && p.incomeTier !== 'low' && cmU < 0.35) {
    cmAction = 'car_taxi';
    cmOutcome = 0.10;
  } else if (p.commH >= 1.0 && cmU < 0.40) {
    cmAction = 'staggered_transit';
    cmOutcome = 0.08;
  }

  const cvU = u01(key + ':bh:cv');
  let cvAction = 'observe_quietly';
  let cvOutcome = 0.04;
  if (psycheObj.jeong >= 58 && cvU < 0.55) {
    cvAction = p.age >= 55 ? 'join_local_care' : 'help_neighbor';
    cvOutcome = 0.38;
  } else if (psycheObj.trust && cvU < 0.72) {
    cvAction = 'follow_advisory';
    cvOutcome = 0.20;
  } else if (psycheObj.stress && cvU < 0.45) {
    cvAction = 'voice_complaint';
    cvOutcome = -0.15;
  }

  const mdAction = digital.genAi2025 && !digital.genAi2024
    ? 'discuss_online'
    : digital.genAi2025
      ? 'verify_news'
      : digital.shortForm2025
        ? 'share_local_news'
        : p.age >= 60
          ? 'follow_economic_brief'
          : 'tune_out';
  const mdOutcome = digital.genAi2025 ? 0.28 : (digital.shortForm2025 ? 0.12 : 0.02);

  const meU = u01(key + ':bh:me');
  let meAction = 'stick_default';
  let meOutcome = 0.06;
  if (br.statusQuoBias >= 0.58) {
    meAction = meU < 0.65 ? 'stick_default' : 'cautious_hold';
    meOutcome = 0.04;
  } else if (psycheObj.trust && psycheObj.jeong >= 55 && meU < 0.55) {
    meAction = 'cooperate_local';
    meOutcome = 0.32;
  } else if (br.lossAversionLambda >= 2.55 && meU < 0.5) {
    meAction = 'reject_unfair_offer';
    meOutcome = -0.08;
  } else if (br.statusQuoBias < 0.42 && meU < 0.5) {
    meAction = 'switch_provider';
    meOutcome = 0.19;
  } else {
    meAction = 'accept_fair_offer';
    meOutcome = 0.15;
  }

  return [
    { t: -180, domain: 'spending', action: spAction, outcome: roundN(spOutcome, 3), magnitude: roundN(cl(0.45 + 0.35 * p.dsrRatio, 0.2, 0.95), 3), context: 'inflation_basket_2025' },
    { t: -150, domain: 'housing', action: hoAction, outcome: roundN(hoOutcome, 3), magnitude: roundN(cl(0.42 + 0.45 * p.dsrRatio, 0.2, 0.95), 3), context: 'housing_renewal_choice' },
    { t: -120, domain: 'commute', action: cmAction, outcome: roundN(cmOutcome, 3), magnitude: roundN(cl(0.35 + 0.30 * Math.min(1.5, p.commH), 0.2, 0.95), 3), context: 'commute_transit_reaction' },
    { t: -90, domain: 'civic', action: cvAction, outcome: roundN(cvOutcome, 3), magnitude: roundN(cl(0.32 + 0.005 * psycheObj.jeong, 0.2, 0.95), 3), context: 'civic_neighbor_action' },
    { t: -60, domain: 'media', action: mdAction, outcome: roundN(mdOutcome, 3), magnitude: roundN(digital.genAi2025 ? 0.72 : (digital.shortForm2025 ? 0.54 : 0.32), 3), context: 'digital_ai_2024_2025' },
    { t: -30, domain: 'micro_econ', action: meAction, outcome: roundN(meOutcome, 3), magnitude: roundN(cl(0.38 + 0.25 * (br.lossAversionLambda - 1.4) / 1.8, 0.2, 0.95), 3), context: 'behavioral_econ_game' },
  ];
}

function buildInterview(p, psycheObj, br, digital) {
  const place = p.gu ? `서울 ${p.gu}` : p.sido;
  const tenureKo = { owner: '자가', jeonse: '전세', wolse: '월세', family: '가족 거주' }[p.housingTenure];
  const hhKo = {
    single_youth: '1인 청년 가구',
    dual_income: '맞벌이 가구',
    single_earner_family: '외벌이 가구',
    single_senior: '1인 어르신 가구',
    multi_gen: '다세대 가구',
    student_jobseeker: '학업 구직 가구',
  }[p.householdType];
  const endPolite = p.speechRegister === '하십시오체'
    ? '합니다'
    : p.speechRegister === '서비스경어'
      ? '드립니다'
      : p.speechRegister === '해체'
        ? '해'
        : '해요';
  const dsrPct = Math.round(p.dsrRatio * 100);
  const hobbyStr = p.hobbies.join(', ');

  const answers = {
    life: `${place} ${p.age}세 ${p.job}, 여가는 ${hobbyStr} 위주로 지내려 ${endPolite}.`,
    housing: `${place} ${tenureKo} 거주, DSR 약 ${dsrPct}%라 주거비 변화에 민감합니다.`,
    household: `${hhKo}(${p.fz}인)으로 살림과 지출 균형을 챙깁니다.`,
    commute: p.employed
      ? `하루 ${p.commH}시간 이동, 주 ${p.workH}시간 근무하며 교통비를 살핍니다.`
      : `고정 출근 없이 낮에 동네 일과와 건강을 챙깁니다.`,
    work: p.employed
      ? `${p.ksic || '지역'} 분야 ${p.job}, 월소득 ${p.incManKrw}만원으로 안정을 중시합니다.`
      : `${p.job} 상태로 월 ${p.incManKrw}만원 범위에서 지출을 조절합니다.`,
    social: psycheObj.lonely
      ? `만남이 적어 가끔 외롭지만 동네 연락을 이어가려 합니다.`
      : `주변 지인과 자주 교류해 외로움은 적은 편입니다.`,
    values: br.statusQuoBias >= 0.55
      ? `검증된 일상과 가족 안정을 우선하며 급한 변화는 피합니다.`
      : `생활 효율과 새로운 기회를 비교하며 합리적으로 선택합니다.`,
    trust: psycheObj.trust
      ? `이웃과 지역 공동체를 대체로 신뢰하는 편입니다.`
      : `처음 보는 사람에겐 신중하지만 기준이 맞으면 협력합니다.`,
    outlook: br.lossAversionLambda >= 2.3
      ? `물가와 금리 부담이 커 외식과 비필수 지출을 줄입니다.`
      : `${digital.genAi2025 ? '생성형 AI와 디지털 도구를 쓰며' : '실속 대안을 비교하며'} 물가에 대응합니다.`,
    wish: p.sido === '서울'
      ? `${place}의 교통비 완화와 주거 안정 대책을 바랍니다.`
      : `${place}의 일자리, 의료, 대중교통 여건이 좋아지길 바랍니다.`,
  };

  const questions = INTERVIEW_QUESTIONS.map(([q, text]) => ({
    q,
    text: scrubText(text, 80),
    a: scrubText(answers[q], 120),
  }));

  const reflections = {
    psychologist: scrubText(
      `만족도 ${psycheObj.lifeSat}/10, 정 ${psycheObj.jeong}, 눈치 ${psycheObj.nunchi}, ${psycheObj.stress ? '스트레스 인지' : '정서 안정'}, ${psycheObj.lonely ? '외로움 취약' : '관계 유지'}.`,
      140,
    ),
    economist: scrubText(
      `${p.incomeTier}(월 ${p.incManKrw}만원), ${tenureKo}, DSR ${dsrPct}%, 손실회피 ${br.lossAversionLambda}, 가격탄력성 ${br.priceElasticity}.`,
      140,
    ),
    sociologist: scrubText(
      `${place} ${hhKo}(${p.fz}인), ${p.speechRegister}, 사회적 바람직성 ${br.socialDesirabilityBias}, 신뢰 ${psycheObj.trust ? '높음' : '신중'}.`,
      140,
    ),
  };

  return { questions, reflections };
}

export function buildDeepPersonaCorpus(opts = {}) {
  const seed = Number.isInteger(opts.seed) ? opts.seed : DEFAULT_SEED;
  const count = Number.isInteger(opts.count) && opts.count >= 17 ? opts.count : DEFAULT_COUNT;

  const tables = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'public/data/npc/ko-personas-tables.json'), 'utf8'));
  const koreaTargets = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'research/seoulsim/data/korea-targets.json'), 'utf8'));
  const psycheParams = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'public/data/npc/psyche.json'), 'utf8'));

  const kosis = computeKosisAdultTables(koreaTargets);
  const provinces = tables.provinces;

  // 1. Exact 17-sido quotas via pure Hamilton apportionment (gives >= 2 to all 17 sidos including Sejong for count=360)
  const sidoQuotas = hamiltonApportion(kosis.sidoShares, count, 0);
  if (count >= 34) {
    for (let i = 0; i < sidoQuotas.length; i++) {
      while (sidoQuotas[i] < 2) {
        const donor = sidoQuotas.indexOf(Math.max(...sidoQuotas));
        sidoQuotas[donor] -= 1;
        sidoQuotas[i] += 1;
      }
    }
  }

  // 2. Exact 6-band KOSIS 18+ national quotas via pure Hamilton apportionment (exact 56, 54, 63, 71, 63, 53 for count=360)
  const bandWeightArr = AGE_BANDS_6.map(b => KOSIS_AGE_BAND_WEIGHTS_6[b]);
  const natBandQuotas = hamiltonApportion(bandWeightArr, count, 0);

  // 3. Allocate (sido, ageBand) cells preserving EXACT row (sidoQuotas) & column (natBandQuotas) totals
  // using greedy proportional matrix rounding guided by each province's KOSIS age distribution
  const cellCounts = provinces.map(() => new Array(6).fill(0));
  const colRem = natBandQuotas.slice();
  const rowRem = sidoQuotas.slice();
  const expected = [];
  for (let p = 0; p < provinces.length; p++) {
    const pTot = kosis.sidoBandTotals[p].reduce((a, b) => a + b, 0);
    for (let b = 0; b < 6; b++) {
      const share = pTot > 0 ? kosis.sidoBandTotals[p][b] / pTot : bandWeightArr[b];
      const exp = sidoQuotas[p] * share;
      const fl = Math.min(Math.floor(exp), colRem[b], rowRem[p]);
      cellCounts[p][b] = fl;
      colRem[b] -= fl;
      rowRem[p] -= fl;
      expected.push({ p, b, rem: exp - fl });
    }
  }
  expected.sort((a, b) => (b.rem - a.rem) || (a.p - b.p) || (a.b - b.b));
  for (const cell of expected) {
    if (rowRem[cell.p] > 0 && colRem[cell.b] > 0) {
      cellCounts[cell.p][cell.b] += 1;
      rowRem[cell.p] -= 1;
      colRem[cell.b] -= 1;
    }
  }
  // Finish any residual slots cleanly
  for (let p = 0; p < provinces.length; p++) {
    while (rowRem[p] > 0) {
      const b = colRem.findIndex(v => v > 0);
      if (b < 0) break;
      cellCounts[p][b] += 1;
      rowRem[p] -= 1;
      colRem[b] -= 1;
    }
  }

  // 4. All 25 Seoul gu quotas inside Seoul's quota (floor 2 per gu when Seoul >= 50)
  const seoulTotal = sidoQuotas[0];
  const seoulGuWeights = SEOUL_25_GU.map(g => KOSIS_SEOUL_25GU_WEIGHTS[g]);
  const seoulGuQuotas = hamiltonApportion(seoulGuWeights, seoulTotal, seoulTotal >= 50 ? 2 : 1);
  const seoulGuSlotEntries = [];
  for (let gi = 0; gi < SEOUL_25_GU.length; gi++) {
    const guName = SEOUL_25_GU[gi];
    for (let k = 0; k < seoulGuQuotas[gi]; k++) {
      seoulGuSlotEntries.push({
        gu: guName,
        gi,
        occ: k,
        sortKey: hashStr(`${seed}:gu:${guName}:${k}`) >>> 0,
      });
    }
  }
  // Strictly transitive deterministic interleave of Seoul gu slots across age bands
  seoulGuSlotEntries.sort((a, b) => (a.sortKey - b.sortKey) || (a.gi - b.gi) || (a.occ - b.occ));
  const seoulGuSlots = seoulGuSlotEntries.map(e => e.gu);

  // Build ordered slot list
  const slots = [];
  let seoulCursor = 0;
  for (let p = 0; p < provinces.length; p++) {
    for (let b = 0; b < 6; b++) {
      for (let k = 0; k < cellCounts[p][b]; k++) {
        slots.push({
          provIdx: p,
          sido: provinces[p],
          bandIdx: b,
          ageBand: AGE_BANDS_6[b],
          gu: p === 0 ? seoulGuSlots[seoulCursor++ % seoulGuSlots.length] : null,
        });
      }
    }
  }

  const personas = [];
  const sidoCounts = Object.fromEntries(provinces.map(s => [s, 0]));
  const seoulGuCounts = Object.fromEntries(SEOUL_25_GU.map(g => [g, 0]));
  const ageBandCounts = Object.fromEntries(AGE_BANDS_6.map(b => [b, 0]));
  const sexCounts = { '남성': 0, '여성': 0 };
  const incomeTierCounts = Object.fromEntries(INCOME_TIERS.map(t => [t, 0]));
  const housingTenureCounts = Object.fromEntries(HOUSING_TENURES.map(t => [t, 0]));
  const householdTypeCounts = Object.fromEntries(HOUSEHOLD_TYPES.map(t => [t, 0]));

  for (let idx = 0; idx < slots.length; idx++) {
    const slot = slots[idx];
    const id = `kr-p-${String(idx + 1).padStart(3, '0')}`;
    const key = `${seed}:${id}`;

    const femaleProb = kosis.sidoBandFemaleShare[slot.provIdx][slot.bandIdx];
    const isFemale = u01(key + ':sex') < femaleProb;
    const sex = isFemale ? '여성' : '남성';
    const sexIdx = isFemale ? 1 : 0;
    const age = sampleAgeInBand(slot.bandIdx, key);
    const name = syntheticName(sex, slot.bandIdx, key);
    const sigunguType = pickSigunguType(slot.sido, u01(key + ':sgtype'));

    const lfpProb = tables.lfp[sexIdx][slot.bandIdx];
    const employed = u01(key + ':emp') < lfpProb;
    let employmentStatus = 'employed';
    let ksco = null;
    let ksic = null;
    let ksicCode = null;
    let job = '구직자';
    if (employed) {
      const kscoIdx = pickWeighted(tables.kscoSido[slot.provIdx][sexIdx], u01(key + ':ksco'));
      const ksicIdx = pickWeighted(tables.ksicSido[slot.provIdx], u01(key + ':ksic'));
      ksco = tables.ksco[kscoIdx];
      ksic = tables.ksic[ksicIdx];
      ksicCode = tables.ksicCode[ksicIdx];
      const titles = JOB_TITLES_BY_KSCO[ksco] || ['직장인'];
      job = titles[hashStr(key + ':job') % titles.length];
    } else if (slot.bandIdx === 0) {
      employmentStatus = u01(key + ':nonemp') < 0.65 ? 'student' : 'jobseeker';
      job = employmentStatus === 'student' ? '대학생' : '취업 준비생';
    } else if (slot.bandIdx >= 4) {
      employmentStatus = 'retired';
      job = '은퇴자';
    } else {
      employmentStatus = u01(key + ':nonemp') < 0.60 ? 'homemaker' : 'jobseeker';
      job = employmentStatus === 'homemaker' ? '가사 전담' : '구직자';
    }

    const householdType = sampleHouseholdType(slot.bandIdx, employed, key);
    const fz = householdSizeOf(householdType, key);
    const housingTenure = sampleHousingTenure(slot.sido, age, householdType, fz, key);
    const { incManKrw, incomeTier } = computeIncomeAndTier(
      slot.bandIdx,
      employed,
      householdType,
      ksco,
      slot.sido,
      key,
      psycheParams.incMed,
    );
    const dsrRatio = computeDsrRatio(slot.bandIdx, housingTenure, incomeTier, slot.sido, employed, key);
    const speechRegister = sampleSpeechRegister(slot.bandIdx, tables.registers, tables.registerAge, key);
    const hobbies = sampleHobbies(slot.bandIdx, tables.hobbies, tables.hobbyAge, key);

    const workH = employed ? Math.round(cl(38 + (u01(key + ':wh') - 0.5) * 18, 20, 56)) : 0;
    const commH = employed
      ? roundN(cl((slot.sido === '서울' || slot.sido === '경기' ? 0.95 : 0.55) + (u01(key + ':ch') - 0.5) * 0.65, 0.15, 2.2), 2)
      : 0;

    // Compute psyche strictly via public/npc/psyche.js profile() + public/data/npc/psyche.json
    const psyRaw = psycheProfile(psycheParams, {
      id: hashStr(key + ':psy'),
      age,
      sx: isFemale ? 1 : 0,
      fz,
      inc: incManKrw,
      workH,
      commH,
      emp: employed,
      ties: Math.min(6, 1 + (hashStr(key + ':ties') % 4)),
    });
    const b5Obj = {
      O: roundN(psyRaw.b5[0], 3),
      C: roundN(psyRaw.b5[1], 3),
      E: roundN(psyRaw.b5[2], 3),
      A: roundN(psyRaw.b5[3], 3),
      N: roundN(psyRaw.b5[4], 3),
    };
    const psycheObj = {
      b5: b5Obj,
      jeong: Math.round(psyRaw.jeong),
      nunchi: Math.round(psyRaw.nunchi),
      lifeSat: roundN(psyRaw.ls, 2),
      lonely: Boolean(psyRaw.lonely),
      stress: Boolean(psyRaw.stress),
      iso: Boolean(psyRaw.iso),
      trust: Boolean(psyRaw.trust),
      stressSource: psyRaw.src || 'none',
    };

    const boundedRationality = computeBoundedRationality(
      b5Obj,
      psycheObj,
      age,
      incomeTier,
      dsrRatio,
      psycheObj.nunchi,
      speechRegister,
      key,
    );
    const digitalAdoption = computeDigitalAdoption(slot.bandIdx, incomeTier, ksicCode, key);

    const pBase = {
      id,
      name,
      age,
      ageBand: slot.ageBand,
      sex,
      sido: slot.sido,
      gu: slot.gu,
      sigunguType,
      employed,
      employmentStatus,
      job,
      ksco,
      ksic,
      ksicCode,
      incomeTier,
      incManKrw,
      householdType,
      fz,
      housingTenure,
      dsrRatio,
      workH,
      commH,
      speechRegister,
      hobbies,
      digitalAdoption,
      psyche: psycheObj,
      boundedRationality,
    };

    const behavioralHistory = buildPreSimBehavioralHistory(pBase, boundedRationality, psycheObj, digitalAdoption, key);
    const interview = buildInterview(pBase, psycheObj, boundedRationality, digitalAdoption);

    personas.push({
      ...pBase,
      interview,
      behavioralHistory,
      synthetic: true,
      estimated: true,
      piiFree: true,
    });

    sidoCounts[slot.sido] += 1;
    if (slot.gu) seoulGuCounts[slot.gu] += 1;
    ageBandCounts[slot.ageBand] += 1;
    sexCounts[sex] += 1;
    incomeTierCounts[incomeTier] += 1;
    housingTenureCounts[housingTenure] += 1;
    householdTypeCounts[householdType] += 1;
  }

  let ageBandTvd = 0;
  for (const b of AGE_BANDS_6) {
    ageBandTvd += Math.abs(ageBandCounts[b] / personas.length - KOSIS_AGE_BAND_WEIGHTS_6[b]);
  }
  ageBandTvd = roundN(0.5 * ageBandTvd, 5);

  let sidoTvd = 0;
  for (let i = 0; i < provinces.length; i++) {
    sidoTvd += Math.abs(sidoCounts[provinces[i]] / personas.length - kosis.sidoShares[i]);
  }
  sidoTvd = roundN(0.5 * sidoTvd, 5);

  return {
    schema: PERSONA_CORPUS_SCHEMA,
    version: 1,
    generatedBy: 'scripts/build-kr-deep-personas.mjs',
    seed,
    count: personas.length,
    synthetic: true,
    estimated: true,
    piiFree: true,
    license: 'CC-BY-4.0',
    provenance: {
      tables: 'public/data/npc/ko-personas-tables.json (CC-BY-4.0)',
      demography: 'research/seoulsim/data/korea-targets.json (KOSIS DT_1B04005N Dec 2024, measured: true)',
      psyche: 'public/data/npc/psyche.json (Statistics Korea 2024 and KDCA 2024 calibrated model)',
      tenure: 'public/lib/tenure.js (2025 Population and Housing Census Table 44)',
      anchors: 'research/seoulsim/data/kr-calibration-anchors.json',
    },
    stratificationSummary: {
      sidoCounts,
      seoulGuCounts,
      ageBandCounts,
      sexCounts,
      incomeTierCounts,
      housingTenureCounts,
      householdTypeCounts,
      kosisAgeBandTvd: ageBandTvd,
      kosisSidoTvd: sidoTvd,
    },
    disclaimer: 'Synthetic Korean citizen persona corpus (estimated: true, piiFree: true). Derived from published aggregate Korean statistical tables, not real personal records.',
    personas,
  };
}

export function serializeDeepPersonaCorpus(corpus) {
  const { personas, ...meta } = corpus;
  const headerJson = JSON.stringify(meta, null, 2);
  const prefix = headerJson.slice(0, headerJson.lastIndexOf('}')).trimEnd();
  const lines = personas.map(p => '  ' + JSON.stringify(p));
  return `${prefix},\n  "personas": [\n${lines.join(',\n')}\n  ]\n}\n`;
}

export function writeDeepPersonaCorpus(outPath = DEFAULT_CORPUS_PATH, opts = {}) {
  const corpus = buildDeepPersonaCorpus(opts);
  const text = serializeDeepPersonaCorpus(corpus);
  const abs = path.resolve(outPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, abs);
  const sha256 = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  return {
    ok: true,
    path: abs,
    count: corpus.count,
    bytes: Buffer.byteLength(text, 'utf8'),
    sha256,
    kosisAgeBandTvd: corpus.stratificationSummary.kosisAgeBandTvd,
    kosisSidoTvd: corpus.stratificationSummary.kosisSidoTvd,
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const argv = process.argv.slice(2);
  const arg = (flag, d) => {
    const i = argv.indexOf(flag);
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d;
  };
  const outPath = arg('--out', DEFAULT_CORPUS_PATH);
  const seed = Number.parseInt(arg('--seed', String(DEFAULT_SEED)), 10);
  const count = Number.parseInt(arg('--count', String(DEFAULT_COUNT)), 10);
  const checkOnly = argv.includes('--check');
  const dryRun = argv.includes('--dry-run');

  const corpus = buildDeepPersonaCorpus({ seed, count });
  const text = serializeDeepPersonaCorpus(corpus);
  const bytes = Buffer.byteLength(text, 'utf8');
  const sha256 = crypto.createHash('sha256').update(text, 'utf8').digest('hex');

  if (checkOnly) {
    if (!fs.existsSync(outPath)) {
      console.error(`FAIL: missing persona corpus at ${outPath}`);
      process.exit(1);
    }
    const existing = fs.readFileSync(outPath, 'utf8');
    const existingSha = crypto.createHash('sha256').update(existing, 'utf8').digest('hex');
    if (existing !== text) {
      console.error(`FAIL: deterministic rebuild mismatch (disk=${existingSha.slice(0, 12)}, built=${sha256.slice(0, 12)})`);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, mode: 'check', count: corpus.count, bytes, sha256: sha256.slice(0, 16) }));
    process.exit(0);
  }

  if (dryRun) {
    console.log(JSON.stringify({
      ok: true,
      mode: 'dry-run',
      count: corpus.count,
      bytes,
      sha256: sha256.slice(0, 16),
      kosisAgeBandTvd: corpus.stratificationSummary.kosisAgeBandTvd,
      kosisSidoTvd: corpus.stratificationSummary.kosisSidoTvd,
    }));
    process.exit(0);
  }

  const res = writeDeepPersonaCorpus(outPath, { seed, count });
  console.log(JSON.stringify(res));
}

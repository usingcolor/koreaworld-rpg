// Offline validator (--check) and external dataset importer (--import <jsonl>)
// for KO-OP deep Korean synthetic persona corpora (schema: koop-kr-deep-personas/1).
// Supports Nemotron-Personas-Korea JSONL and consented Simile-style interview JSONL.
// Enforces strict PII rejection, prototype-pollution guards, banned-punctuation scrubbing,
// UTF-16 surrogate safety, open license/provenance tracking, and KOSIS stratification auditing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hashStr, profile as psycheProfile } from '../public/npc/psyche.js';
import { BEHAVIORAL_DOMAINS, DOMAIN_ACTIONS } from '../research/seoulsim/society/behavioral-history.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');

export const PERSONA_CORPUS_SCHEMA = 'koop-kr-deep-personas/1';
export const DEFAULT_CORPUS_PATH = path.join(REPO_ROOT, 'research/seoulsim/data/kr-deep-personas.json');

export const FORBIDDEN_OBJECT_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);

export const ALLOWED_LICENSES = new Set([
  'CC-BY-4.0',
  'CC0-1.0',
  'CC-BY-SA-4.0',
  'MIT',
  'Apache-2.0',
  'CONSENTED-RESEARCH',
]);

export const AGE_BANDS_6 = Object.freeze(['18-29', '30-39', '40-49', '50-59', '60-69', '70+']);
export const KOSIS_AGE_BAND_WEIGHTS_6 = Object.freeze({
  '18-29': 0.1549,
  '30-39': 0.1493,
  '40-49': 0.1740,
  '50-59': 0.1962,
  '60-69': 0.1762,
  '70+': 0.1494,
});

const SEOUL_25_GU = new Set([
  '종로구', '중구', '용산구', '성동구', '광진구', '동대문구', '중랑구', '성북구', '강북구', '도봉구',
  '노원구', '은평구', '서대문구', '마포구', '양천구', '강서구', '구로구', '금천구', '영등포구', '동작구',
  '관악구', '서초구', '강남구', '송파구', '강동구',
]);

const VALID_SIDOS = new Set([
  '서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종',
  '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주',
]);

const SIDO_ALIAS = Object.freeze({
  '서울특별시': '서울', '서울시': '서울', 'seoul': '서울',
  '부산광역시': '부산', '부산시': '부산', 'busan': '부산',
  '대구광역시': '대구', '대구시': '대구', 'daegu': '대구',
  '인천광역시': '인천', '인천시': '인천', 'incheon': '인천',
  '광주광역시': '광주', '광주시': '광주', 'gwangju': '광주',
  '대전광역시': '대전', '대전시': '대전', 'daejeon': '대전',
  '울산광역시': '울산', '울산시': '울산', 'ulsan': '울산',
  '세종특별자치시': '세종', '세종시': '세종', 'sejong': '세종',
  '경기도': '경기', 'gyeonggi': '경기',
  '강원특별자치도': '강원', '강원도': '강원', 'gangwon': '강원',
  '충청북도': '충북', 'chungbuk': '충북',
  '충청남도': '충남', 'chungnam': '충남',
  '전북특별자치도': '전북', '전라북도': '전북', 'jeonbuk': '전북',
  '전라남도': '전남', 'jeonnam': '전남',
  '경상북도': '경북', 'gyeongbuk': '경북',
  '경상남도': '경남', 'gyeongnam': '경남',
  '제주특별자치도': '제주', '제주도': '제주', 'jeju': '제주',
});

const VALID_INCOME_TIERS = new Set(['low', 'mid_low', 'mid', 'mid_high', 'high']);
const VALID_HOUSEHOLD_TYPES = new Set([
  'single_youth', 'dual_income', 'single_earner_family', 'single_senior', 'multi_gen', 'student_jobseeker',
]);
const VALID_HOUSING_TENURES = new Set(['owner', 'jeonse', 'wolse', 'family']);
const VALID_REGISTERS = new Set(['해체', '해요체', '하십시오체', '서비스경어']);

const INTERVIEW_QS = Object.freeze([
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
const HAS_BANNED_PUNCT_RE = new RegExp('[' + String.fromCharCode(0x2013, 0x2014, 0x00b7) + ']');
const CONTROL_CHAR_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufeff]/;
const LONE_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/;

// Blocklist of real Korean politicians and major political figures (presidents, PMs,
// party leaders, cabinet ministers, governors, mayors, prominent sitting/former lawmakers).
export const BLOCKED_POLITICIAN_NAMES = new Set([
  '이승만', '윤보선', '박정희', '최규하', '전두환', '노태우', '김영삼', '김대중',
  '노무현', '이명박', '박근혜', '문재인', '윤석열', '이재명',
  '한덕수', '김부겸', '정세균', '이낙연', '황교안', '이완구', '정홍원', '김황식',
  '정운찬', '한승수', '한명숙', '이해찬', '고건', '김석수', '이한동', '박태준',
  '김종필', '최상목', '홍남기', '강만수', '유일호', '현오석', '박재완', '윤증현',
  '김동연', '추경호', '원희룡', '한동훈', '박범계', '추미애', '조국', '이상민',
  '박진', '조태열', '강경화', '정의용', '유은혜', '박영선', '김현미', '전해철',
  '권영세', '김문수', '신원식', '김용현', '안덕근', '유인촌', '이주호', '조규홍',
  '박상우', '김완섭', '박성재', '송미령', '유상임', '오영주', '강도형', '김영호',
  '정진석', '이관섭', '김대기', '노영민', '임종석', '성태윤',
  '안철수', '오세훈', '홍준표', '이준석', '유승민', '심상정', '나경원', '김기현',
  '박형준', '유정복', '김진태', '박원순', '안희정', '김경수', '김종인', '송영길',
  '손학규', '정동영', '이회창', '김무성', '최경환', '우원식', '박찬대', '권성동',
  '김민석', '정청래', '박지원', '김영록', '이철우', '박완수', '김관영', '김태흠',
  '김영환', '오영훈', '강기정', '이장우', '김두겸', '최민호', '노회찬', '권영길',
  '김근태', '이인제', '서병수', '안상수', '송철호', '염태영',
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

export function isBlockedPoliticianName(name) {
  if (typeof name !== 'string') return false;
  const compact = name.replace(/\s+/g, '').trim();
  return compact.length > 0 && BLOCKED_POLITICIAN_NAMES.has(compact);
}

// Strict PII detection patterns (never echo matched values in error messages or logs)
const PII_RULES = Object.freeze([
  ['email', /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,128}\.[A-Za-z]{2,24}/],
  ['korean_rrn', /(?:(?<!\d)\d{6}\s{0,3}-\s{0,3}[1-8]\d{6}(?!\d)|(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[1-8]\d{6}(?!\d))/],
  ['korean_mobile', /(?:(?<!\d)01[016789](?:\s{0,3}[-.]\s{0,3}|\s{0,4})\d{3,4}(?:\s{0,3}[-.]\s{0,3}|\s{0,4})\d{4}(?!\d)|(?<!\d)0\s{0,2}1\s{0,2}[016789](?:\s{0,3}[-.]\s{0,3}|\s{1,4})(?:\d\s{0,2}){2,3}\d(?:\s{0,3}[-.]\s{0,3}|\s{1,4})(?:\d\s{0,2}){3}\d(?!\d)|\+82(?:\s{0,3}[-.]\s{0,3}|\s{0,4})(?:0|\(0\))?1[016789](?:\s{0,3}[-.]\s{0,3}|\s{0,4})\d{3,4}(?:\s{0,3}[-.]\s{0,3}|\s{0,4})\d{4}(?!\d))/],
  ['korean_landline', /(?:(?<!\d)0(?:2|[3-6]\d)(?:\s{0,3}[-.]\s{0,3}|\s{1,4})\d{3,4}(?:\s{0,3}[-.]\s{0,3}|\s{1,4})\d{4}(?!\d)|(?<!\d)\(0(?:2|[3-6]\d)\)(?:\s{0,3}[-.]\s{0,3}|\s{0,4})\d{3,4}(?:\s{0,3}[-.]\s{0,3}|\s{0,4})\d{4}(?!\d)|(?<!\d)0(?:2\d{7,8}|[3-6]\d{8,9})(?!\d))/],
  ['url', /(?:https?:\/\/|www\.)\S+/i],
  ['street_address', /(?:\d{1,5}\s{0,3}번지|(?<![가-힣])[가-힣]{2,16}(?:대로|로|길)\s{0,3}\d{1,4}(?:-\d{1,4})?(?![\d년개월주일시간분초회명인원만억천%점배])|\d{2,4}동\s{0,3}\d{2,4}호)/],
]);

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

function sliceUtf16Safe(str, maxLen) {
  if (str.length <= maxLen) return str;
  let end = maxLen;
  if (end > 0) {
    const code = str.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  }
  return str.slice(0, Math.max(0, end));
}

export function scrubPersonaText(raw, maxLen = 220) {
  let out = String(raw ?? '');
  if (typeof out.toWellFormed === 'function') out = out.toWellFormed();
  out = out.replace(BANNED_PUNCT_RE, ',').replace(/[\x00-\x1f\x7f-\x9f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  return sliceUtf16Safe(out, maxLen).trim();
}

export function detectPii(text) {
  if (typeof text !== 'string' || !text) return null;
  for (const [kind, re] of PII_RULES) {
    if (re.test(text)) return kind;
  }
  return null;
}

function scanObjectForIssues(val, pathStr, out, depth = 0) {
  if (depth > 12) {
    out.structuralErrors.push(`excessive nesting at ${pathStr}`);
    return;
  }
  if (typeof val === 'string') {
    if (HAS_BANNED_PUNCT_RE.test(val)) out.bannedPunctPaths.push(pathStr);
    if (LONE_SURROGATE_RE.test(val)) out.surrogatePaths.push(pathStr);
    if (CONTROL_CHAR_RE.test(val)) out.controlCharPaths.push(pathStr);
    const pii = detectPii(val);
    if (pii) out.piiHits.push({ path: pathStr, kind: pii });
    return;
  }
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i++) {
      if (!Object.hasOwn(val, i)) {
        out.structuralErrors.push(`sparse array hole at ${pathStr}[${i}]`);
        continue;
      }
      scanObjectForIssues(val[i], `${pathStr}[${i}]`, out, depth + 1);
    }
    return;
  }
  if (val && typeof val === 'object') {
    for (const k of Object.keys(val)) {
      if (FORBIDDEN_OBJECT_KEYS.has(k)) {
        out.forbiddenKeyPaths.push(`${pathStr}.${k}`);
        continue;
      }
      if (HAS_BANNED_PUNCT_RE.test(k)) out.bannedPunctPaths.push(`${pathStr}.${k}`);
      if (LONE_SURROGATE_RE.test(k)) out.surrogatePaths.push(`${pathStr}.${k}`);
      scanObjectForIssues(val[k], `${pathStr}.${k}`, out, depth + 1);
    }
  }
}

function hasForbiddenKeysInJsonText(rawJson) {
  // Catch raw "__proto__" keys that JSON.parse may normalize away if not inspected
  for (const k of FORBIDDEN_OBJECT_KEYS) {
    if (rawJson.includes(`"${k}"`)) {
      const re = new RegExp(`"${k}"\\s*:`);
      if (re.test(rawJson)) return k;
    }
  }
  return null;
}

function loadKosisReferenceShares() {
  const ktPath = path.join(REPO_ROOT, 'research/seoulsim/data/korea-targets.json');
  if (!fs.existsSync(ktPath)) return null;
  const kt = JSON.parse(fs.readFileSync(ktPath, 'utf8'));
  const reg = kt.ageStructure?.registration2024;
  if (!reg || !Array.isArray(reg.male) || !Array.isArray(reg.female)) return null;
  const bandIdx = Object.fromEntries(reg.bands.map((b, i) => [b, i]));
  const totals = kt.provinces.map((_, p) => {
    let s = ((reg.male[p][bandIdx['15-19']] || 0) + (reg.female[p][bandIdx['15-19']] || 0)) * 0.4;
    for (let b = bandIdx['20-24']; b < reg.bands.length; b++) {
      s += (reg.male[p][b] || 0) + (reg.female[p][b] || 0);
    }
    return s;
  });
  const sum = totals.reduce((a, b) => a + b, 0);
  const sidoShares = {};
  for (let i = 0; i < kt.provinces.length; i++) sidoShares[kt.provinces[i]] = totals[i] / sum;
  return { provinces: kt.provinces, sidoShares };
}

export function computeKosisStratificationReport(personas) {
  const n = Array.isArray(personas) ? personas.length : 0;
  const sidoCounts = {};
  const seoulGuCounts = {};
  const ageBandCounts = Object.fromEntries(AGE_BANDS_6.map(b => [b, 0]));
  const sexCounts = { '남성': 0, '여성': 0 };
  const incomeTierCounts = {};
  const housingTenureCounts = {};
  const householdTypeCounts = {};

  for (const p of (personas || [])) {
    if (!p || typeof p !== 'object') continue;
    if (p.sido) sidoCounts[p.sido] = (sidoCounts[p.sido] || 0) + 1;
    if (p.gu) seoulGuCounts[p.gu] = (seoulGuCounts[p.gu] || 0) + 1;
    if (p.ageBand && Object.hasOwn(ageBandCounts, p.ageBand)) ageBandCounts[p.ageBand] += 1;
    if (p.sex && Object.hasOwn(sexCounts, p.sex)) sexCounts[p.sex] += 1;
    if (p.incomeTier) incomeTierCounts[p.incomeTier] = (incomeTierCounts[p.incomeTier] || 0) + 1;
    if (p.housingTenure) housingTenureCounts[p.housingTenure] = (housingTenureCounts[p.housingTenure] || 0) + 1;
    if (p.householdType) householdTypeCounts[p.householdType] = (householdTypeCounts[p.householdType] || 0) + 1;
  }

  let kosisAgeBandTvd = 0;
  if (n > 0) {
    for (const b of AGE_BANDS_6) {
      kosisAgeBandTvd += Math.abs((ageBandCounts[b] || 0) / n - KOSIS_AGE_BAND_WEIGHTS_6[b]);
    }
    kosisAgeBandTvd = roundN(0.5 * kosisAgeBandTvd, 5);
  }

  const ref = loadKosisReferenceShares();
  let kosisSidoTvd = 0;
  const missingSidos = [];
  if (ref && n > 0) {
    for (const sido of ref.provinces) {
      const c = sidoCounts[sido] || 0;
      if (c === 0) missingSidos.push(sido);
      kosisSidoTvd += Math.abs(c / n - ref.sidoShares[sido]);
    }
    kosisSidoTvd = roundN(0.5 * kosisSidoTvd, 5);
  }

  const missingSeoulGus = [];
  for (const g of SEOUL_25_GU) {
    if (!seoulGuCounts[g]) missingSeoulGus.push(g);
  }
  const missingAgeBands = AGE_BANDS_6.filter(b => !ageBandCounts[b]);

  return {
    count: n,
    sidoCovered: Object.keys(sidoCounts).filter(k => sidoCounts[k] > 0).length,
    seoulGuCovered: Object.keys(seoulGuCounts).filter(k => seoulGuCounts[k] > 0).length,
    sidoCounts,
    seoulGuCounts,
    ageBandCounts,
    sexCounts,
    incomeTierCounts,
    housingTenureCounts,
    householdTypeCounts,
    kosisAgeBandTvd,
    kosisSidoTvd,
    missingSidos,
    missingSeoulGus,
    missingAgeBands,
  };
}

export function validatePersonaCorpus(corpus, opts = {}) {
  const strictStratification = opts.strictStratification !== false;
  const expectedCount = opts.expectedCount ?? (strictStratification ? 360 : null);
  const errors = [];

  if (!corpus || typeof corpus !== 'object' || Array.isArray(corpus)) {
    return { ok: false, errors: ['corpus must be a JSON object'] };
  }
  if (corpus.schema !== PERSONA_CORPUS_SCHEMA) errors.push(`invalid schema: ${String(corpus.schema)}`);
  if (corpus.synthetic !== true) errors.push('top-level synthetic must be true');
  if (corpus.estimated !== true) errors.push('top-level estimated must be true');
  if (corpus.piiFree !== true) errors.push('top-level piiFree must be true');
  if (typeof corpus.license !== 'string' || !ALLOWED_LICENSES.has(corpus.license)) {
    errors.push(`unsupported or missing license: ${String(corpus.license)}`);
  }
  if (!Array.isArray(corpus.personas) || corpus.personas.length === 0) {
    errors.push('personas must be a non-empty array');
    return { ok: false, errors };
  }
  if (corpus.count !== corpus.personas.length) {
    errors.push(`count mismatch: count=${corpus.count} vs personas.length=${corpus.personas.length}`);
  }
  if (expectedCount !== null && corpus.personas.length !== expectedCount) {
    errors.push(`expected ${expectedCount} personas, got ${corpus.personas.length}`);
  }

  const scan = {
    bannedPunctPaths: [],
    surrogatePaths: [],
    controlCharPaths: [],
    piiHits: [],
    forbiddenKeyPaths: [],
    structuralErrors: [],
  };
  scanObjectForIssues(corpus, 'root', scan, 0);
  if (scan.bannedPunctPaths.length > 0) errors.push(`banned punctuation found (${scan.bannedPunctPaths.length} paths, e.g. ${scan.bannedPunctPaths[0]})`);
  if (scan.surrogatePaths.length > 0) errors.push(`lone UTF-16 surrogates found (${scan.surrogatePaths.length} paths)`);
  if (scan.controlCharPaths.length > 0) errors.push(`control characters found (${scan.controlCharPaths.length} paths)`);
  if (scan.piiHits.length > 0) errors.push(`PII detected (${scan.piiHits.length} hits, kind=${scan.piiHits[0].kind} at ${scan.piiHits[0].path})`);
  if (scan.forbiddenKeyPaths.length > 0) errors.push(`forbidden keys found (${scan.forbiddenKeyPaths[0]})`);
  if (scan.structuralErrors.length > 0) errors.push(...scan.structuralErrors.slice(0, 5));

  const seenIds = new Set();
  const lifeSats = [];
  const lambdas = [];
  let lonelyCount = 0;
  let stressCount = 0;

  for (let i = 0; i < corpus.personas.length; i++) {
    const p = corpus.personas[i];
    const tag = `personas[${i}]`;
    if (!p || typeof p !== 'object') {
      errors.push(`${tag} is not an object`);
      continue;
    }
    if (typeof p.id !== 'string' || !p.id || p.id.length > 64 || FORBIDDEN_OBJECT_KEYS.has(p.id)) errors.push(`${tag}.id invalid`);
    else if (seenIds.has(p.id)) errors.push(`duplicate persona id: ${p.id}`);
    else seenIds.add(p.id);

    if (typeof p.name !== 'string' || !p.name.trim()) errors.push(`${tag}.name missing`);
    else if (isBlockedPoliticianName(p.name)) errors.push(`${tag}.name matches blocked real politician name`);

    if (!Number.isInteger(p.age) || p.age < 18 || p.age > 95) errors.push(`${tag}.age out of [18,95]`);
    if (!AGE_BANDS_6.includes(p.ageBand)) errors.push(`${tag}.ageBand invalid`);
    if (p.sex !== '남성' && p.sex !== '여성') errors.push(`${tag}.sex invalid`);
    if (!VALID_SIDOS.has(p.sido)) errors.push(`${tag}.sido invalid`);
    if (p.sido === '서울' && !SEOUL_25_GU.has(p.gu)) errors.push(`${tag}.gu invalid for Seoul`);
    if (!VALID_INCOME_TIERS.has(p.incomeTier)) errors.push(`${tag}.incomeTier invalid`);
    if (!VALID_HOUSEHOLD_TYPES.has(p.householdType)) errors.push(`${tag}.householdType invalid`);
    if (!VALID_HOUSING_TENURES.has(p.housingTenure)) errors.push(`${tag}.housingTenure invalid`);
    if (!Number.isFinite(p.dsrRatio) || p.dsrRatio < 0 || p.dsrRatio > 1) errors.push(`${tag}.dsrRatio out of [0,1]`);
    if (!VALID_REGISTERS.has(p.speechRegister)) errors.push(`${tag}.speechRegister invalid`);
    if (!Array.isArray(p.hobbies) || p.hobbies.length === 0) errors.push(`${tag}.hobbies empty`);
    if (p.estimated !== true || p.synthetic !== true || p.piiFree !== true) errors.push(`${tag} missing synthetic/estimated/piiFree flags`);

    // Psyche
    const psy = p.psyche;
    if (!psy || typeof psy !== 'object') {
      errors.push(`${tag}.psyche missing`);
    } else {
      if (!Number.isFinite(psy.lifeSat) || psy.lifeSat < 0 || psy.lifeSat > 10) errors.push(`${tag}.psyche.lifeSat invalid`);
      else lifeSats.push(psy.lifeSat);
      if (!Number.isFinite(psy.jeong) || psy.jeong < 0 || psy.jeong > 100) errors.push(`${tag}.psyche.jeong invalid`);
      if (!Number.isFinite(psy.nunchi) || psy.nunchi < 0 || psy.nunchi > 100) errors.push(`${tag}.psyche.nunchi invalid`);
      const b5 = psy.b5;
      if (!b5 || !['O', 'C', 'E', 'A', 'N'].every(k => Number.isFinite(b5[k]))) errors.push(`${tag}.psyche.b5 invalid`);
      if (psy.lonely) lonelyCount += 1;
      if (psy.stress) stressCount += 1;
    }

    // Bounded rationality
    const br = p.boundedRationality;
    if (!br || typeof br !== 'object') {
      errors.push(`${tag}.boundedRationality missing`);
    } else {
      if (!Number.isFinite(br.lossAversionLambda) || br.lossAversionLambda < 1.4 || br.lossAversionLambda > 3.2) {
        errors.push(`${tag}.boundedRationality.lossAversionLambda out of [1.4,3.2]`);
      } else {
        lambdas.push(br.lossAversionLambda);
      }
      if (!Number.isFinite(br.statusQuoBias) || br.statusQuoBias < 0.15 || br.statusQuoBias > 0.95) errors.push(`${tag}.statusQuoBias invalid`);
      if (!Number.isFinite(br.decoySensitivity) || br.decoySensitivity < 0.10 || br.decoySensitivity > 0.85) errors.push(`${tag}.decoySensitivity invalid`);
      if (!Number.isFinite(br.presentBiasBeta) || br.presentBiasBeta < 0.55 || br.presentBiasBeta > 0.98) errors.push(`${tag}.presentBiasBeta invalid`);
      if (!Number.isFinite(br.priceElasticity) || br.priceElasticity < -3 || br.priceElasticity > 0) errors.push(`${tag}.priceElasticity invalid`);
      if (!Number.isFinite(br.socialDesirabilityBias) || br.socialDesirabilityBias < 0 || br.socialDesirabilityBias > 1) errors.push(`${tag}.socialDesirabilityBias invalid`);
    }

    // Interview (10 Q&A + 3 expert reflections)
    const iv = p.interview;
    if (!iv || !Array.isArray(iv.questions) || iv.questions.length !== 10) {
      errors.push(`${tag}.interview.questions must have 10 items`);
    }
    const rf = iv?.reflections;
    if (!rf || !rf.psychologist || !rf.economist || !rf.sociologist) {
      errors.push(`${tag}.interview.reflections missing psychologist/economist/sociologist`);
    }

    // Behavioral history (6 longitudinal events covering all 6 domains)
    if (!Array.isArray(p.behavioralHistory) || p.behavioralHistory.length !== 6) {
      errors.push(`${tag}.behavioralHistory must have 6 events`);
    } else {
      const doms = new Set();
      for (const ev of p.behavioralHistory) {
        if (!ev || !BEHAVIORAL_DOMAINS.includes(ev.domain)) {
          errors.push(`${tag}.behavioralHistory invalid domain`);
          continue;
        }
        doms.add(ev.domain);
        const allowed = DOMAIN_ACTIONS[ev.domain] || [];
        if (!allowed.includes(ev.action)) errors.push(`${tag}.behavioralHistory invalid action ${ev.action}`);
        if (!Number.isFinite(ev.outcome) || ev.outcome < -1 || ev.outcome > 1) errors.push(`${tag}.behavioralHistory invalid outcome`);
        if (!Number.isFinite(ev.magnitude) || ev.magnitude < 0 || ev.magnitude > 1) errors.push(`${tag}.behavioralHistory invalid magnitude`);
      }
      if (doms.size !== 6) errors.push(`${tag}.behavioralHistory does not cover all 6 domains`);
    }
  }

  const strat = computeKosisStratificationReport(corpus.personas);
  const mean = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const sd = arr => {
    if (arr.length < 2) return 0;
    const m = mean(arr);
    return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / (arr.length - 1));
  };
  const lifeSatMean = roundN(mean(lifeSats), 3);
  const lonelyRate = roundN(corpus.personas.length ? lonelyCount / corpus.personas.length : 0, 3);
  const stressRate = roundN(corpus.personas.length ? stressCount / corpus.personas.length : 0, 3);
  const lambdaSd = roundN(sd(lambdas), 3);

  if (strictStratification) {
    if (strat.sidoCovered !== 17) errors.push(`expected all 17 sidos, got ${strat.sidoCovered}`);
    if (strat.seoulGuCovered !== 25) errors.push(`expected all 25 Seoul gus, got ${strat.seoulGuCovered}`);
    if (strat.kosisAgeBandTvd > 0.03) errors.push(`kosisAgeBandTvd ${strat.kosisAgeBandTvd} > 0.03`);
    if (strat.kosisSidoTvd > 0.03) errors.push(`kosisSidoTvd ${strat.kosisSidoTvd} > 0.03`);
    if (lifeSatMean < 5.6 || lifeSatMean > 7.2) errors.push(`lifeSatMean ${lifeSatMean} outside [5.6, 7.2]`);
    if (lonelyRate < 0.12 || lonelyRate > 0.32) errors.push(`lonelyRate ${lonelyRate} outside [0.12, 0.32]`);
    if (stressRate < 0.16 || stressRate > 0.38) errors.push(`stressRate ${stressRate} outside [0.16, 0.38]`);
    if (lambdaSd < 0.20) errors.push(`lossAversionLambda SD ${lambdaSd} < 0.20`);
  }

  return {
    ok: errors.length === 0,
    errors: errors.slice(0, 30),
    errorCount: errors.length,
    metrics: {
      count: corpus.personas.length,
      sidoCovered: strat.sidoCovered,
      seoulGuCovered: strat.seoulGuCovered,
      kosisAgeBandTvd: strat.kosisAgeBandTvd,
      kosisSidoTvd: strat.kosisSidoTvd,
      lifeSatMean,
      lonelyRate,
      stressRate,
      lambdaSd,
    },
    stratification: strat,
  };
}

function normalizeSido(raw) {
  const s = scrubPersonaText(raw, 40);
  if (!s) return '서울';
  if (VALID_SIDOS.has(s)) return s;
  const low = s.toLowerCase();
  if (Object.hasOwn(SIDO_ALIAS, s)) return SIDO_ALIAS[s];
  if (Object.hasOwn(SIDO_ALIAS, low)) return SIDO_ALIAS[low];
  for (const sido of VALID_SIDOS) {
    if (s.startsWith(sido)) return sido;
  }
  return '서울';
}

function normalizeSeoulGu(rawDistrict, sido) {
  if (sido !== '서울') return null;
  const s = scrubPersonaText(rawDistrict, 40);
  for (const gu of SEOUL_25_GU) {
    if (s.includes(gu)) return gu;
  }
  const arr = [...SEOUL_25_GU];
  return arr[hashStr(s || 'seoul') % arr.length];
}

function ageBandOfAge(age) {
  if (age < 30) return '18-29';
  if (age < 40) return '30-39';
  if (age < 50) return '40-49';
  if (age < 60) return '50-59';
  if (age < 70) return '60-69';
  return '70+';
}

function normalizeExternalRow(row, idx, psycheParams, tables, sourceName) {
  const rawId = scrubPersonaText(row.id || row.uuid || `ext-${idx + 1}`, 48).replace(/[^A-Za-z0-9_:-]/g, '_');
  const id = rawId || `ext-${idx + 1}`;
  const key = `imp:${sourceName}:${id}:${idx}`;

  const rawAge = Number(row.age);
  const age = Number.isFinite(rawAge) ? Math.round(cl(rawAge, 18, 95)) : 35;
  const ageBand = ageBandOfAge(age);
  const sexRaw = String(row.sex || row.gender || '').toLowerCase();
  const isFemale = sexRaw.includes('여') || sexRaw === 'f' || sexRaw === 'female';
  const sex = isFemale ? '여성' : '남성';

  const sido = normalizeSido(row.sido || row.province || row.region || '서울');
  const gu = normalizeSeoulGu(row.gu || row.district || row.region || '', sido);
  const sigunguType = sido === '서울' ? 'seoul_gu' : (sido === '세종' ? 'special_city' : 'city_si');

  const occ = scrubPersonaText(row.occupation || row.job || '', 48);
  const employed = row.employed !== undefined
    ? Boolean(row.employed)
    : !(occ.includes('학생') || occ.includes('무직') || occ.includes('은퇴') || occ.includes('주부'));
  const job = occ || (employed ? '직장인' : (age >= 65 ? '은퇴자' : '구직자'));
  const ksco = employed ? (tables.ksco.includes(row.ksco) ? row.ksco : tables.ksco[hashStr(key + ':ksco') % tables.ksco.length]) : null;
  const ksicIdx = hashStr(key + ':ksic') % tables.ksic.length;
  const ksic = employed ? (tables.ksic.includes(row.ksic) ? row.ksic : tables.ksic[ksicIdx]) : null;
  const ksicCode = employed ? (ksic ? tables.ksicCode[tables.ksic.indexOf(ksic)] || tables.ksicCode[ksicIdx] : tables.ksicCode[ksicIdx]) : null;

  const famStr = String(row.family_type || row.householdType || '');
  let householdType = VALID_HOUSEHOLD_TYPES.has(row.householdType) ? row.householdType : 'dual_income';
  if (!VALID_HOUSEHOLD_TYPES.has(row.householdType)) {
    if (famStr.includes('1인') || famStr.includes('혼자')) householdType = age >= 60 ? 'single_senior' : 'single_youth';
    else if (!employed && age < 30) householdType = 'student_jobseeker';
    else if (famStr.includes('다세대') || famStr.includes('부모')) householdType = 'multi_gen';
    else householdType = 'single_earner_family';
  }
  const fz = Number.isInteger(row.fz) && row.fz >= 1 && row.fz <= 8
    ? row.fz
    : (householdType === 'single_youth' || householdType === 'single_senior' ? 1 : 2);

  const htRaw = String(row.housingTenure || row.housing_type || '');
  let housingTenure = VALID_HOUSING_TENURES.has(row.housingTenure) ? row.housingTenure : 'wolse';
  if (!VALID_HOUSING_TENURES.has(row.housingTenure)) {
    if (htRaw.includes('자가') || age >= 55) housingTenure = 'owner';
    else if (htRaw.includes('전세')) housingTenure = 'jeonse';
    else if (htRaw.includes('가족') || htRaw.includes('무상')) housingTenure = 'family';
    else housingTenure = 'wolse';
  }

  const incManKrw = Number.isFinite(Number(row.incManKrw)) && Number(row.incManKrw) > 0
    ? Math.round(cl(Number(row.incManKrw), 60, 2000))
    : (psycheParams.incMed[Math.min(4, AGE_BANDS_6.indexOf(ageBand))] || 400);
  const incomeTier = VALID_INCOME_TIERS.has(row.incomeTier)
    ? row.incomeTier
    : (incManKrw < 210 ? 'low' : incManKrw < 360 ? 'mid_low' : incManKrw < 560 ? 'mid' : incManKrw < 800 ? 'mid_high' : 'high');
  const dsrRatio = Number.isFinite(Number(row.dsrRatio)) ? roundN(cl(Number(row.dsrRatio), 0, 0.8), 3) : 0.24;
  const speechRegister = VALID_REGISTERS.has(row.speechRegister) ? row.speechRegister : (age >= 60 ? '하십시오체' : '해요체');

  let hobbies = [];
  if (Array.isArray(row.hobbies)) {
    hobbies = row.hobbies.map(h => scrubPersonaText(h, 24)).filter(Boolean).slice(0, 4);
  } else if (typeof row.hobbies_and_interests === 'string' && row.hobbies_and_interests.trim()) {
    hobbies = row.hobbies_and_interests.split(/[,/]/).map(h => scrubPersonaText(h, 24)).filter(Boolean).slice(0, 3);
  }
  if (hobbies.length === 0) hobbies = ['독서', '산책'];

  const workH = employed ? 40 : 0;
  const commH = employed ? (sido === '서울' || sido === '경기' ? 0.9 : 0.5) : 0;

  const psyRaw = psycheProfile(psycheParams, {
    id: hashStr(key + ':psy'),
    age,
    sx: isFemale ? 1 : 0,
    fz,
    inc: incManKrw,
    workH,
    commH,
    emp: employed,
    ties: 2,
  });
  const psycheObj = {
    b5: {
      O: roundN(psyRaw.b5[0], 3),
      C: roundN(psyRaw.b5[1], 3),
      E: roundN(psyRaw.b5[2], 3),
      A: roundN(psyRaw.b5[3], 3),
      N: roundN(psyRaw.b5[4], 3),
    },
    jeong: Math.round(psyRaw.jeong),
    nunchi: Math.round(psyRaw.nunchi),
    lifeSat: roundN(psyRaw.ls, 2),
    lonely: Boolean(psyRaw.lonely),
    stress: Boolean(psyRaw.stress),
    iso: Boolean(psyRaw.iso),
    trust: Boolean(psyRaw.trust),
    stressSource: psyRaw.src || 'none',
  };

  const u = s => (hashStr(`${key}:${s}`) >>> 0) / 4294967296;
  const boundedRationality = {
    lossAversionLambda: roundN(cl(1.8 + 1.1 * u('la'), 1.4, 3.2), 3),
    statusQuoBias: roundN(cl(0.32 + 0.45 * u('sq'), 0.15, 0.95), 3),
    decoySensitivity: roundN(cl(0.28 + 0.42 * u('dc'), 0.10, 0.85), 3),
    presentBiasBeta: roundN(cl(0.68 + 0.24 * u('pb'), 0.55, 0.98), 3),
    longRunDiscountDelta: roundN(cl(0.92 + 0.05 * u('ld'), 0.88, 0.995), 4),
    priceElasticity: roundN(cl(-1.4 + 0.9 * u('pe'), -2.2, -0.25), 3),
    socialDesirabilityBias: roundN(cl(0.20 + 0.40 * u('sd'), 0.05, 0.75), 3),
  };

  // Interview Q&A: adapt either Simile transcript/interview array OR Nemotron persona columns
  const rawTr = Array.isArray(row.transcript)
    ? row.transcript
    : (Array.isArray(row.interview?.questions) ? row.interview.questions : []);
  const byQ = new Map();
  for (const item of rawTr) {
    if (item && typeof item === 'object' && typeof item.q === 'string' && typeof item.a === 'string') {
      byQ.set(item.q, scrubPersonaText(item.a, 140));
    }
  }
  const npkLife = scrubPersonaText(row.persona || row.cultural_background || '', 120);
  const npkWork = scrubPersonaText(row.professional_persona || row.career_goals_and_ambitions || '', 120);
  const npkFam = scrubPersonaText(row.family_persona || '', 120);
  const fallbackMap = {
    life: npkLife || `${sido} 거주 ${age}세 ${job}.`,
    housing: `${gu ? `서울 ${gu}` : sido} ${housingTenure} 거주, DSR ${Math.round(dsrRatio * 100)}%.`,
    household: npkFam || `${householdType} (${fz}인 가구).`,
    commute: employed ? `하루 ${commH}시간 이동하며 일과를 보냅니다.` : '동네 중심으로 일과를 보냅니다.',
    work: npkWork || `${job}, 월 가구소득 ${incManKrw}만원 수준입니다.`,
    social: psycheObj.lonely ? '외로움을 가끔 느끼며 교류를 늘리려 합니다.' : '주변 지인과 꾸준히 교류합니다.',
    values: '가족과 일상의 안정을 중시합니다.',
    trust: psycheObj.trust ? '이웃과 공동체를 대체로 신뢰합니다.' : '신중하게 신뢰를 쌓는 편입니다.',
    outlook: '물가와 생활비 변화를 주의 깊게 살핍니다.',
    wish: `${gu ? `서울 ${gu}` : sido}의 생활 인프라와 교통 여건 개선을 바랍니다.`,
  };
  const questions = INTERVIEW_QS.map(([q, text]) => ({
    q,
    text,
    a: scrubPersonaText(byQ.get(q) || fallbackMap[q], 140),
  }));

  const reflections = {
    psychologist: scrubPersonaText(row.interview?.reflections?.psychologist || `만족도 ${psycheObj.lifeSat}/10, 정 ${psycheObj.jeong}, 눈치 ${psycheObj.nunchi}.`, 140),
    economist: scrubPersonaText(row.interview?.reflections?.economist || `${incomeTier}(월 ${incManKrw}만원), ${housingTenure}, 손실회피 ${boundedRationality.lossAversionLambda}.`, 140),
    sociologist: scrubPersonaText(row.interview?.reflections?.sociologist || `${sido} ${householdType}(${fz}인), ${speechRegister}.`, 140),
  };

  // Pre-simulation 6-domain behavioral history
  const rawBh = Array.isArray(row.behavioralHistory) ? row.behavioralHistory : [];
  const bhByDomain = new Map();
  for (const ev of rawBh) {
    if (ev && typeof ev === 'object' && BEHAVIORAL_DOMAINS.includes(ev.domain)) {
      const allowed = DOMAIN_ACTIONS[ev.domain] || [];
      if (allowed.includes(ev.action)) {
        bhByDomain.set(ev.domain, {
          t: Number.isFinite(Number(ev.t)) ? Number(ev.t) : -60,
          domain: ev.domain,
          action: ev.action,
          outcome: roundN(cl(Number(ev.outcome) || 0, -1, 1), 3),
          magnitude: roundN(cl(Number(ev.magnitude) || 0.5, 0, 1), 3),
          context: scrubPersonaText(ev.context || 'imported_history', 40),
        });
      }
    }
  }
  const defaultBh = [
    { t: -180, domain: 'spending', action: 'maintain_budget', outcome: 0.05, magnitude: 0.5, context: 'imported_spending' },
    { t: -150, domain: 'housing', action: housingTenure === 'owner' ? 'stay_owner_wait' : 'renew_current', outcome: 0.08, magnitude: 0.5, context: 'imported_housing' },
    { t: -120, domain: 'commute', action: 'subway_bus', outcome: 0.05, magnitude: 0.45, context: 'imported_commute' },
    { t: -90, domain: 'civic', action: psycheObj.trust ? 'follow_advisory' : 'observe_quietly', outcome: 0.12, magnitude: 0.45, context: 'imported_civic' },
    { t: -60, domain: 'media', action: 'verify_news', outcome: 0.15, magnitude: 0.5, context: 'imported_media' },
    { t: -30, domain: 'micro_econ', action: 'stick_default', outcome: 0.06, magnitude: 0.45, context: 'imported_micro_econ' },
  ];
  const behavioralHistory = defaultBh.map(def => bhByDomain.get(def.domain) || def);

  return {
    id,
    name: scrubPersonaText(row.name || `시민${idx + 1}`, 24),
    age,
    ageBand,
    sex,
    sido,
    gu,
    sigunguType,
    employed,
    employmentStatus: employed ? 'employed' : (age >= 65 ? 'retired' : 'jobseeker'),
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
    digitalAdoption: {
      genAi2024: age < 40 && u('g24') < 0.25,
      genAi2025: age < 40 && u('g25') < 0.50,
      shortForm2024: u('s24') < 0.70,
      shortForm2025: u('s25') < 0.86,
    },
    psyche: psycheObj,
    boundedRationality,
    interview: { questions, reflections },
    behavioralHistory,
    importedFrom: scrubPersonaText(sourceName, 48),
    synthetic: true,
    estimated: true,
    piiFree: true,
  };
}

export function importPersonasFromJsonl(jsonlText, opts = {}) {
  const license = String(opts.license || 'CC-BY-4.0').trim();
  const sourceName = scrubPersonaText(opts.source || 'external-jsonl', 48) || 'external-jsonl';
  const limit = Number.isInteger(opts.limit) && opts.limit > 0 ? Math.min(opts.limit, 5000) : 2000;

  if (!ALLOWED_LICENSES.has(license)) {
    return {
      ok: false,
      error: 'unsupported_license',
      detail: `License '${scrubPersonaText(license, 40)}' is not in the open/consented allowlist`,
      importedCount: 0,
      rejectedPii: 0,
      rejectedMalformed: 0,
      rejectedForbiddenKeys: 0,
      rejectedLicense: 1,
      rejectedPolitician: 0,
      rejectedDuplicate: 0,
    };
  }

  const psycheParams = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'public/data/npc/psyche.json'), 'utf8'));
  const tables = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'public/data/npc/ko-personas-tables.json'), 'utf8'));

  const lines = String(jsonlText || '').split(/\r?\n/);
  const personas = [];
  const seenIds = new Set();
  let rejectedPii = 0;
  let rejectedMalformed = 0;
  let rejectedForbiddenKeys = 0;
  let rejectedLicense = 0;
  let rejectedPolitician = 0;
  let rejectedDuplicate = 0;
  const rejectionReasons = [];

  for (let lineNo = 0; lineNo < lines.length; lineNo++) {
    const raw = lines[lineNo].trim();
    if (!raw) continue;
    if (personas.length >= limit) break;

    const badKey = hasForbiddenKeysInJsonText(raw);
    if (badKey) {
      rejectedForbiddenKeys += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'forbidden_key' });
      continue;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      rejectedMalformed += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'malformed_json' });
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      rejectedMalformed += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'non_object_row' });
      continue;
    }

    if (parsed.license !== undefined && !ALLOWED_LICENSES.has(String(parsed.license))) {
      rejectedLicense += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'unsupported_row_license' });
      continue;
    }

    const rowScan = {
      bannedPunctPaths: [],
      surrogatePaths: [],
      controlCharPaths: [],
      piiHits: [],
      forbiddenKeyPaths: [],
      structuralErrors: [],
    };
    scanObjectForIssues(parsed, `row[${lineNo + 1}]`, rowScan, 0);
    if (rowScan.forbiddenKeyPaths.length > 0) {
      rejectedForbiddenKeys += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'forbidden_key' });
      continue;
    }
    if (rowScan.structuralErrors.length > 0) {
      rejectedMalformed += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'structural_error' });
      continue;
    }
    if (rowScan.piiHits.length > 0) {
      rejectedPii += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: `pii_${rowScan.piiHits[0].kind}` });
      continue;
    }

    const rawRowId = typeof parsed.id === 'string' ? parsed.id.trim() : (typeof parsed.uuid === 'string' ? parsed.uuid.trim() : '');
    if (rawRowId && FORBIDDEN_OBJECT_KEYS.has(rawRowId)) {
      rejectedForbiddenKeys += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'forbidden_id' });
      continue;
    }

    const candName = scrubPersonaText(parsed.name || '', 24);
    if (candName && isBlockedPoliticianName(candName)) {
      rejectedPolitician += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'blocked_politician_name' });
      continue;
    }

    const normalized = normalizeExternalRow(parsed, personas.length, psycheParams, tables, sourceName);
    if (FORBIDDEN_OBJECT_KEYS.has(normalized.id)) {
      rejectedForbiddenKeys += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'forbidden_id' });
      continue;
    }
    if (seenIds.has(normalized.id)) {
      rejectedDuplicate += 1;
      rejectionReasons.push({ line: lineNo + 1, reason: 'duplicate_id' });
      continue;
    }
    seenIds.add(normalized.id);
    personas.push(normalized);
  }

  const strat = computeKosisStratificationReport(personas);
  const corpus = {
    schema: PERSONA_CORPUS_SCHEMA,
    version: 1,
    generatedBy: 'scripts/import-kr-personas.mjs',
    source: sourceName,
    count: personas.length,
    synthetic: true,
    estimated: true,
    piiFree: true,
    license,
    provenance: {
      source: sourceName,
      license,
      importedAt: 'deterministic-import',
    },
    stratificationSummary: {
      sidoCounts: strat.sidoCounts,
      seoulGuCounts: strat.seoulGuCounts,
      ageBandCounts: strat.ageBandCounts,
      sexCounts: strat.sexCounts,
      incomeTierCounts: strat.incomeTierCounts,
      housingTenureCounts: strat.housingTenureCounts,
      householdTypeCounts: strat.householdTypeCounts,
      kosisAgeBandTvd: strat.kosisAgeBandTvd,
      kosisSidoTvd: strat.kosisSidoTvd,
    },
    disclaimer: 'Imported synthetic or consented Korean citizen persona corpus (estimated: true, piiFree: true).',
    personas,
  };

  const validation = personas.length > 0
    ? validatePersonaCorpus(corpus, { strictStratification: false })
    : { ok: false, errors: ['no valid personas imported'] };

  return {
    ok: personas.length > 0 && validation.ok,
    importedCount: personas.length,
    rejectedPii,
    rejectedMalformed,
    rejectedForbiddenKeys,
    rejectedLicense,
    rejectedPolitician,
    rejectedDuplicate,
    rejectionReasons: rejectionReasons.slice(0, 50),
    license,
    source: sourceName,
    stratification: strat,
    validation,
    corpus,
  };
}

function serializeCompactCorpus(corpus) {
  const { personas, ...meta } = corpus;
  const headerJson = JSON.stringify(meta, null, 2);
  const prefix = headerJson.slice(0, headerJson.lastIndexOf('}')).trimEnd();
  const lines = personas.map(p => '  ' + JSON.stringify(p));
  return `${prefix},\n  "personas": [\n${lines.join(',\n')}\n  ]\n}\n`;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const argv = process.argv.slice(2);
  const arg = (flag, d = null) => {
    const i = argv.indexOf(flag);
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d;
  };
  const doCheck = argv.includes('--check');
  const importPath = arg('--import', null);
  const outPath = arg('--out', null);
  const dryRun = argv.includes('--dry-run');

  if (doCheck || (!importPath && argv.length === 0)) {
    const filePath = path.resolve(arg('--file', DEFAULT_CORPUS_PATH));
    if (!fs.existsSync(filePath)) {
      console.error(JSON.stringify({ ok: false, error: 'missing_corpus', path: filePath }));
      process.exit(1);
    }
    const rawText = fs.readFileSync(filePath, 'utf8');
    if (HAS_BANNED_PUNCT_RE.test(rawText)) {
      console.error(JSON.stringify({ ok: false, error: 'banned_punctuation_in_raw_file' }));
      process.exit(1);
    }
    if (LONE_SURROGATE_RE.test(rawText)) {
      console.error(JSON.stringify({ ok: false, error: 'lone_surrogate_in_raw_file' }));
      process.exit(1);
    }
    const badKey = hasForbiddenKeysInJsonText(rawText);
    if (badKey) {
      console.error(JSON.stringify({ ok: false, error: 'forbidden_key_in_raw_file', key: badKey }));
      process.exit(1);
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      console.error(JSON.stringify({ ok: false, error: 'invalid_json' }));
      process.exit(1);
    }
    const res = validatePersonaCorpus(parsed, { strictStratification: true, expectedCount: 360 });
    const summary = {
      ok: res.ok,
      path: filePath,
      bytes: Buffer.byteLength(rawText, 'utf8'),
      metrics: res.metrics,
      errors: res.errors,
    };
    if (!res.ok) {
      console.error(JSON.stringify(summary, null, 2));
      process.exit(1);
    }
    console.log(JSON.stringify(summary));
    process.exit(0);
  }

  if (importPath) {
    const absIn = path.resolve(importPath);
    if (!fs.existsSync(absIn)) {
      console.error(JSON.stringify({ ok: false, error: 'missing_input', path: absIn }));
      process.exit(1);
    }
    const raw = fs.readFileSync(absIn, 'utf8');
    const license = arg('--license', 'CC-BY-4.0');
    const source = arg('--source', path.basename(absIn));
    const limitRaw = arg('--limit', null);
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 2000;
    const res = importPersonasFromJsonl(raw, { license, source, limit });
    if (!res.ok) {
      console.error(JSON.stringify({
        ok: false,
        error: res.error || 'import_failed',
        detail: res.detail || res.validation?.errors?.[0] || 'no valid rows',
        importedCount: res.importedCount,
        rejectedPii: res.rejectedPii,
        rejectedMalformed: res.rejectedMalformed,
        rejectedForbiddenKeys: res.rejectedForbiddenKeys,
        rejectedLicense: res.rejectedLicense,
      }));
      process.exit(1);
    }
    let writtenPath = null;
    if (!dryRun && outPath) {
      const absOut = path.resolve(outPath);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      const tmp = `${absOut}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmp, serializeCompactCorpus(res.corpus), 'utf8');
      fs.renameSync(tmp, absOut);
      writtenPath = absOut;
    }
    console.log(JSON.stringify({
      ok: true,
      dryRun: Boolean(dryRun || !outPath),
      writtenPath,
      importedCount: res.importedCount,
      rejectedPii: res.rejectedPii,
      rejectedMalformed: res.rejectedMalformed,
      rejectedForbiddenKeys: res.rejectedForbiddenKeys,
      rejectedLicense: res.rejectedLicense,
      license: res.license,
      source: res.source,
      kosisAgeBandTvd: res.stratification.kosisAgeBandTvd,
      kosisSidoTvd: res.stratification.kosisSidoTvd,
    }));
    process.exit(0);
  }
}

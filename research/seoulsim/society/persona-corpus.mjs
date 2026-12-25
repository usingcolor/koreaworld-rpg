// Lazy, read-only, deep-frozen loader for KO-OP deep Korean synthetic persona corpus
// (research/seoulsim/data/kr-deep-personas.json) and verified measured: true panel benchmark cells
// (research/seoulsim/data/kr-panel-benchmark-cells.json).
// Strict leaf module: imports ONLY Node built-ins (node:fs, node:path, node:url).
// Never reads disk on module import; zero memory bloat for unpromoted citizen IDs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(HERE, '../data');

export const DEFAULT_PERSONA_CORPUS_PATH = path.join(DATA_DIR, 'kr-deep-personas.json');
export const DEFAULT_BENCHMARK_CELLS_PATH = path.join(DATA_DIR, 'kr-panel-benchmark-cells.json');

export const KOSIS_AGE_BAND_WEIGHTS_6 = Object.freeze({
  '18-29': 0.1549,
  '30-39': 0.1493,
  '40-49': 0.1740,
  '50-59': 0.1962,
  '60-69': 0.1762,
  '70+': 0.1494,
});

const SIDO_NORMALIZE = Object.freeze({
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

const corpusCache = new Map();
const benchmarkCache = new Map();

function deepFreeze(obj, seen = new Set()) {
  if (!obj || typeof obj !== 'object' || seen.has(obj)) return obj;
  seen.add(obj);
  Object.freeze(obj);
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      if (Object.hasOwn(obj, i)) deepFreeze(obj[i], seen);
    }
  } else {
    for (const k of Object.keys(obj)) deepFreeze(obj[k], seen);
  }
  return obj;
}

function createReadOnlyMapView(internalMap) {
  const deny = () => {
    throw new TypeError('Cannot mutate read-only Map view');
  };
  const view = {
    get size() {
      return internalMap.size;
    },
    get(k) {
      return internalMap.get(k);
    },
    has(k) {
      return internalMap.has(k);
    },
    keys() {
      return internalMap.keys();
    },
    values() {
      return internalMap.values();
    },
    entries() {
      return internalMap.entries();
    },
    forEach(cb, thisArg) {
      internalMap.forEach((v, k) => cb.call(thisArg, v, k, view));
    },
    [Symbol.iterator]() {
      return internalMap[Symbol.iterator]();
    },
  };
  Object.defineProperties(view, {
    set: { value: deny, writable: false, enumerable: false, configurable: false },
    delete: { value: deny, writable: false, enumerable: false, configurable: false },
    clear: { value: deny, writable: false, enumerable: false, configurable: false },
  });
  return Object.freeze(view);
}

const EMPTY_READONLY_MAP = createReadOnlyMapView(new Map());

function normalizePathKey(filePath, fallback) {
  if (filePath === null) return null;
  if (typeof filePath === 'string' && filePath.trim()) return path.resolve(filePath.trim());
  return fallback;
}

export function isPersonaCorpusLoaded(filePath = DEFAULT_PERSONA_CORPUS_PATH) {
  const key = normalizePathKey(filePath, DEFAULT_PERSONA_CORPUS_PATH);
  if (!key) return false;
  return corpusCache.has(key) && Boolean(corpusCache.get(key)?.loaded);
}

export function loadPersonaCorpus(filePath = DEFAULT_PERSONA_CORPUS_PATH) {
  const key = normalizePathKey(filePath, DEFAULT_PERSONA_CORPUS_PATH);
  if (!key) {
    return Object.freeze({
      loaded: false,
      schema: null,
      count: 0,
      synthetic: true,
      estimated: true,
      piiFree: true,
      license: null,
      stratificationSummary: Object.freeze({}),
      personas: Object.freeze([]),
      byId: EMPTY_READONLY_MAP,
    });
  }
  if (corpusCache.has(key)) return corpusCache.get(key);

  let entry;
  try {
    if (!fs.existsSync(key)) {
      entry = Object.freeze({
        loaded: false,
        schema: null,
        count: 0,
        synthetic: true,
        estimated: true,
        piiFree: true,
        license: null,
        stratificationSummary: Object.freeze({}),
        personas: Object.freeze([]),
        byId: EMPTY_READONLY_MAP,
      });
    } else {
      const parsed = JSON.parse(fs.readFileSync(key, 'utf8'));
      const rawList = Array.isArray(parsed?.personas) ? parsed.personas : [];
      const internalById = new Map();
      const frozenPersonas = [];
      for (let i = 0; i < rawList.length; i++) {
        if (!Object.hasOwn(rawList, i)) continue;
        const p = rawList[i];
        if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id) continue;
        deepFreeze(p);
        frozenPersonas.push(p);
        internalById.set(p.id, p);
      }
      Object.freeze(frozenPersonas);
      const strat = parsed?.stratificationSummary && typeof parsed.stratificationSummary === 'object'
        ? deepFreeze(parsed.stratificationSummary)
        : Object.freeze({});
      entry = Object.freeze({
        loaded: frozenPersonas.length > 0,
        schema: typeof parsed?.schema === 'string' ? parsed.schema : null,
        count: frozenPersonas.length,
        synthetic: Boolean(parsed?.synthetic ?? true),
        estimated: Boolean(parsed?.estimated ?? true),
        piiFree: Boolean(parsed?.piiFree ?? true),
        license: typeof parsed?.license === 'string' ? parsed.license : 'CC-BY-4.0',
        provenance: parsed?.provenance ? deepFreeze(parsed.provenance) : Object.freeze({}),
        stratificationSummary: strat,
        personas: frozenPersonas,
        byId: createReadOnlyMapView(internalById),
      });
    }
  } catch {
    entry = Object.freeze({
      loaded: false,
      schema: null,
      count: 0,
      synthetic: true,
      estimated: true,
      piiFree: true,
      license: null,
      stratificationSummary: Object.freeze({}),
      personas: Object.freeze([]),
      byId: EMPTY_READONLY_MAP,
    });
  }
  corpusCache.set(key, entry);
  return entry;
}

export function lookupDeepPersona(id, filePath = DEFAULT_PERSONA_CORPUS_PATH) {
  if (typeof id !== 'string' || !id) return null;
  if (filePath === null) return null;
  const corpus = loadPersonaCorpus(filePath);
  return corpus.byId.get(id) || null;
}

export function cloneDeepPersonaForMind(persona) {
  if (!persona || typeof persona !== 'object') return null;
  const region = persona.gu ? `서울 ${persona.gu}` : (persona.sido || '서울');
  const profile = {
    name: persona.name,
    age: persona.age,
    ageBand: persona.ageBand,
    sex: persona.sex === '여성' ? '여' : '남',
    sido: persona.sido,
    gu: persona.gu ?? null,
    region,
    sigunguType: persona.sigunguType || null,
    job: persona.job,
    ksco: persona.ksco ?? null,
    ksic: persona.ksic ?? null,
    ksicCode: persona.ksicCode ?? null,
    incomeTier: persona.incomeTier,
    inc: persona.incManKrw,
    householdType: persona.householdType,
    fz: persona.fz,
    housingTenure: persona.housingTenure,
    dsrRatio: persona.dsrRatio,
    workH: persona.workH,
    commH: persona.commH,
    emp: Boolean(persona.employed),
    speechRegister: persona.speechRegister,
    hobbies: Array.isArray(persona.hobbies) ? persona.hobbies.slice() : [],
    deepPersonaId: persona.id,
    estimated: true,
  };

  const transcript = Array.isArray(persona.interview?.questions)
    ? persona.interview.questions.map(q => ({ q: q.q, text: q.text, a: q.a }))
    : [];
  const reflections = persona.interview?.reflections
    ? {
        psychologist: persona.interview.reflections.psychologist,
        economist: persona.interview.reflections.economist,
        sociologist: persona.interview.reflections.sociologist,
      }
    : null;
  const behavioralHistory = Array.isArray(persona.behavioralHistory)
    ? persona.behavioralHistory.map(ev => ({
        t: ev.t,
        domain: ev.domain,
        action: ev.action,
        outcome: ev.outcome,
        magnitude: ev.magnitude,
        context: ev.context,
      }))
    : [];
  const boundedRationality = persona.boundedRationality ? { ...persona.boundedRationality } : null;
  const psyche = persona.psyche
    ? {
        ...persona.psyche,
        b5: persona.psyche.b5 ? { ...persona.psyche.b5 } : null,
      }
    : null;
  const digitalAdoption = persona.digitalAdoption ? { ...persona.digitalAdoption } : null;

  return {
    id: persona.id,
    profile,
    transcript,
    reflections,
    behavioralHistory,
    boundedRationality,
    psyche,
    digitalAdoption,
  };
}

function toFilterList(raw) {
  if (raw === undefined || raw === null) return null;
  const arr = Array.isArray(raw) ? raw : [raw];
  const out = [];
  for (let i = 0; i < arr.length && out.length < 32; i++) {
    if (!Object.hasOwn(arr, i)) continue;
    const v = arr[i];
    if (typeof v === 'string' && v.trim()) out.push(v.trim());
  }
  return out.length > 0 ? out : null;
}

function normalizeSidoFilter(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  const low = s.toLowerCase();
  if (Object.hasOwn(SIDO_NORMALIZE, s)) return SIDO_NORMALIZE[s];
  if (Object.hasOwn(SIDO_NORMALIZE, low)) return SIDO_NORMALIZE[low];
  return s;
}

function normalizeGuFilter(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  return s.endsWith('구') ? s : `${s}구`;
}

function normalizeSexFilter(val) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'm' || s === 'male' || s === '남' || s === '남성') return '남성';
  if (s === 'f' || s === 'female' || s === '여' || s === '여성') return '여성';
  return s;
}

export function filterDeepPersonas(filter = {}, filePath = DEFAULT_PERSONA_CORPUS_PATH) {
  const corpus = loadPersonaCorpus(filePath);
  const f = filter && typeof filter === 'object' ? filter : {};

  const sidos = toFilterList(f.sido)?.map(normalizeSidoFilter);
  const gus = toFilterList(f.gu)?.map(normalizeGuFilter);
  const rawAgeBands = toFilterList(f.ageBand);
  let ageBands = null;
  if (rawAgeBands) {
    ageBands = [];
    for (const ab of rawAgeBands) {
      if (ab === '60+') {
        ageBands.push('60-69', '70+');
      } else {
        ageBands.push(ab);
      }
    }
  }
  const sexes = toFilterList(f.sex)?.map(normalizeSexFilter);
  const incomeTiers = toFilterList(f.incomeTier);
  const housingTenures = toFilterList(f.housingTenure);
  const householdTypes = toFilterList(f.householdType);
  const ksics = toFilterList(f.ksic || f.ksicCode)?.map(x => String(x).toUpperCase());
  const kscos = toFilterList(f.ksco);
  const registers = toFilterList(f.speechRegister);
  const roles = toFilterList(f.role)?.map(x => String(x).toLowerCase());
  const employedFilter = typeof f.employed === 'boolean' ? f.employed : null;

  const matched = [];
  for (let i = 0; i < corpus.personas.length; i++) {
    const p = corpus.personas[i];
    if (sidos && !sidos.includes(p.sido)) continue;
    if (gus && (!p.gu || !gus.includes(p.gu))) continue;
    if (ageBands && !ageBands.includes(p.ageBand)) continue;
    if (sexes && !sexes.includes(p.sex)) continue;
    if (incomeTiers && !incomeTiers.includes(p.incomeTier)) continue;
    if (housingTenures && !housingTenures.includes(p.housingTenure)) continue;
    if (householdTypes && !householdTypes.includes(p.householdType)) continue;
    if (ksics) {
      const pCode = (p.ksicCode || '').toUpperCase();
      const pLabel = (p.ksic || '').toUpperCase();
      if (!ksics.includes(pCode) && !ksics.includes(pLabel)) continue;
    }
    if (kscos && (!p.ksco || !kscos.includes(p.ksco))) continue;
    if (registers && !registers.includes(p.speechRegister)) continue;
    if (employedFilter !== null && Boolean(p.employed) !== employedFilter) continue;
    if (roles) {
      const hay = `${p.job || ''} ${p.employmentStatus || ''} ${p.ksco || ''}`.toLowerCase();
      if (!roles.some(r => hay.includes(r))) continue;
    }
    matched.push(p);
  }
  return matched;
}

export function getPersonaCorpusStats(filePath = DEFAULT_PERSONA_CORPUS_PATH) {
  const corpus = loadPersonaCorpus(filePath);
  const sidoCounts = {};
  const seoulGuCounts = {};
  const ageBandCounts = {};
  const incomeTierCounts = {};
  const housingTenureCounts = {};
  const householdTypeCounts = {};
  const sexCounts = {};
  const speechRegisterCounts = {};

  for (let i = 0; i < corpus.personas.length; i++) {
    const p = corpus.personas[i];
    if (p.sido) sidoCounts[p.sido] = (sidoCounts[p.sido] || 0) + 1;
    if (p.gu) seoulGuCounts[p.gu] = (seoulGuCounts[p.gu] || 0) + 1;
    if (p.ageBand) ageBandCounts[p.ageBand] = (ageBandCounts[p.ageBand] || 0) + 1;
    if (p.incomeTier) incomeTierCounts[p.incomeTier] = (incomeTierCounts[p.incomeTier] || 0) + 1;
    if (p.housingTenure) housingTenureCounts[p.housingTenure] = (housingTenureCounts[p.housingTenure] || 0) + 1;
    if (p.householdType) householdTypeCounts[p.householdType] = (householdTypeCounts[p.householdType] || 0) + 1;
    if (p.sex) sexCounts[p.sex] = (sexCounts[p.sex] || 0) + 1;
    if (p.speechRegister) speechRegisterCounts[p.speechRegister] = (speechRegisterCounts[p.speechRegister] || 0) + 1;
  }

  return {
    ok: corpus.loaded,
    loaded: corpus.loaded,
    schema: corpus.schema,
    count: corpus.count,
    sidoCount: Object.keys(sidoCounts).length,
    seoulGuCount: Object.keys(seoulGuCounts).length,
    sidoCounts,
    seoulGuCounts,
    ageBandCounts,
    incomeTierCounts,
    housingTenureCounts,
    householdTypeCounts,
    sexCounts,
    speechRegisterCounts,
    kosisAgeBandTvd: corpus.stratificationSummary?.kosisAgeBandTvd ?? null,
    kosisSidoTvd: corpus.stratificationSummary?.kosisSidoTvd ?? null,
    synthetic: corpus.synthetic,
    estimated: corpus.estimated,
    piiFree: corpus.piiFree,
    license: corpus.license,
  };
}

export function loadPanelBenchmarkCells(filePath = DEFAULT_BENCHMARK_CELLS_PATH) {
  const key = normalizePathKey(filePath, DEFAULT_BENCHMARK_CELLS_PATH);
  if (!key) return Object.freeze({ loaded: false, schema: null, measured: true, cells: Object.freeze({}), aliasMap: EMPTY_READONLY_MAP, temporalDriftPairs: Object.freeze([]), evaluationThresholds: Object.freeze({ measured: false }) });
  if (benchmarkCache.has(key)) return benchmarkCache.get(key);

  let entry;
  try {
    if (!fs.existsSync(key)) {
      entry = Object.freeze({
        loaded: false,
        schema: null,
        measured: true,
        cells: Object.freeze({}),
        aliasMap: EMPTY_READONLY_MAP,
        temporalDriftPairs: Object.freeze([]),
        evaluationThresholds: Object.freeze({ measured: false }),
      });
    } else {
      const parsed = JSON.parse(fs.readFileSync(key, 'utf8'));
      const cells = parsed?.cells && typeof parsed.cells === 'object' ? deepFreeze(parsed.cells) : Object.freeze({});
      const internalAliasMap = new Map();
      for (const [cid, cell] of Object.entries(cells)) {
        internalAliasMap.set(cid, cid);
        if (Array.isArray(cell?.aliases)) {
          for (const al of cell.aliases) {
            if (typeof al === 'string' && al.trim()) internalAliasMap.set(al.trim(), cid);
          }
        }
      }
      entry = Object.freeze({
        loaded: Object.keys(cells).length > 0,
        schema: typeof parsed?.schema === 'string' ? parsed.schema : null,
        measured: Boolean(parsed?.measured ?? true),
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : null,
        cells,
        aliasMap: createReadOnlyMapView(internalAliasMap),
        temporalDriftPairs: Array.isArray(parsed?.temporalDriftPairs) ? deepFreeze(parsed.temporalDriftPairs) : Object.freeze([]),
        evaluationThresholds: parsed?.evaluationThresholds && typeof parsed.evaluationThresholds === 'object'
          ? deepFreeze(parsed.evaluationThresholds)
          : Object.freeze({ measured: false }),
      });
    }
  } catch {
    entry = Object.freeze({
      loaded: false,
      schema: null,
      measured: true,
      cells: Object.freeze({}),
      aliasMap: EMPTY_READONLY_MAP,
      temporalDriftPairs: Object.freeze([]),
      evaluationThresholds: Object.freeze({ measured: false }),
    });
  }
  benchmarkCache.set(key, entry);
  return entry;
}

export function resolveBenchmarkCell(cellId, filePath = DEFAULT_BENCHMARK_CELLS_PATH) {
  if (typeof cellId !== 'string' || !cellId.trim()) return null;
  const loaded = loadPanelBenchmarkCells(filePath);
  const canonicalId = loaded.aliasMap.get(cellId.trim());
  if (!canonicalId) return null;
  return loaded.cells[canonicalId] || null;
}

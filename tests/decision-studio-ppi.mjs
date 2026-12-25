// Comprehensive verification suite for Round 13 Elevated Wave 2:
// 1. Deep Korean Persona Corpus (360 stratified citizens, 17 sido, 25 Seoul gu)
// 2. External Persona Importer & Offline Checker (PII, prototype-pollution, stratification)
// 3. Verified Korean Panel Benchmark Reference Cells (measured: true vs evaluationThresholds)
// 4. Dynamic Decision Studio (6 Korean RCT templates + custom, Wave 1 vs Wave K diffusion, CATE, why, liveMutated: false)
// 5. PPI / PPI++ Statistical Substitutability, Real-Data-Only Baseline Horse-Race, & Cross-Wave Temporal Drift
// 6. Live MindService HTTP endpoints + lazy deep-persona promotion + 413 body guard
// 7. Behavioral-History Wave 1 polish regressions & banned-punctuation/neg-zero hygiene
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  buildDeepPersonaCorpus,
  serializeDeepPersonaCorpus,
  DEFAULT_CORPUS_PATH,
} from '../scripts/build-kr-deep-personas.mjs';
import {
  detectPii,
  scrubPersonaText,
  validatePersonaCorpus,
  importPersonasFromJsonl,
  isBlockedPoliticianName,
  BLOCKED_POLITICIAN_NAMES,
} from '../scripts/import-kr-personas.mjs';
import {
  loadPersonaCorpus,
  lookupDeepPersona,
  getPersonaCorpusStats,
  loadPanelBenchmarkCells,
  resolveBenchmarkCell,
} from '../research/seoulsim/society/persona-corpus.mjs';
import {
  runDecisionStudio,
  listDecisionStudioTemplates,
  DECISION_STUDIO_SCHEMA,
} from '../research/seoulsim/society/decision-studio.mjs';
import {
  runPPICalibration,
  listBenchmarkCells,
  PPI_SCHEMA,
  MAX_ABS_PPI_VALUE,
} from '../research/seoulsim/society/ppi-calibration.mjs';
import { MindService, serve } from '../research/seoulsim/society/mind-service.mjs';
import {
  recordBehavioralEvent,
  evaluateBoundedRationalChoice,
  allocateDistributionFirst,
} from '../research/seoulsim/society/behavioral-history.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const BANNED_RE = new RegExp('[' + String.fromCharCode(0x2013, 0x2014, 0x00b7) + ']');
const t0 = Date.now();

function assertNoNegZero(obj, label = 'root') {
  if (typeof obj === 'number') {
    assert.ok(!Object.is(obj, -0), `negative zero at ${label}`);
    assert.ok(Number.isFinite(obj), `non-finite number at ${label}`);
    return;
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) assertNoNegZero(obj[i], `${label}[${i}]`);
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) assertNoNegZero(v, `${label}.${k}`);
  }
}

function httpReq(port, method, reqPath, bodyObj = null, rawBody = null) {
  return new Promise((resolve, reject) => {
    const payload = rawBody !== null ? rawBody : (bodyObj !== null ? JSON.stringify(bodyObj) : null);
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: payload !== null ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {},
      },
      res => {
        const chunks = [];
        res.on('data', d => chunks.push(d));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch {}
          resolve({ status: res.statusCode, text, json });
        });
      },
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

// =========================================================================
// Section 1: Deep Korean Persona Corpus (360 citizens, 17 sido, 25 Seoul gu)
// =========================================================================
{
  assert.ok(fs.existsSync(DEFAULT_CORPUS_PATH), 'kr-deep-personas.json must exist');
  const rawDisk = fs.readFileSync(DEFAULT_CORPUS_PATH, 'utf8');
  assert.ok(Buffer.byteLength(rawDisk, 'utf8') < 1300000, 'kr-deep-personas.json must be < 1.3 MB');
  assert.ok(!BANNED_RE.test(rawDisk), 'kr-deep-personas.json must have zero banned punctuation');

  const rebuilt = serializeDeepPersonaCorpus(buildDeepPersonaCorpus({ seed: 2026, count: 360 }));
  assert.equal(rawDisk, rebuilt, 'deterministic rebuild must be bit-identical');

  const parsed = JSON.parse(rawDisk);
  assertNoNegZero(parsed, 'kr-deep-personas');
  const val = validatePersonaCorpus(parsed, { strictStratification: true, expectedCount: 360 });
  assert.equal(val.ok, true, `corpus validation errors: ${val.errors.join('; ')}`);
  assert.equal(val.metrics.count, 360);
  assert.equal(val.metrics.sidoCovered, 17);
  assert.equal(val.metrics.seoulGuCovered, 25);
  assert.ok(val.metrics.kosisAgeBandTvd <= 0.01, `ageBand TVD too high: ${val.metrics.kosisAgeBandTvd}`);
  assert.ok(val.metrics.kosisSidoTvd <= 0.01, `sido TVD too high: ${val.metrics.kosisSidoTvd}`);
  assert.ok(val.metrics.lambdaSd >= 0.30, `lambda SD too narrow: ${val.metrics.lambdaSd}`);
}

// =========================================================================
// Section 2: External Persona Importer & PII / Security Enforcement
// =========================================================================
{
  assert.equal(detectPii('contact test@example.com for info'), 'email');
  assert.equal(detectPii('주민번호 900101-1234567'), 'korean_rrn');
  assert.equal(detectPii('연락처 010-1234-5678'), 'korean_mobile');
  assert.equal(detectPii('전화 02-555-1234'), 'korean_landline');
  assert.equal(detectPii('visit https://example.org/profile'), 'url');
  assert.equal(detectPii('강남구 역삼동 101동 203호'), 'street_address');
  assert.equal(detectPii('서울 마포구 거주 34세 소프트웨어 개발자'), null);

  const scrubbed = scrubPersonaText(`테스트\u2014문자\u2013점\u00b7\uD800끝`, 40);
  assert.ok(!BANNED_RE.test(scrubbed), 'scrubPersonaText must strip banned punctuation');

  const sampleJsonl = [
    // Valid Nemotron-Personas-Korea format
    JSON.stringify({
      uuid: 'npk-001',
      name: '김서준',
      age: 29,
      sex: '남자',
      province: '서울특별시',
      district: '서울-강남구',
      occupation: '소프트웨어 개발자',
      family_type: '1인 가구',
      housing_type: '월세 원룸',
      persona: '강남구에서 일하는 청년 개발자\u2014새로운 도구를 잘 활용한다.',
      hobbies_and_interests: '러닝, 카페탐방',
    }),
    // Valid consented Simile-style interview format
    JSON.stringify({
      id: 'sim-002',
      name: '박영숙',
      age: 68,
      sex: '여성',
      sido: '부산',
      householdType: 'single_senior',
      housingTenure: 'owner',
      transcript: [
        { q: 'life', a: '부산에서 오래 살았습니다.' },
        { q: 'wish', a: '동네 돌봄과 의료 접근성이 좋아지길 바랍니다.' },
      ],
    }),
    // PII row: email (must reject)
    JSON.stringify({ id: 'bad-email', age: 30, sex: '남성', sido: '서울', persona: 'user@example.com' }),
    // PII row: Korean mobile (must reject)
    JSON.stringify({ id: 'bad-phone', age: 30, sex: '남성', sido: '서울', persona: '010-9876-5432' }),
    // PII row: Korean RRN (must reject)
    JSON.stringify({ id: 'bad-rrn', age: 30, sex: '남성', sido: '서울', persona: '880202-2345678' }),
    // Prototype pollution row (must reject)
    '{"id":"bad-proto","__proto__":{"polluted":true},"age":30,"sex":"남성","sido":"서울"}',
    // Disallowed license row (must reject)
    JSON.stringify({ id: 'bad-lic', age: 35, sex: '여성', sido: '대구', license: 'PROPRIETARY' }),
    // Malformed JSON (must reject)
    '{broken json line',
  ].join('\n');

  const imp = importPersonasFromJsonl(sampleJsonl, { license: 'CC-BY-4.0', source: 'unit-test' });
  assert.equal(imp.ok, true);
  assert.equal(imp.importedCount, 2);
  assert.equal(imp.rejectedPii, 3);
  assert.equal(imp.rejectedForbiddenKeys, 1);
  assert.equal(imp.rejectedLicense, 1);
  assert.equal(imp.rejectedMalformed, 1);
  assert.equal(imp.corpus.personas[0].sido, '서울');
  assert.equal(imp.corpus.personas[0].gu, '강남구');
  assert.ok(!BANNED_RE.test(JSON.stringify(imp.corpus)), 'imported corpus must have zero banned punct');

  // Reject disallowed top-level license
  const badLic = importPersonasFromJsonl(sampleJsonl, { license: 'PROPRIETARY' });
  assert.equal(badLic.ok, false);
  assert.equal(badLic.error, 'unsupported_license');

  // CLI --check and --import --out to temp dir
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'koop-personas-test-'));
  try {
    const tmpIn = path.join(tmpDir, 'in.jsonl');
    const tmpOut = path.join(tmpDir, 'out.json');
    fs.writeFileSync(tmpIn, sampleJsonl, 'utf8');
    const chkOut = JSON.parse(execFileSync('node', ['scripts/import-kr-personas.mjs', '--check'], { cwd: REPO_ROOT, encoding: 'utf8' }));
    assert.equal(chkOut.ok, true);
    const impOut = JSON.parse(execFileSync('node', ['scripts/import-kr-personas.mjs', '--import', tmpIn, '--out', tmpOut], { cwd: REPO_ROOT, encoding: 'utf8' }));
    assert.equal(impOut.ok, true);
    assert.equal(impOut.importedCount, 2);
    assert.ok(fs.existsSync(tmpOut));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// =========================================================================
// Section 3: Verified Korean Panel Benchmark Reference Cells
// =========================================================================
{
  const bench = loadPanelBenchmarkCells();
  assert.equal(bench.loaded, true);
  assert.equal(bench.measured, true);
  assert.equal(bench.evaluationThresholds.measured, false, 'thresholds must stay measured: false');

  const requiredIds = [
    'kostat_2024_life_satisfaction',
    'kostat_2024_loneliness_rate',
    'kdca_2024_stress_perception_rate',
    'son2025_daily_contacts_mean',
    'kmp_2024_2025_generative_ai_use',
    'kmp_2024_2025_short_form_video_use',
    'mois_2024_adult_age_band_shares',
    'kostat_2024_one_person_household_share',
    'kostat_2025_housing_tenure_shares',
    'kostat_2024_fertility_tfr',
    'kostat_2025_seoul_employment_rate',
    'kostat_2024_affect_by_income',
  ];
  for (const cid of requiredIds) {
    const c = resolveBenchmarkCell(cid);
    assert.ok(c, `missing benchmark cell ${cid}`);
    assert.equal(c.measured, true, `${cid} must be measured: true`);
    assert.ok(typeof c.agency === 'string' && c.agency.length > 0);
    assert.ok(typeof c.period === 'string' && c.period.length > 0);
    assert.ok(typeof c.reference === 'string' && c.reference.length > 0);
  }
  assert.equal(resolveBenchmarkCell('kmp_generative_ai_use')?.id, 'kmp_2024_2025_generative_ai_use');
  assert.equal(resolveBenchmarkCell('kmp_short_form_video_use')?.id, 'kmp_2024_2025_short_form_video_use');
  assert.equal(resolveBenchmarkCell('kostat_2024_life_satisfaction').value, 6.4);
  assert.equal(resolveBenchmarkCell('kostat_2024_loneliness_rate').value, 0.211);
  assert.equal(resolveBenchmarkCell('kdca_2024_stress_perception_rate').value, 0.259);
  assert.equal(resolveBenchmarkCell('son2025_daily_contacts_mean').value, 4.81);
  assert.equal(resolveBenchmarkCell('kmp_2024_2025_generative_ai_use').wave2024, 0.137);
  assert.equal(resolveBenchmarkCell('kmp_2024_2025_generative_ai_use').wave2025, 0.316);
  assert.equal(resolveBenchmarkCell('kmp_2024_2025_short_form_video_use').wave2024, 0.696);
  assert.equal(resolveBenchmarkCell('kmp_2024_2025_short_form_video_use').wave2025, 0.865);
}

// =========================================================================
// Section 4: Dynamic Decision Studio (6 Templates + Custom + Fuzzing)
// =========================================================================
{
  const templates = listDecisionStudioTemplates();
  assert.equal(templates.length, 6);
  const expectedTplIds = [
    'seoul_transit_climate_card',
    'retail_dining_price_promo',
    'youth_housing_jeonse_wolse',
    'digital_ai_subscription',
    'senior_smart_care',
    'regional_relocation_incentive',
  ];
  assert.deepEqual(templates.map(t => t.id), expectedTplIds);

  // Run every one of the 6 templates
  for (const tplId of expectedTplIds) {
    const out = runDecisionStudio({ templateId: tplId, waves: 5, seeds: [2026, 2027], maxCitizens: 80 });
    assert.equal(out.ok, true, `${tplId} failed: ${out.detail}`);
    assert.equal(out.schema, DECISION_STUDIO_SCHEMA);
    assert.equal(out.matchedRng, true);
    assert.equal(out.liveMutated, false);
    assert.equal(out.estimated, true);
    assert.ok(out.comparisons.length >= 1);
    assert.ok(out.comparisons[0].mechanisms.topPositiveDrivers.length >= 1);
    assert.ok(out.comparisons[0].subgroupCATE.ageBand);
    assert.ok(out.comparisons[0].subgroupCATE.incomeTier);
    assert.ok(out.comparisons[0].subgroupCATE.housingTenure);
    assert.ok(out.comparisons[0].subgroupCATE.regionGroup);
    assertNoNegZero(out, `ds:${tplId}`);
    assert.ok(!BANNED_RE.test(JSON.stringify(out)), `banned punct in ${tplId}`);
  }

  // Wave 1 static vs Wave 8 dynamic equilibrium shift on Seoul Climate Card
  const seoulRes = runDecisionStudio({
    templateId: 'seoul_transit_climate_card',
    cohort: { sido: '서울특별시', panel: 'kosis_adult' },
    waves: 8,
    seeds: [2026, 2027, 2028],
  });
  assert.equal(seoulRes.ok, true);
  assert.equal(seoulRes.cohort.matchedCount, 67);
  const comp = seoulRes.comparisons[0];
  assert.ok(comp.waveKDynamic.ate > comp.wave1Static.ate, 'Wave 8 dynamic diffusion should amplify transit pass adoption vs Wave 1 static');
  assert.ok(comp.socialAmplification.deltaPp > 0);
  assert.equal(comp.socialAmplification.direction, 'amplified');

  // Rich cohort filters: gu, ageBand 60+ alias, housingTenure, ksic, incomeTier
  const guRes = runDecisionStudio({ templateId: 'seoul_transit_climate_card', cohort: { gu: ['강남구', '송파'] }, waves: 3, seeds: [2026] });
  assert.equal(guRes.ok, true);
  assert.ok(guRes.cohort.matchedCount >= 4);

  const seniorRes = runDecisionStudio({ templateId: 'senior_smart_care', cohort: { ageBand: '60+' }, waves: 4, seeds: [2026] });
  assert.equal(seniorRes.ok, true);
  assert.equal(seniorRes.cohort.matchedCount, 63 + 54);

  const renterRes = runDecisionStudio({ templateId: 'youth_housing_jeonse_wolse', cohort: { housingTenure: ['wolse', 'jeonse'], ageBand: ['18-29', '30-39'] }, waves: 4, seeds: [2026] });
  assert.equal(renterRes.ok, true);
  assert.ok(renterRes.cohort.matchedCount > 10);

  // Explicit empty cohort handling
  const emptyRes = runDecisionStudio({ templateId: 'seoul_transit_climate_card', cohort: { sido: '제주', gu: '강남구' }, waves: 3, seeds: [2026] });
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.error, 'empty_cohort');
  assert.equal(emptyRes.cohort.matchedCount, 0);
  assert.equal(emptyRes.liveMutated, false);

  // Custom mode + matchedRng exact 0 ATE when control === treatment
  const identicalOpts = [
    { id: 'keep', labelKo: '유지', labelEn: 'Keep', isDefault: true, gain: 0.5, loss: 0.2 },
    { id: 'adopt', labelKo: '채택', labelEn: 'Adopt', isDefault: false, gain: 0.7, loss: 0.3 },
  ];
  const zeroAte = runDecisionStudio({
    templateId: 'custom',
    domain: 'spending',
    primaryNorm: 'shop_solidarity',
    targetOptionId: 'adopt',
    waves: 4,
    seeds: [2026, 2027],
    maxCitizens: 40,
    arms: [
      { id: 'ctrl', role: 'control', options: identicalOpts },
      { id: 'trt', role: 'treatment', options: identicalOpts },
    ],
  });
  assert.equal(zeroAte.ok, true);
  assert.equal(zeroAte.comparisons[0].wave1Static.ate, 0);
  assert.equal(zeroAte.comparisons[0].waveKDynamic.ate, 0);

  // liveMutated: false proof on both corpus and MindService.hot
  const corpusSnapBefore = JSON.stringify(loadPersonaCorpus().personas[0]);
  const msLive = new MindService();
  msLive.observe('kr-p-001', 10, '물가가 올라서 장보기가 부담된다', 'obs');
  msLive.observe('custom-live-1', 11, '이웃과 안부를 나누며 산책했다', 'obs');
  const hotSnapBefore = JSON.stringify([...msLive.hot.entries()].map(([id, m]) => [id, m.mood, m.behavioralHistory.events.length, m.cognitive.norms, m.opinions]));
  const hybridOut = msLive.runDecisionStudio({
    templateId: 'retail_dining_price_promo',
    cohort: { source: 'hybrid' },
    waves: 4,
    seeds: [2026],
    maxCitizens: 50,
  });
  assert.equal(hybridOut.ok, true);
  assert.equal(hybridOut.liveMutated, false);
  const liveOnlyOut = msLive.runDecisionStudio({
    templateId: 'senior_smart_care',
    cohort: { source: 'live_minds' },
    waves: 3,
    seeds: [2026],
  });
  assert.equal(liveOnlyOut.ok, true);
  assert.equal(liveOnlyOut.cohort.matchedCount, 2);
  assert.equal(JSON.stringify(loadPersonaCorpus().personas[0]), corpusSnapBefore, 'corpus must never mutate');
  const hotSnapAfter = JSON.stringify([...msLive.hot.entries()].map(([id, m]) => [id, m.mood, m.behavioralHistory.events.length, m.cognitive.norms, m.opinions]));
  assert.equal(hotSnapAfter, hotSnapBefore, 'MindService.hot must never mutate during Decision Studio');

  // Hostile payload fuzzing
  assert.equal(runDecisionStudio({ waves: 99 }).ok, false);
  assert.equal(runDecisionStudio({ waves: 0 }).ok, false);
  assert.equal(runDecisionStudio({ seeds: [1, 2, 3, 4, 5, 6] }).ok, false);
  assert.equal(runDecisionStudio({ templateId: 'nonexistent_template' }).ok, false);
  assert.equal(runDecisionStudio({ maxCitizens: 999 }).ok, false);
  assert.equal(runDecisionStudio(JSON.parse('{"__proto__":{"x":1}}')).ok, false);
  assert.equal(runDecisionStudio({ constructor: {} }).ok, false);
  assert.equal(runDecisionStudio({ waves: NaN }).ok, false);
  assert.equal(runDecisionStudio({ templateId: 'bad\uD800surrogate' }).ok, false);
  const sparseSeeds = [2026];
  sparseSeeds[2] = 2028;
  assert.equal(runDecisionStudio({ seeds: sparseSeeds }).ok, false);
  const throwingSpec = {};
  Object.defineProperty(throwingSpec, 'waves', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(runDecisionStudio(throwingSpec).ok, false);
}

// =========================================================================
// Section 5: PPI / PPI++ Calibration, Horse-Race, Coverage & Temporal Drift
// =========================================================================
{
  // 5a. Strong correlation (r ~ 0.85) with biased twin (+0.12) -> PPI++ debiases & cuts variance significantly
  const n = 80;
  const N = 400;
  const yLab = [];
  const yHatLab = [];
  const yHatUnlab = [];
  const demo = [];
  const bands = ['18-29', '30-39', '40-49', '50-59', '60-69', '70+'];
  const lcg = (() => { let s = 1234567; return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return (s + 0.5) / 4294967296; }; })();
  const gauss = () => Math.sqrt(-2 * Math.log(lcg())) * Math.cos(2 * Math.PI * lcg());
  for (let i = 0; i < n; i++) {
    const z1 = gauss();
    const z2 = gauss();
    const y = 0.50 + 0.18 * z1;
    const yh = 0.62 + 0.18 * (0.85 * z1 + Math.sqrt(1 - 0.85 ** 2) * z2);
    yLab.push(y);
    yHatLab.push(yh);
    demo.push({ ageBand: bands[i % 6], sex: i % 2 ? '여성' : '남성' });
  }
  for (let j = 0; j < N; j++) {
    const z1 = gauss();
    const z2 = gauss();
    yHatUnlab.push(0.62 + 0.18 * (0.85 * z1 + Math.sqrt(1 - 0.85 ** 2) * z2));
  }

  const ppiStrong = runPPICalibration({
    yLab,
    yHatLab,
    yHatUnlab,
    demographics: demo,
    priorWaveMean: 0.42,
    scaleType: 'proportion',
    includeCoverageCheck: true,
    coverageTrials: 120,
    seed: 2026,
  });
  assert.equal(ppiStrong.ok, true);
  assert.equal(ppiStrong.schema, PPI_SCHEMA);
  assert.equal(ppiStrong.estimated, true);
  assertNoNegZero(ppiStrong, 'ppiStrong');
  assert.ok(!BANNED_RE.test(JSON.stringify(ppiStrong)));

  // Mathematical guarantees: V(PPI++) <= min(V(Classical), V(Classic PPI))
  assert.ok(ppiStrong.estimators.ppiPlusPlus.variance <= ppiStrong.estimators.classical.variance + 1e-12);
  assert.ok(ppiStrong.estimators.ppiPlusPlus.variance <= ppiStrong.estimators.classicPpi.variance + 1e-12);
  assert.ok(ppiStrong.estimators.ppiPlusPlus.lambdaHat > 0.5 && ppiStrong.estimators.ppiPlusPlus.lambdaHat <= 1.0);
  assert.ok(ppiStrong.substitutability.pairedCorrelationR > 0.70);
  assert.ok(ppiStrong.substitutability.varianceReductionPct > 40);
  assert.ok(ppiStrong.substitutability.humanMeasurementSavingsPct > 40);
  assert.equal(ppiStrong.horseRace.baselines.grandMean.available, true);
  assert.equal(ppiStrong.horseRace.baselines.ageSexRegression.available, true);
  assert.equal(ppiStrong.horseRace.baselines.priorWave.available, true);
  assert.equal(ppiStrong.horseRace.skillVerdict.twinsAddPositiveSkill, true);
  // Coverage check: biased naive collapses while PPI++ maintains ~95% coverage
  assert.ok(ppiStrong.coverageDiagnostics.empiricalCoverage.ppiPlusPlus >= 0.85);
  assert.ok(ppiStrong.coverageDiagnostics.empiricalCoverage.naiveSynthetic < 0.50);

  // 5b. Uncorrelated / anti-correlated twins (r <= 0) -> honest real_data_baseline_wins & lambdaHat = 0
  const yLabNeg = [0.2, 0.4, 0.6, 0.8, 0.3, 0.7, 0.5, 0.9, 0.1, 0.6];
  const yHatLabNeg = yLabNeg.map(v => 1.0 - v);
  const ppiNeg = runPPICalibration({ yLab: yLabNeg, yHatLab: yHatLabNeg, yHatUnlab: [0.5, 0.6, 0.4, 0.7] });
  assert.equal(ppiNeg.ok, true);
  assert.equal(ppiNeg.estimators.ppiPlusPlus.lambdaHat, 0);
  assert.equal(ppiNeg.estimators.ppiPlusPlus.estimate, ppiNeg.estimators.classical.estimate);
  assert.equal(ppiNeg.substitutability.varianceReductionPct, 0);
  assert.equal(ppiNeg.horseRace.skillVerdict.twinsAddPositiveSkill, false);
  assert.equal(ppiNeg.horseRace.skillVerdict.verdict, 'real_data_baseline_wins');

  // 5c. Korea Media Panel 2024->2025 Temporal Drift checks directly against kr-panel-benchmark-cells.json
  const driftGenAi = runPPICalibration({ benchmarkCellId: 'kmp_generative_ai_use', n: 60, N: 360, correlation: 0.70 });
  assert.equal(driftGenAi.ok, true);
  assert.equal(driftGenAi.benchmarkCell.id, 'kmp_2024_2025_generative_ai_use');
  assert.equal(driftGenAi.benchmarkCell.measured, true);
  assert.equal(driftGenAi.temporalDrift.shiftPp, 17.9);
  assert.equal(driftGenAi.temporalDrift.driftSeverity, 'high');
  assert.equal(driftGenAi.temporalDrift.temporalDriftWarning, true);

  const driftShortForm = runPPICalibration({ benchmarkCellId: 'kmp_short_form_video_use', n: 60, N: 360, correlation: 0.70 });
  assert.equal(driftShortForm.ok, true);
  assert.equal(driftShortForm.benchmarkCell.id, 'kmp_2024_2025_short_form_video_use');
  assert.equal(driftShortForm.temporalDrift.shiftPp, 16.9);
  assert.equal(driftShortForm.temporalDrift.driftSeverity, 'high');
  assert.equal(driftShortForm.temporalDrift.temporalDriftWarning, true);

  // 5d. Edge cases: constant yHat, constant y, hostile inputs
  const constYHat = runPPICalibration({ yLab: [0.2, 0.5, 0.8], yHatLab: [0.4, 0.4, 0.4], yHatUnlab: [0.4, 0.4] });
  assert.equal(constYHat.ok, true);
  assert.equal(constYHat.estimators.ppiPlusPlus.lambdaHat, 0);
  assertNoNegZero(constYHat, 'constYHat');

  const constY = runPPICalibration({ yLab: [0.5, 0.5, 0.5], yHatLab: [0.2, 0.5, 0.8], yHatUnlab: [0.3, 0.6] });
  assert.equal(constY.ok, true);
  assert.equal(constY.estimators.ppiPlusPlus.se, 0);
  assertNoNegZero(constY, 'constY');

  assert.equal(runPPICalibration({ yLab: [0.5], yHatLab: [0.5], yHatUnlab: [0.5] }).ok, false);
  assert.equal(runPPICalibration({ yLab: [0.5, 0.6], yHatLab: [0.5], yHatUnlab: [0.5] }).ok, false);
  assert.equal(runPPICalibration({ yLab: [0.5, 0.6], yHatLab: [0.5, 0.6], yHatUnlab: [] }).ok, false);
  assert.equal(runPPICalibration({ yLab: [0.5, NaN], yHatLab: [0.5, 0.6], yHatUnlab: [0.5] }).ok, false);
  assert.equal(runPPICalibration({ yLab: [0.5, Infinity], yHatLab: [0.5, 0.6], yHatUnlab: [0.5] }).ok, false);
  assert.equal(runPPICalibration({ alpha: 0.9, benchmarkCellId: 'kmp_generative_ai_use' }).ok, false);
  assert.equal(runPPICalibration(JSON.parse('{"__proto__":{"polluted":1}}')).ok, false);
  const sparseY = [0.2];
  sparseY[2] = 0.8;
  assert.equal(runPPICalibration({ yLab: sparseY, yHatLab: [0.2, 0.5, 0.8], yHatUnlab: [0.5] }).ok, false);
  assert.equal(listBenchmarkCells().length >= 12, true);
}

// =========================================================================
// Section 6: Live MindService HTTP + Lazy Deep-Persona Promotion + 413 Guard
// =========================================================================
{
  const ms = new MindService();
  // Unpromoted IDs occupy 0 slots
  assert.equal(ms.hot.size, 0);
  assert.equal(ms.cold.size, 0);

  // Promoting deep persona kr-p-001 hydrates 10-Q grounding + 6 pre-sim behavioralHistory events without mutating frozen corpus
  const rawFrozenBefore = JSON.stringify(lookupDeepPersona('kr-p-001'));
  const m1 = ms.mind('kr-p-001');
  assert.equal(m1.grounding.source, 'deep_corpus');
  assert.equal(m1.grounding.transcript.length, 10);
  assert.equal(m1.behavioralHistory.events.length, 6);
  assert.ok(m1.deepPersona && m1.deepPersona.id === 'kr-p-001');
  // Mutating live mind must NEVER mutate frozen corpus
  m1.p.hobbies.push('테스트변형');
  recordBehavioralEvent(m1, { t: 99, domain: 'spending', action: 'cut_discretionary', outcome: -0.2, magnitude: 0.5, context: 'live_mut' });
  assert.equal(JSON.stringify(lookupDeepPersona('kr-p-001')), rawFrozenBefore, 'frozen corpus must remain immutable');

  const srv = await serve(ms, 0);
  const port = srv.address().port;
  try {
    const ps = await httpReq(port, 'GET', '/personas/stats');
    assert.equal(ps.status, 200);
    assert.equal(ps.json.count, 360);
    assert.equal(ps.json.sidoCount, 17);
    assert.equal(ps.json.seoulGuCount, 25);
    assert.equal(ps.json.promotedHotCount, 1);

    const tpls = await httpReq(port, 'GET', '/decision-studio/templates');
    assert.equal(tpls.status, 200);
    assert.equal(tpls.json.templates.length, 6);

    const bms = await httpReq(port, 'GET', '/ppi-calibrate/benchmarks');
    assert.equal(bms.status, 200);
    assert.ok(bms.json.cells.length >= 12);

    const hotBefore = ms.hot.size;
    const dsOk = await httpReq(port, 'POST', '/decision-studio', { templateId: 'seoul_transit_climate_card', cohort: { sido: '서울' }, waves: 4, seeds: [2026], maxCitizens: 30 });
    assert.equal(dsOk.status, 200);
    assert.equal(dsOk.json.ok, true);
    assert.equal(dsOk.json.liveMutated, false);
    assert.equal(ms.hot.size, hotBefore, 'POST /decision-studio must not mutate hot map');

    const dsEmpty = await httpReq(port, 'POST', '/decision-studio', { templateId: 'seoul_transit_climate_card', cohort: { sido: '제주', gu: '강남구' } });
    assert.equal(dsEmpty.status, 400);
    assert.equal(dsEmpty.json.error, 'empty_cohort');

    const dsBad = await httpReq(port, 'POST', '/decision-studio', { waves: 99 });
    assert.equal(dsBad.status, 400);

    const ppiOk = await httpReq(port, 'POST', '/ppi-calibrate', { benchmarkCellId: 'kmp_generative_ai_use', n: 40, N: 200 });
    assert.equal(ppiOk.status, 200);
    assert.equal(ppiOk.json.temporalDrift.shiftPp, 17.9);

    const ppiBad = await httpReq(port, 'POST', '/ppi-calibrate', { yLab: [0.5], yHatLab: [0.5], yHatUnlab: [0.5] });
    assert.equal(ppiBad.status, 400);

    // 413 guard (> 1 MiB) and spoof-proof {"__tooLarge": true}
    const spoofRes = await httpReq(port, 'POST', '/ppi-calibrate', { __tooLarge: true, benchmarkCellId: 'kmp_generative_ai_use' });
    assert.equal(spoofRes.status, 200, 'JSON {"__tooLarge": true} must not spoof 413');
    const bigBody = '{"pad":"' + 'a'.repeat(1100000) + '"}';
    const overRes = await httpReq(port, 'POST', '/decision-studio', null, bigBody);
    assert.equal(overRes.status, 413);
    assert.equal(overRes.json.error, 'payload_too_large');
  } finally {
    srv.close();
  }
}

// =========================================================================
// Section 7: Behavioral-History Wave 1 Polish Regression Tests
// =========================================================================
{
  // 7a. Sub-threshold sparse array + Array.prototype[0] trap must not leak
  const savedProto0 = Object.getOwnPropertyDescriptor(Array.prototype, 0);
  try {
    Object.defineProperty(Array.prototype, 0, {
      value: { t: 1, domain: 'spending', action: 'impulse_spend', outcome: 1, magnitude: 1, context: 'proto_leak' },
      configurable: true,
      writable: true,
    });
    const sparseEvents = new Array(25);
    for (let i = 1; i < 25; i++) {
      sparseEvents[i] = { seq: i, t: i, domain: 'spending', action: 'cut_discretionary', outcome: -0.2, magnitude: 0.5, context: 'ok' };
    }
    const sparseDedup = new Array(50);
    sparseDedup[1] = 'k1';
    const testMind = {
      id: 'polish-sparse-1',
      p: { age: 35, inc: 400 },
      psyche: { b5: [0, 0, 0, 0, 0], jeong: 50, nunchi: 50 },
      behavioralHistory: {
        schema: 'koop-bh/1',
        maxEvents: 24,
        nextSeq: 25,
        totalRecorded: 24,
        events: sparseEvents,
        recentDedupKeys: sparseDedup,
        domainCounts: {},
        domainMeanOutcome: {},
        lastRecordedT: 24,
      },
    };
    const rec = recordBehavioralEvent(testMind, { t: 26, domain: 'spending', action: 'precautionary_save', outcome: 0.3, magnitude: 0.6, context: 'fresh' }, { dedupKey: 'fresh_k' });
    assert.equal(rec.recorded, true);
    assert.ok(testMind.behavioralHistory.events.every(e => e.context !== 'proto_leak'), 'Array.prototype[0] must never leak into trimmed events');
  } finally {
    if (savedProto0) Object.defineProperty(Array.prototype, 0, savedProto0);
    else delete Array.prototype[0];
  }

  // 7b. Single-read element TOCTOU in evaluateBoundedRationalChoice: events[0] read strictly ONCE across K options
  let readCount = 0;
  const evArr = [];
  Object.defineProperty(evArr, 0, {
    enumerable: true,
    configurable: true,
    get() {
      readCount += 1;
      return { t: 10, domain: 'spending', action: 'cut_discretionary', outcome: -0.3, magnitude: 0.7, context: 'toctou_once' };
    },
  });
  const toctouMind = {
    id: 'polish-toctou-1',
    p: { age: 38, inc: 380 },
    psyche: { b5: [0, 0.2, 0, 0, 0.3], jeong: 55, nunchi: 55 },
    behavioralHistory: { schema: 'koop-bh/1', maxEvents: 24, nextSeq: 2, totalRecorded: 1, events: evArr, recentDedupKeys: [] },
  };
  const chOut = evaluateBoundedRationalChoice(toctouMind, {
    domain: 'spending',
    options: [
      { id: 'a', isDefault: true, gain: 0.5, loss: 0.2, action: 'cut_discretionary' },
      { id: 'b', gain: 0.6, loss: 0.3, action: 'maintain_budget' },
      { id: 'c', gain: 0.7, loss: 0.4, action: 'maintain_spending' },
      { id: 'd', gain: 0.4, loss: 0.1, action: 'precautionary_save' },
    ],
  });
  assert.equal(chOut.ok, true);
  assert.equal(readCount, 1, `events[0] must be read strictly once, got ${readCount}`);

  // 7c. Fractional-span scale invariance in allocateDistributionFirst (K=5 [0..0.05] & K=2 [0..1e-5])
  const minds = Array.from({ length: 40 }, (_, i) => ({
    id: `scale-${i}`,
    p: { age: 22 + (i % 55), inc: 250 + (i % 7) * 90 },
    psyche: { b5: [0, 0, 0, 0, 0], jeong: 50, nunchi: 50 },
  }));
  const k5Large = allocateDistributionFirst(minds, {
    domain: 'spending',
    options: [0, 1.25, 2.5, 3.75, 5].map((v, i) => ({ id: `o${i}`, value: v })),
  });
  const k5Frac = allocateDistributionFirst(minds, {
    domain: 'spending',
    options: [0, 0.0125, 0.025, 0.0375, 0.05].map((v, i) => ({ id: `o${i}`, value: v })),
  });
  assert.equal(k5Large.ok, true);
  assert.equal(k5Frac.ok, true);
  assert.ok(Math.abs(k5Large.calibratedSdRatio - k5Frac.calibratedSdRatio) < 0.05, `K=5 fractional span must be scale-invariant: ${k5Large.calibratedSdRatio} vs ${k5Frac.calibratedSdRatio}`);
  assert.ok(Math.abs(k5Large.empiricalSdRatio - k5Frac.empiricalSdRatio) < 0.05, `K=5 empiricalSdRatio must be scale-invariant: ${k5Large.empiricalSdRatio} vs ${k5Frac.empiricalSdRatio}`);

  const k2Large = allocateDistributionFirst(minds, {
    domain: 'spending',
    options: [{ id: 'no', value: 0 }, { id: 'yes', value: 1 }],
  });
  const k2Tiny = allocateDistributionFirst(minds, {
    domain: 'spending',
    options: [{ id: 'no', value: 0 }, { id: 'yes', value: 1e-5 }],
  });
  assert.equal(k2Large.ok, true);
  assert.equal(k2Tiny.ok, true);
  assert.ok(Math.abs(k2Large.calibratedSdRatio - k2Tiny.calibratedSdRatio) < 0.05, `K=2 tiny span must be scale-invariant: ${k2Large.calibratedSdRatio} vs ${k2Tiny.calibratedSdRatio}`);
  assert.ok(Math.abs(k2Large.empiricalSdRatio - k2Tiny.empiricalSdRatio) < 0.05, `K=2 empiricalSdRatio must be scale-invariant: ${k2Large.empiricalSdRatio} vs ${k2Tiny.empiricalSdRatio}`);
}

// =========================================================================
// Section 8: Wave 2 Iteration 2 Remediation Regression Tests
// =========================================================================
{
  // 8a. Real Korean politician name blocklist in corpus & importer
  const corpus = loadPersonaCorpus();
  assert.equal(corpus.personas.length, 360);
  const blockedHits = corpus.personas.filter(p => isBlockedPoliticianName(p.name));
  assert.equal(blockedHits.length, 0, `expected 0 blocked politician names in corpus, got ${blockedHits.map(x => `${x.id}:${x.name}`).join(', ')}`);
  assert.ok(BLOCKED_POLITICIAN_NAMES.size >= 100);
  for (const blockedName of ['안철수', '강만수', '한동훈', '한덕수', '조정훈', '전혜숙']) {
    assert.equal(isBlockedPoliticianName(blockedName), true, `expected ${blockedName} in blocklist`);
  }
  const polJsonl = [
    JSON.stringify({ id: 'pol-1', name: '안철수', age: 52, sex: '남성', sido: '서울', gu: '강남구' }),
    JSON.stringify({ id: 'pol-2', name: '강만수', age: 68, sex: '남성', sido: '서울', gu: '서초구' }),
    JSON.stringify({ id: 'pol-3', name: '한동훈', age: 51, sex: '남성', sido: '서울', gu: '강남구' }),
    JSON.stringify({ id: 'clean-1', name: '김도윤', age: 31, sex: '남성', sido: '서울', gu: '마포구' }),
  ].join('\n');
  const polImp = importPersonasFromJsonl(polJsonl, { license: 'CC-BY-4.0', source: 'pol-check' });
  assert.equal(polImp.ok, true);
  assert.equal(polImp.importedCount, 1);
  assert.equal(polImp.rejectedPolitician, 3);
  assert.equal(polImp.corpus.personas[0].id, 'clean-1');

  // validatePersonaCorpus rejects a corpus containing a blocked politician name
  const badPolCorpus = JSON.parse(JSON.stringify(polImp.corpus));
  badPolCorpus.personas[0].name = '안철수';
  const badPolVal = validatePersonaCorpus(badPolCorpus, { strictStratification: false });
  assert.equal(badPolVal.ok, false);
  assert.ok(badPolVal.errors.some(e => e.includes('blocked real politician')));

  // 8b. Prototype templateId, boolean cohort filters, and FORBIDDEN_OBJECT_KEYS as string values
  for (const protoTpl of ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty']) {
    const r = runDecisionStudio({ templateId: protoTpl, waves: 1, seeds: [2026], maxCitizens: 5 });
    assert.equal(r.ok, false, `templateId=${protoTpl} must return bad_request, not throw`);
    assert.equal(r.error, 'bad_request');
  }
  for (const badCohort of [
    { gu: true },
    { ksic: [false] },
    { role: false },
    { sido: true },
    { ageBand: [true] },
    { speechRegister: false },
  ]) {
    const r = runDecisionStudio({ templateId: 'seoul_transit_climate_card', cohort: badCohort, waves: 1, seeds: [2026], maxCitizens: 5 });
    assert.equal(r.ok, false, `boolean cohort filter ${JSON.stringify(badCohort)} must return bad_request`);
    assert.equal(r.error, 'bad_request');
  }
  assert.equal(
    runDecisionStudio({
      arms: [{ id: '__proto__', options: [{ id: 'a', gain: 0.5 }, { id: 'b', gain: 0.6 }] }],
      waves: 1,
      seeds: [2026],
      maxCitizens: 5,
    }).ok,
    false,
    'arm.id=__proto__ must be rejected',
  );
  assert.equal(
    runDecisionStudio({
      arms: [{ id: 'ctrl', options: [{ id: '__proto__', gain: 0.5 }, { id: 'b', gain: 0.6 }] }],
      waves: 1,
      seeds: [2026],
      maxCitizens: 5,
    }).ok,
    false,
    'option.id=__proto__ must be rejected',
  );
  assert.equal(
    runDecisionStudio({
      templateId: 'seoul_transit_climate_card',
      targetOptionId: 'toString',
      waves: 1,
      seeds: [2026],
      maxCitizens: 5,
    }).ok,
    false,
    'targetOptionId=toString must be rejected',
  );

  // Distinct custom payoffs must yield distinct configHash
  const chA = runDecisionStudio({
    arms: [
      { id: 'c', role: 'control', options: [{ id: 'o1', isDefault: true, gain: 0.4, loss: 0.2 }, { id: 'o2', gain: 0.5, loss: 0.3 }] },
      { id: 't', role: 'treatment', options: [{ id: 'o1', isDefault: true, gain: 0.4, loss: 0.2 }, { id: 'o2', gain: 0.9, loss: 0.1 }] },
    ],
    waves: 1,
    seeds: [2026],
    maxCitizens: 10,
  });
  const chB = runDecisionStudio({
    arms: [
      { id: 'c', role: 'control', options: [{ id: 'o1', isDefault: true, gain: 0.4, loss: 0.2 }, { id: 'o2', gain: 0.5, loss: 0.3 }] },
      { id: 't', role: 'treatment', options: [{ id: 'o1', isDefault: true, gain: 0.4, loss: 0.2 }, { id: 'o2', gain: 0.1, loss: 0.9 }] },
    ],
    waves: 1,
    seeds: [2026],
    maxCitizens: 10,
  });
  assert.equal(chA.ok, true);
  assert.equal(chB.ok, true);
  assert.notEqual(chA.configHash, chB.configHash, 'distinct custom payoffs must yield distinct configHash');

  // 8c. Strict single-read TOCTOU getters in decision-studio.mjs & ppi-calibration.mjs
  {
    const counts = { templateId: 0, waves: 0, seeds: 0, cohort: 0, sido: 0, arms: 0, arm0: 0, opt0: 0, gain: 0 };
    const optObj = { id: 'a', isDefault: true };
    Object.defineProperty(optObj, 'gain', {
      enumerable: true,
      get() { counts.gain += 1; return 0.5; },
    });
    const optsArr = [undefined, { id: 'b', gain: 0.7 }];
    Object.defineProperty(optsArr, 0, {
      enumerable: true,
      get() { counts.opt0 += 1; return optObj; },
    });
    const armObj = { id: 'ctrl', role: 'control', options: optsArr };
    const armsArr = [];
    Object.defineProperty(armsArr, 0, {
      enumerable: true,
      get() { counts.arm0 += 1; return armObj; },
    });
    const cohortObj = {};
    Object.defineProperty(cohortObj, 'sido', {
      enumerable: true,
      get() { counts.sido += 1; return '서울'; },
    });
    const specObj = { maxCitizens: 5 };
    Object.defineProperty(specObj, 'templateId', { enumerable: true, get() { counts.templateId += 1; return 'custom'; } });
    Object.defineProperty(specObj, 'waves', { enumerable: true, get() { counts.waves += 1; return 1; } });
    Object.defineProperty(specObj, 'seeds', { enumerable: true, get() { counts.seeds += 1; return [2026]; } });
    Object.defineProperty(specObj, 'cohort', { enumerable: true, get() { counts.cohort += 1; return cohortObj; } });
    Object.defineProperty(specObj, 'arms', { enumerable: true, get() { counts.arms += 1; return armsArr; } });
    const dsSingle = runDecisionStudio(specObj);
    assert.equal(dsSingle.ok, true);
    for (const [k, c] of Object.entries(counts)) {
      assert.equal(c, 1, `decision-studio getter '${k}' must be read strictly once, got ${c}`);
    }

    // Throwing getter on read 1 returns clean bad_request; read-2 throw is never reached
    const throwSpec = {};
    Object.defineProperty(throwSpec, 'waves', { enumerable: true, get() { throw new Error('BOOM_READ_1'); } });
    const dsThrow = runDecisionStudio(throwSpec);
    assert.equal(dsThrow.ok, false);
    assert.equal(dsThrow.error, 'bad_request');

    // PPI++ strict single-read getter count === 1
    const pCounts = { yLab: 0, yHatLab: 0, yHatUnlab: 0, alpha: 0, elem0: 0 };
    const yLabArr = [undefined, 0.5, 0.8];
    Object.defineProperty(yLabArr, 0, { enumerable: true, get() { pCounts.elem0 += 1; return 0.2; } });
    const ppiSpec = {};
    Object.defineProperty(ppiSpec, 'yLab', { enumerable: true, get() { pCounts.yLab += 1; return yLabArr; } });
    Object.defineProperty(ppiSpec, 'yHatLab', { enumerable: true, get() { pCounts.yHatLab += 1; return [0.22, 0.48, 0.79]; } });
    Object.defineProperty(ppiSpec, 'yHatUnlab', { enumerable: true, get() { pCounts.yHatUnlab += 1; return [0.3, 0.6, 0.7]; } });
    Object.defineProperty(ppiSpec, 'alpha', { enumerable: true, get() { pCounts.alpha += 1; return 0.05; } });
    const ppiSingle = runPPICalibration(ppiSpec);
    assert.equal(ppiSingle.ok, true);
    for (const [k, c] of Object.entries(pCounts)) {
      assert.equal(c, 1, `ppi-calibration getter '${k}' must be read strictly once, got ${c}`);
    }
    const ppiThrowObj = {};
    Object.defineProperty(ppiThrowObj, 'yLab', { enumerable: true, get() { throw new Error('BOOM_PPI'); } });
    const ppiThrow = runPPICalibration(ppiThrowObj);
    assert.equal(ppiThrow.ok, false);
    assert.equal(ppiThrow.error, 'bad_request');
  }

  // 8d. PPI++ extreme numeric cap (1e13 -> 400) & small-scale variance dominance (V(lambda*) <= min(V_classical, V_PPI))
  assert.equal(MAX_ABS_PPI_VALUE, 1e12);
  const ppiOver = runPPICalibration({
    yLab: [0.1, 1e13],
    yHatLab: [0.1, 0.2],
    yHatUnlab: [0.1, 0.2],
  });
  assert.equal(ppiOver.ok, false);
  assert.equal(ppiOver.error, 'bad_request');

  const ppiSmall = runPPICalibration({
    yLab: [0, 1, 0, 1],
    yHatLab: [0, 1e-6, 0, 1e-6],
    yHatUnlab: [0, 1e-6, 0, 1e-6, 0, 1e-6, 0, 1e-6],
  });
  assert.equal(ppiSmall.ok, true);
  assert.ok(
    ppiSmall.estimators.ppiPlusPlus.variance <= Math.min(ppiSmall.estimators.classical.variance, ppiSmall.estimators.classicPpi.variance) + 1e-12,
    `small-scale V(lambda*)=${ppiSmall.estimators.ppiPlusPlus.variance} must be <= min(V_cls=${ppiSmall.estimators.classical.variance}, V_ppi=${ppiSmall.estimators.classicPpi.variance})`,
  );
  assert.ok(ppiSmall.estimators.ppiPlusPlus.lambdaHat > 0, 'small-scale positively correlated twins should tune lambdaHat > 0');

  // 8e. Frozen Map immutability in persona-corpus.mjs
  assert.throws(() => loadPersonaCorpus().byId.set('__injected__', { id: '__injected__' }), TypeError);
  assert.throws(() => loadPersonaCorpus().byId.delete('kr-p-001'), TypeError);
  assert.throws(() => loadPersonaCorpus().byId.clear(), TypeError);
  assert.equal(lookupDeepPersona('__injected__'), null);

  assert.throws(() => loadPanelBenchmarkCells().aliasMap.set('__poison_cell__', 'kostat_2024_life_satisfaction'), TypeError);
  assert.throws(() => loadPanelBenchmarkCells().aliasMap.delete('life_satisfaction'), TypeError);
  assert.throws(() => loadPanelBenchmarkCells().aliasMap.clear(), TypeError);
  assert.equal(resolveBenchmarkCell('__poison_cell__'), null);

  const statsFlags = getPersonaCorpusStats();
  assert.equal(statsFlags.synthetic, true);
  assert.equal(statsFlags.estimated, true);
  assert.equal(statsFlags.piiFree, true);

  // 8f. All 12 sneaky Korean PII formats + forbidden row.id + depth > 12 + per-row duplicate ID handling
  const sneakyPiiPayloads = [
    '연락처 010 - 1234 - 5678 입니다',
    '전화 010  1234  5678',
    '번호 0 1 0 - 1 2 3 4 - 5 6 7 8',
    '국제 +82-10-1234-5678',
    '국제 +82 10 1234 5678',
    '유선 (02) 123-4567',
    '유선 02 - 123 - 4567',
    '유선 0212345678',
    '주민 9001011234567',
    '외국인등록 900101-5234567',
    '주소 서울 강남구 테헤란로 152',
    '주소 서울 강남구 강남대로 396-1',
  ];
  for (const sample of sneakyPiiPayloads) {
    assert.ok(detectPii(sample), `detectPii must catch sneaky PII format: ${sample}`);
    const imp = importPersonasFromJsonl(
      JSON.stringify({ id: 'pii-s', name: '김도윤', age: 30, sex: '남성', sido: '서울', persona: sample }),
      { license: 'CC-BY-4.0', source: 'sneaky-pii' },
    );
    assert.equal(imp.importedCount, 0, `importer must reject sneaky PII: ${sample}`);
    assert.equal(imp.rejectedPii, 1);
  }
  // Forbidden row.id, nesting depth > 12, and per-row duplicate ID rejection without aborting batch
  let deepObj = { leaf: '010-9999-8888' };
  for (let d = 0; d < 14; d++) deepObj = { nest: deepObj };
  const hardBatch = [
    JSON.stringify({ id: '__proto__', name: '김도윤', age: 30, sex: '남성', sido: '서울' }),
    JSON.stringify({ id: 'constructor', name: '김도윤', age: 30, sex: '남성', sido: '서울' }),
    JSON.stringify({ id: 'deep-row', name: '김도윤', age: 30, sex: '남성', sido: '서울', extra: deepObj }),
    JSON.stringify({ id: 'dup-row', name: '김도윤', age: 30, sex: '남성', sido: '서울' }),
    JSON.stringify({ id: 'dup-row', name: '박서연', age: 29, sex: '여성', sido: '부산' }),
  ].join('\n');
  const hardImp = importPersonasFromJsonl(hardBatch, { license: 'CC-BY-4.0', source: 'hard-batch' });
  assert.equal(hardImp.ok, true);
  assert.equal(hardImp.importedCount, 1);
  assert.equal(hardImp.rejectedForbiddenKeys, 2);
  assert.equal(hardImp.rejectedMalformed, 1);
  assert.equal(hardImp.rejectedDuplicate, 1);

  // 8g. Negative zero (-0) on seed / seeds normalized to +0 in both Decision Studio & PPI++
  const dsNeg0 = runDecisionStudio({ templateId: 'seoul_transit_climate_card', waves: 1, seed: -0, maxCitizens: 5 });
  assert.equal(dsNeg0.ok, true);
  assert.equal(Object.is(dsNeg0.seeds[0], -0), false);
  assert.equal(Object.is(dsNeg0.seeds[0], 0), true);
  assertNoNegZero(dsNeg0, 'dsNeg0');

  const dsNeg0Arr = runDecisionStudio({ templateId: 'seoul_transit_climate_card', waves: 1, seeds: [-0], maxCitizens: 5 });
  assert.equal(dsNeg0Arr.ok, true);
  assert.equal(Object.is(dsNeg0Arr.seeds[0], -0), false);
  assertNoNegZero(dsNeg0Arr, 'dsNeg0Arr');

  const ppiNeg0 = runPPICalibration({
    benchmarkCellId: 'kmp_generative_ai_use',
    n: 20,
    N: 60,
    seed: -0,
    includeCoverageCheck: true,
    coverageTrials: 50,
  });
  assert.equal(ppiNeg0.ok, true);
  assert.equal(Object.is(ppiNeg0.benchmarkGenerator.seed, -0), false);
  assert.equal(Object.is(ppiNeg0.coverageDiagnostics.seed, -0), false);
  assertNoNegZero(ppiNeg0, 'ppiNeg0');
}

// =========================================================================
// Section 9: Wave 2 Iteration 3 Remediation Regression Tests
// =========================================================================
{
  // 9a. ReDoS linear-time PII detection (< 50 ms total on 20 KB hostile payloads) + compact (02)123-4567
  const sneakyExtras = [
    '유선 (02)123-4567',
    '유선 (031)1234-5678',
    '유선 (02)1234567',
    '유선 (02) 123 4567',
    '국제 +82 (0)10-1234-5678',
    '국제 +82.10.1234.5678',
    '국제 +821012345678',
    '번호 0 1 0  1 2 3 4  5 6 7 8',
    '번호 010.1234.5678',
    '주소 역삼동 123번지',
  ];
  for (const s of sneakyExtras) {
    assert.ok(detectPii(s), `detectPii must catch sneaky PII: ${s}`);
  }
  assert.equal(detectPii('유선 (02)123-4567'), 'korean_landline');

  const hostileReDoS = [
    '010' + ' '.repeat(10000) + '1234' + ' '.repeat(10000) + 'x',
    '02' + ' '.repeat(10000) + '1234' + ' '.repeat(10000) + 'x',
    '+82 10' + ' '.repeat(10000) + '1234' + ' '.repeat(10000) + 'x',
    '0 1 0' + ' '.repeat(10000) + '1 2 3 4' + ' '.repeat(10000) + 'x',
    '가'.repeat(20000) + '로',
    '가'.repeat(20000) + '대로 100',
    'a'.repeat(20000) + '@x',
    'a@' + 'a.'.repeat(10000) + '!',
  ];
  const reT0 = Date.now();
  for (const payload of hostileReDoS) {
    detectPii(payload);
  }
  const reElapsed = Date.now() - reT0;
  assert.ok(reElapsed < 50, `PII_RULES ReDoS suite must finish in < 50 ms, took ${reElapsed} ms`);

  // 9b. All 9 option bonus fields must differentiate configHash
  const bonusKeys = [
    'youthBonus',
    'commuterBonus',
    'seoulBonus',
    'renterBonus',
    'highDsrBonus',
    'digitalBonus',
    'seniorBonus',
    'lonelyBonus',
    'capitalRenterBonus',
  ];
  const makeBonusSpec = (extra = {}) => ({
    arms: [
      { id: 'ctrl', role: 'control', options: [{ id: 'keep', isDefault: true, gain: 0.5, loss: 0.2 }, { id: 'adopt', gain: 0.5, loss: 0.2 }] },
      { id: 'trt', role: 'treatment', options: [{ id: 'keep', isDefault: true, gain: 0.5, loss: 0.2 }, { id: 'adopt', gain: 0.5, loss: 0.2, ...extra }] },
    ],
    waves: 2,
    seeds: [2026],
    maxCitizens: 15,
  });
  const baseBonusRes = runDecisionStudio(makeBonusSpec());
  assert.equal(baseBonusRes.ok, true);
  const seenBonusHashes = new Set([baseBonusRes.configHash]);
  for (const bk of bonusKeys) {
    const modRes = runDecisionStudio(makeBonusSpec({ [bk]: 1.25 }));
    assert.equal(modRes.ok, true, `bonus field ${bk} must succeed`);
    assert.notEqual(modRes.configHash, baseBonusRes.configHash, `configHash must differ when ${bk} is set`);
    assert.equal(seenBonusHashes.has(modRes.configHash), false, `configHash for ${bk} collided with another bonus field`);
    seenBonusHashes.add(modRes.configHash);
  }

  // 9c. Control-char-only arm.id & option.id never emit empty-string "" keys
  const ctrlIdRes = runDecisionStudio({
    arms: [
      {
        id: '\x01',
        role: 'control',
        labelKo: '\x01',
        labelEn: '\x02',
        options: [
          { id: '\x01', isDefault: true, gain: 0.5, loss: 0.2 },
          { id: '\x02', gain: 0.7, loss: 0.3 },
        ],
      },
      {
        id: '\x03',
        role: 'treatment',
        options: [
          { id: '\x04', isDefault: true, gain: 0.5, loss: 0.2 },
          { id: '\x05', gain: 0.9, loss: 0.1 },
        ],
      },
    ],
    waves: 2,
    seeds: [2026],
    maxCitizens: 10,
  });
  assert.equal(ctrlIdRes.ok, true);
  assert.equal(Object.hasOwn(ctrlIdRes.arms, ''), false, 'empty-string arm id must never be emitted');
  assert.equal(Object.hasOwn(ctrlIdRes.arms, 'control'), true);
  assert.equal(Object.hasOwn(ctrlIdRes.arms, 'treatment_1'), true);
  assert.equal(Object.hasOwn(ctrlIdRes.arms.control.wave1.optionShares, ''), false, 'empty-string option id must never be emitted');
  assert.equal(Object.hasOwn(ctrlIdRes.arms.control.wave1.optionShares, 'opt_1'), true);
  assert.equal(Object.hasOwn(ctrlIdRes.arms.control.wave1.optionShares, 'opt_2'), true);

  // Duplicate collision when control-char-only ID falls back to 'control' and another arm is also 'control'
  const ctrlDupRes = runDecisionStudio({
    arms: [
      { id: '\x01', options: [{ id: 'a', gain: 0.5 }, { id: 'b', gain: 0.6 }] },
      { id: 'control', options: [{ id: 'a', gain: 0.5 }, { id: 'b', gain: 0.6 }] },
    ],
    waves: 1,
    seeds: [2026],
    maxCitizens: 5,
  });
  assert.equal(ctrlDupRes.ok, false);
  assert.equal(ctrlDupRes.error, 'bad_request');

  // 9d. Hostile JS Proxies (throwing getPrototypeOf, ownKeys, length, revoked) return clean bad_request
  const proxyProtoThrow = new Proxy({}, { getPrototypeOf() { throw new Error('PROXY_PROTO_BOOM'); } });
  const proxyKeysThrow = new Proxy({}, { ownKeys() { throw new Error('PROXY_KEYS_BOOM'); } });
  const proxyDescThrow = new Proxy({ a: 1 }, { getOwnPropertyDescriptor() { throw new Error('PROXY_DESC_BOOM'); } });
  const proxyArrLenThrow = new Proxy([], { get(t, p) { if (p === 'length') throw new Error('PROXY_LEN_BOOM'); return t[p]; } });
  const proxyArrHugeLen = new Proxy([], { get(t, p) { if (p === 'length') return 1e9; return t[p]; } });
  const revocable = Proxy.revocable({}, {});
  revocable.revoke();

  const hostileProxies = [
    proxyProtoThrow,
    proxyKeysThrow,
    proxyDescThrow,
    revocable.proxy,
    { cohort: proxyProtoThrow },
    { cohort: proxyKeysThrow },
    { cohort: proxyDescThrow },
    { cohort: revocable.proxy },
    { seeds: proxyArrLenThrow },
    { seeds: proxyArrHugeLen },
  ];
  for (const hp of hostileProxies) {
    const dsR = runDecisionStudio(hp);
    assert.equal(dsR.ok, false);
    assert.equal(dsR.error, 'bad_request');
    const ppiR = runPPICalibration(hp);
    assert.equal(ppiR.ok, false);
    assert.equal(ppiR.error, 'bad_request');
  }
}

console.log(`decision-studio-ppi ok (9/9 sections, ${Date.now() - t0} ms)`);

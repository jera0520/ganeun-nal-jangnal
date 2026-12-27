import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { generateSiteFiles, loadDataset } from './build.mjs';
import { loadTowns, updateSilence } from './scripts/fetch-genrank.mjs';
import * as jangnal from './src/jangnal.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${name}: ${err.message}`);
    if (err.expected !== undefined || err.actual !== undefined) {
      console.error(`  actual:   ${JSON.stringify(err.actual)}`);
      console.error(`  expected: ${JSON.stringify(err.expected)}`);
    }
  }
}

// 자료 파일에서 독립적으로 숫자 계산 (특정 숫자 하드코딩 금지)
function independentTownStats() {
  const townsRaw = loadTowns(path.join(__dirname, 'data/towns.csv'));
  const silenceJson = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'data/genrank/silence.json'), 'utf8')
  );
  const marketBuf = fs.readFileSync(
    path.join(__dirname, 'data/market/market_cp949.csv')
  );
  const marketCsv = new TextDecoder('euc-kr').decode(marketBuf);
  const parsed = jangnal.parseMarketsCSV(marketCsv);
  const fixesCsv = fs.readFileSync(
    path.join(__dirname, 'data/market_fixes.csv'),
    'utf8'
  );
  const { markets } = jangnal.applyMarketFixes(
    parsed.markets,
    parsed.regionCenters,
    fixesCsv
  );
  const marketsByRegion = new Map();
  for (const m of markets) {
    if (!marketsByRegion.has(m.region)) marketsByRegion.set(m.region, []);
    marketsByRegion.get(m.region).push(m);
  }
  const foundSet = new Set((silenceJson.found || []).map((f) => f.region));
  const silentList = townsRaw.filter(
    (t) => Boolean(t.name_patterns) && !foundSet.has(t.region)
  );
  const silentWithMarket = silentList.filter(
    (t) => (marketsByRegion.get(t.region) || []).length > 0
  );
  return {
    townsRaw,
    silenceJson,
    marketsByRegion,
    totalTowns: townsRaw.length,
    silentList,
    silentCount: silentList.length,
    silentWithMarketCount: silentWithMarket.length,
  };
}

function makeEl(id) {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  return {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    style: {},
    dataset: {},
    classList: {
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
      toggle: (c, f) => {
        const next = f === undefined ? !classes.has(c) : Boolean(f);
        if (next) classes.add(c);
        else classes.delete(c);
        return next;
      },
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    removeAttribute: (k) => attrs.delete(k),
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch: (type, ev = {}) => {
      const fns = listeners.get(type) || [];
      for (const fn of fns) fn({ preventDefault() {}, target: null, ...ev });
    },
  };
}

function stripTagsAndMeta(html) {
  const bodyMatch = /<body[\s\S]*<\/body>/i.exec(html);
  const body = bodyMatch ? bodyMatch[0] : html;
  return body
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const dataset = loadDataset();
const indep = independentTownStats();
const todayStr = process.env.BUILD_DATE || jangnal.getTodayKST();

test('1. 첫 화면 숫자가 towns.csv·silence.json·시장 자료 독립 집계와 같다', () => {
  assert.equal(dataset.towns.length, indep.totalTowns);
  assert.equal(dataset.silence.totalTowns, indep.totalTowns);
  assert.equal(dataset.silence.silentCount, indep.silentCount);
  assert.equal(dataset.silence.silentWithMarketCount, indep.silentWithMarketCount);
  assert.equal(dataset.silence.answers, indep.silenceJson.answers);
  assert.equal(dataset.silence.models, indep.silenceJson.models);

  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  if (indep.silentCount > 0) {
    assert.ok(indexHtml.includes('<section class="silence" id="silence"'));
    assert.ok(
      indexHtml.includes(
        `AI ${indep.silenceJson.models}곳에 국내 여행을 ${indep.silenceJson.answers}번 물었습니다`
      )
    );
    assert.ok(indexHtml.includes('AI가 한 번도 말하지 않은 고장'));
    assert.ok(indexHtml.includes(`<span class="silence-num">${indep.silentCount}</span>`));
    assert.ok(
      indexHtml.includes(`이 가운데 ${indep.silentWithMarketCount}곳에는 오일장이 섭니다.`)
    );
    assert.ok(indexHtml.includes('href="#silence-finding"'));
    assert.ok(indexHtml.includes('id="silence-finding"'));
    assert.ok(indexHtml.includes('id="town-input"'));
    assert.ok(indexHtml.includes('id="town-result"'));
    assert.ok(!indexHtml.includes('class="sheet-finding"'), '첫 화면에서 옛 sheet-finding 제외');

    // 모든 안 나온 고장 링크가 #silence 안에 있어야 함
    const silenceMatch = /<section class="silence" id="silence"[\s\S]*?<\/section>/.exec(indexHtml);
    assert.ok(silenceMatch);
    for (const st of indep.silentList) {
      const slug = jangnal.slugifyRegion(st.region);
      assert.ok(
        silenceMatch[0].includes(`/town/${slug}/`),
        `#silence에 ${st.region} 링크 누락`
      );
    }

    // 폭 390 위에서부터 순서: sheet-top-meta -> silence -> date-stage -> day-controls -> saved-cities-box -> day-road-box -> all-cities-fold
    const order = [
      'class="sheet-top-meta"',
      'id="silence"',
      'id="date-stage"',
      'class="day-controls"',
      'id="saved-cities-box"',
      'id="day-road-box"',
      'class="all-cities-fold"',
    ].map((needle) => indexHtml.indexOf(needle));
    for (let i = 0; i < order.length; i++) {
      assert.ok(order[i] >= 0, `요소 누락 index=${i}`);
      if (i > 0) assert.ok(order[i] > order[i - 1], `순서 어긋남 index=${i}`);
    }
  }

  // 날짜 화면에는 sheet-finding 유지, #silence 없음
  const sampleDayHtml = fs.readFileSync(
    path.join(distDir, 'd', todayStr, 'index.html'),
    'utf8'
  );
  assert.ok(!sampleDayHtml.includes('id="silence"'));
  assert.ok(sampleDayHtml.includes('class="sheet-finding"'));
});

test('2. 고장 화면 전체(/town/<slug>/)와 목록(/town/)이 생성되고 내부 링크·메타·OG가 맞다', () => {
  const townIndexPath = path.join(distDir, 'town', 'index.html');
  assert.ok(fs.existsSync(townIndexPath), 'dist/town/index.html 누락');

  // 경남 고성과 강원 고성 표시 이름 구분 확인
  const gnGoseong = dataset.towns.find((t) => t.region === '경남 고성군');
  const gwGoseong = dataset.towns.find((t) => t.region === '강원 고성군');
  assert.ok(gnGoseong && gwGoseong);
  assert.notEqual(gnGoseong.displayName, gwGoseong.displayName);
  assert.notEqual(gnGoseong.slug, gwGoseong.slug);

  const townIndexHtml = fs.readFileSync(townIndexPath, 'utf8');
  if (indep.silentCount > 0) {
    const idxSilentHeading = townIndexHtml.indexOf('id="town-silent-heading"');
    const idxMentionedHeading = townIndexHtml.indexOf('id="town-mentioned-heading"');
    assert.ok(
      idxSilentHeading > 0 && idxMentionedHeading > idxSilentHeading,
      '/town/ 목록은 안 나온 고장이 나온 고장보다 먼저 나와야 함'
    );
  }

  const broken = [];
  const pagesToCheck = [townIndexPath];
  const sitemap = fs.readFileSync(path.join(distDir, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.includes('/town/</loc>'), 'sitemap에 /town/ 누락');

  for (const t of dataset.towns) {
    const p = path.join(distDir, 'town', t.slug, 'index.html');
    assert.ok(fs.existsSync(p), `고장 페이지 누락: /town/${t.slug}/`);
    pagesToCheck.push(p);
    assert.ok(sitemap.includes(`/town/${t.slug}/</loc>`), `sitemap 누락: /town/${t.slug}/`);

    const html = fs.readFileSync(p, 'utf8');
    const expectedSentence = jangnal.formatTownResultSentence(t, dataset.silence);
    assert.ok(html.includes(`<title>${expectedSentence}</title>`), `${t.region} title 불일치`);
    assert.ok(
      html.includes(`<meta name="description" content="${expectedSentence}">`),
      `${t.region} description 불일치`
    );
    assert.ok(
      html.includes(`<meta property="og:title" content="${expectedSentence}">`),
      `${t.region} og:title 불일치`
    );
    const expectedOg = t.silent ? '/og/silence.png' : '/og/home.png';
    assert.ok(
      html.includes(`property="og:image"`) && html.includes(`${expectedOg}"`),
      `${t.region} og:image 불일치`
    );
    if (t.citySlug) {
      assert.ok(html.includes(`/city/${t.citySlug}/`), `${t.region} citySlug 링크 누락`);
    }
    if (t.markets.length > 0) {
      assert.ok(html.includes('https://map.kakao.com/link/'), `${t.region} 지도 링크 누락`);
      assert.ok(html.includes('data-town-market-next="0"'), `${t.region} 동적 다음 장날 자리 누락`);
    } else {
      assert.ok(html.includes('전국전통시장표준데이터에는 날을 정해 서는 장이 없습니다.'));
    }
  }

  // 모든 고장 쪽 내부 링크 생존 검증
  for (const filePath of pagesToCheck) {
    const html = fs.readFileSync(filePath, 'utf8');
    for (const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      const val = m[1];
      if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('#')) continue;
      const clean = val.split(/[?#]/)[0];
      if (!clean.startsWith('/')) continue;
      const rel = clean.replace(/^\/+/, '');
      const target =
        rel === '' || rel.endsWith('/')
          ? path.join(distDir, rel, 'index.html')
          : path.join(distDir, rel);
      if (!fs.existsSync(target)) {
        broken.push(`${path.relative(distDir, filePath)} -> ${val}`);
      }
    }
  }
  assert.equal(broken.length, 0, `깨진 내부 링크: ${broken.slice(0, 5).join(', ')}`);
});

test('3. 찾기의 입력 꼴들과 은/는 받침 규칙', () => {
  // 은/는
  assert.equal(jangnal.withEunNeun('진도군'), '진도군은');
  assert.equal(jangnal.withEunNeun('안동시'), '안동시는');
  assert.equal(jangnal.withEunNeun('평택시'), '평택시는');
  assert.equal(jangnal.withEunNeun('의령군'), '의령군은');
  assert.equal(jangnal.withEunNeun('평창'), '평창은');
  assert.equal(jangnal.withEunNeun('진도'), '진도는');

  // 진도 4가지 입력 꼴
  for (const q of ['진도', '진도군', '전남 진도', ' 진도 ', '전남 진도군', '전라남도 진도']) {
    const res = jangnal.searchTowns(q, dataset.towns, dataset.cities);
    assert.equal(res.kind, 'town', `입력 "${q}"는 단일 고장이어야 함`);
    assert.equal(res.town.region, '전남 진도군');
  }

  // 고성 -> 둘 다
  const goseong = jangnal.searchTowns('고성', dataset.towns, dataset.cities);
  assert.equal(goseong.kind, 'ambiguous');
  assert.equal(goseong.towns.length, 2);
  assert.deepEqual(
    goseong.towns.map((t) => t.region).sort(),
    ['강원 고성군', '경남 고성군']
  );

  // 광주 -> 경기 광주시 + 광주 (광역시)
  const gwangju = jangnal.searchTowns('광주', dataset.towns, dataset.cities);
  assert.equal(gwangju.kind, 'ambiguous');
  assert.equal(gwangju.towns.length, 1);
  assert.equal(gwangju.towns[0].region, '경기 광주시');
  assert.equal(gwangju.cities.length, 1);
  assert.equal(gwangju.cities[0].region, '광주');

  // 광역시·제주
  const busan = jangnal.searchTowns('부산', dataset.towns, dataset.cities);
  assert.equal(busan.kind, 'metro');
  assert.equal(busan.cities[0].slug, 'busan');

  const seogwipo = jangnal.searchTowns('서귀포', dataset.towns, dataset.cities);
  assert.equal(seogwipo.kind, 'metro');
  assert.equal(seogwipo.cities[0].slug, 'seogwipo');

  // 없는 이름
  const none = jangnal.searchTowns('없는고장', dataset.towns, dataset.cities);
  assert.equal(none.kind, 'none');
});

test('4. 브라우저 VM: 첫 화면 고장 찾기·보내기 및 고장 화면 날짜 재계산', () => {
  // 매주 바뀌는 집계 대신 고정한 집계로 본다. 진도가 AI 답에 나온 뒤에도 이 검사는 그대로다.
  const fixedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jangnal-fixed-'));
  const fixedSilence = path.join(fixedDir, 'silence.json');
  fs.writeFileSync(
    fixedSilence,
    JSON.stringify({
      weeks: ['2026-12-20', '2026-12-27'],
      counts: { '2026-12-20': 180, '2026-12-27': 180 },
      answers: 360,
      models: 6,
      questions: 30,
      found: [],
    })
  );
  const site = generateSiteFiles({
    silenceJsonPath: fixedSilence,
    todayStr: '2026-12-27',
    basePath: '',
    siteUrl: 'http://localhost:8080',
  });

  // 4-a) 첫 화면 찾기 VM
  const statusEl = { textContent: '' };
  const elTownForm = makeEl('town-search-form');
  const elTownInput = makeEl('town-input');
  const elTownResult = makeEl('town-result');
  elTownResult.querySelector = (sel) => (sel === '.town-share-status' ? statusEl : null);
  const marketSection = makeEl('market-section');
  const cityList = makeEl('city-list');
  cityList.closest = (sel) => (sel === '.market-section' ? marketSection : null);

  const els = {
    'calendar-sheet': makeEl('calendar-sheet'),
    'date-stage': makeEl('date-stage'),
    'sheet-month': makeEl('sheet-month'),
    'sheet-day': makeEl('sheet-day'),
    'sheet-weekday': makeEl('sheet-weekday'),
    'sheet-lunar': makeEl('sheet-lunar'),
    'section-title': makeEl('section-title'),
    'all-ai-line': makeEl('all-ai-line'),
    'area-filter': makeEl('area-filter'),
    'stale-notice': makeEl('stale-notice'),
    'day-notice': makeEl('day-notice'),
    'day-ics-status': makeEl('day-ics-status'),
    'city-list': cityList,
    'more-cities-wrap': makeEl('more-cities-wrap'),
    'saved-cities-box': makeEl('saved-cities-box'),
    'btn-prev': makeEl('btn-prev'),
    'btn-next': makeEl('btn-next'),
    'date-input': makeEl('date-input'),
    'town-search-form': elTownForm,
    'town-input': elTownInput,
    'town-result': elTownResult,
  };

  let sharedPayload = null;
  const ctx = {
    URL,
    URLSearchParams,
    navigator: {
      share: (payload) => {
        sharedPayload = payload;
        return Promise.resolve();
      },
    },
    window: {
      matchMedia: () => ({ matches: true }),
      location: { protocol: 'http:', pathname: '/', search: '', href: 'http://localhost/' },
      history: { pushState() {}, replaceState() {} },
      setTimeout: () => 0,
      clearTimeout() {},
      addEventListener() {},
      __jangnalNet: { ready() {}, fail() {} },
    },
    document: {
      body: {
        dataset: {
          page: 'day',
          date: '2026-12-27',
          basePath: '',
          isHome: '1',
          startDate: site.startDate,
          endDate: site.endDate,
        },
        appendChild() {},
        removeChild() {},
      },
      title: '',
      getElementById: (id) => els[id] || null,
      createElement: () => ({ href: '', download: '', click() {} }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(site.files.get('jangnal.js'), ctx);
  ctx.window.Jangnal.getTodayKST = () => '2026-12-27';
  vm.runInContext(site.files.get('data.js'), ctx);
  vm.runInContext(site.files.get('app.js'), ctx);

  // 진도 검색
  elTownInput.value = ' 진도 ';
  elTownForm.dispatch('submit');
  assert.ok(
    elTownResult.innerHTML.includes(
      `진도군은 AI 답 ${site.dataset.silence.answers}개에 한 번도 나오지 않았습니다.`
    )
  );
  assert.ok(elTownResult.innerHTML.includes('다음 장날 12월 27일(일) 진도읍조금시장'));
  assert.ok(elTownResult.innerHTML.includes('/town/jeonnam-jindogun/'));

  // 달력을 28일로 넘기면 떠 있는 결과도 28일부터 다시 센다
  els['btn-next'].dispatch('click');
  assert.ok(elTownResult.innerHTML.includes('다음 장날 1월 2일(토) 진도읍조금시장'), '넘긴 날짜 기준');
  assert.equal(
    jangnal.searchTowns('전남광주통합특별시 진도군', site.dataset.towns, site.dataset.cities).town?.region,
    '전남 진도군'
  );

  // 보내기 클릭
  const shareTarget = {
    closest: (sel) =>
      sel === '.town-share-btn' ? { dataset: { townSlug: 'jeonnam-jindogun' } } : null,
  };
  elTownResult.dispatch('click', { target: shareTarget });
  assert.ok(sharedPayload, 'navigator.share가 호출되어야 함');
  assert.equal(sharedPayload.url, 'http://localhost/town/jeonnam-jindogun/');
  assert.equal(
    sharedPayload.text,
    `진도군은 AI 답 ${site.dataset.silence.answers}개에 한 번도 나오지 않았습니다.`
  );

  // 안동 검색
  elTownInput.value = '안동';
  elTownForm.dispatch('submit');
  assert.ok(elTownResult.innerHTML.includes('안동시는 AI 답에 나왔습니다. 예: 안동 하회마을'));

  // 장이 없는 고장 검색
  const noMarketTown = site.dataset.towns.find((t) => t.markets.length === 0);
  if (noMarketTown) {
    elTownInput.value = noMarketTown.region;
    elTownForm.dispatch('submit');
    assert.ok(
      elTownResult.innerHTML.includes('전국전통시장표준데이터에는 날을 정해 서는 장이 없습니다.')
    );
  }

  // 고성 -> 선택 버튼
  elTownInput.value = '고성';
  elTownForm.dispatch('submit');
  assert.ok(elTownResult.innerHTML.includes('강원 고성군'));
  assert.ok(elTownResult.innerHTML.includes('경남 고성군'));

  // 부산 -> 광역시 안내 + 여행지 링크
  elTownInput.value = '부산';
  elTownForm.dispatch('submit');
  assert.ok(elTownResult.innerHTML.includes('경기·강원·충청·전라·경상의 시·군에서 찾습니다.'));
  assert.ok(elTownResult.innerHTML.includes('/city/busan/'));

  // 4-b) 고장 화면(/town/jeonnam-jindogun/) 오늘 날짜 재계산 & 텍스트 폴백 보내기
  const nextEl = { dataset: { townMarketNext: '0' }, textContent: 'old' };
  const btnShare = makeEl('btn-town-share');
  const shareStatus = makeEl('town-share-status');
  const townCtx = {
    URL,
    navigator: {},
    window: {
      matchMedia: () => ({ matches: true }),
      location: {
        protocol: 'http:',
        pathname: '/town/jeonnam-jindogun/',
        search: '',
        href: 'http://localhost/town/jeonnam-jindogun/',
      },
      addEventListener() {},
      __jangnalNet: { ready() {}, fail() {} },
    },
    document: {
      body: {
        dataset: { page: 'town', town: 'jeonnam-jindogun', basePath: '' },
      },
      getElementById: (id) =>
        id === 'btn-town-share' ? btnShare : id === 'town-share-status' ? shareStatus : null,
      querySelectorAll: (sel) => (sel === '[data-town-market-next]' ? [nextEl] : []),
    },
  };
  vm.createContext(townCtx);
  vm.runInContext(site.files.get('jangnal.js'), townCtx);
  townCtx.window.Jangnal.getTodayKST = () => '2026-12-28';
  vm.runInContext(site.files.get('data.js'), townCtx);
  vm.runInContext(site.files.get('app.js'), townCtx);
  // 12월 28일 기준 진도읍조금시장(2·7일) 다음 장날은 1월 2일(토)
  assert.equal(nextEl.textContent, '다음 장날 1월 2일(토) 진도읍조금시장');
  btnShare.dispatch('click');
  assert.ok(shareStatus.textContent.includes('http://localhost/town/jeonnam-jindogun/'));
});

test('5. updateSilence: 새 주 더하기·중복 주 방지·이름/명소 매칭·URL 제외·--out 보호', () => {
  const baseSilence = {
    weeks: ['2026-12-20', '2026-12-27'],
    counts: { '2026-12-20': 180, '2026-12-27': 180 },
    answers: 360,
    models: 6,
    questions: 30,
    found: [],
  };
  const towns = loadTowns(path.join(__dirname, 'data/towns.csv'));

  // URL 안에만 진도·오산이 있고, 오탐 단어(진도율, 오산호, 의성어)만 있는 새 주
  const urlOnlyPayload = {
    results: [
      {
        week_start: '2027-01-03',
        models: [{ model_id: 'm1', name: 'M1' }],
        question: { slug: 'q1', text: 'Q1' },
        responses: [
          {
            model_id: 'm1',
            response_text:
              '여행 진도율이 빠릅니다. https://jindo.go.kr/진도군 www.osan.go.kr/물향기수목원 오산호와 의성어는 뺍니다.',
          },
          {
            model_id: 'm2',
            response_text: '부산 해운대와 경주 불국사가 좋습니다.',
          },
        ],
      },
    ],
  };

  const after1 = updateSilence(baseSilence, towns, urlOnlyPayload);
  assert.deepEqual(baseSilence.weeks, ['2026-12-20', '2026-12-27'], '원본 silence 불변');
  assert.deepEqual(after1.weeks, ['2026-12-20', '2026-12-27', '2027-01-03']);
  assert.equal(after1.answers, 362);
  assert.deepEqual(after1.found, [], 'URL 속 글자와 부정 패턴은 세지 않아야 함');
  assert.ok(!JSON.stringify(after1).includes('해운대'), '답 원문은 저장하지 않음');

  // 같은 주 두 번 넣어도 변하지 않음
  const afterDup = updateSilence(after1, towns, urlOnlyPayload);
  assert.deepEqual(afterDup, after1);

  // 답이 덜 온 주를 다시 받으면 모자란 만큼만 더하고, 나중에 온 답의 고장도 찾는다
  const late = structuredClone(urlOnlyPayload);
  late.results[0].responses.push({ model_id: 'm3', response_text: '의령 한우산' });
  const afterLate = updateSilence(after1, towns, late);
  assert.equal(afterLate.answers, 363);
  assert.deepEqual(afterLate.found, [{ region: '경남 의령군', week: '2027-01-03' }]);

  // 두 주가 섞여 오면 저마다 물은 주에 넣는다
  const mixed = {
    results: [
      { week_start: '2026-12-27', responses: [{ response_text: '진도 여행' }] },
      { week_start: '2027-01-03', responses: [{ response_text: '부산 여행' }] },
    ],
  };
  const afterMixed = updateSilence(baseSilence, towns, mixed);
  assert.equal(afterMixed.answers, 361);
  assert.deepEqual(afterMixed.found, [{ region: '전남 진도군', week: '2026-12-27' }]);

  // 다른 고장의 같은 이름과 강 이름은 세지 않는다
  const others = {
    results: [{ week_start: '2027-01-03', responses: [{ response_text: '양평 용문사, 진위천 산책, 섬진강 드라이브' }] }],
  };
  assert.deepEqual(updateSilence(baseSilence, towns, others).found, []);

  // 다음 주에 이름(진도)과 명소(마이산 -> 전북 진안군)가 나오면 found에 추가
  const hitPayload = {
    results: [
      {
        week_start: '2027-01-10',
        models: [{ model_id: 'm1', name: 'M1' }],
        question: { slug: 'q1', text: 'Q1' },
        responses: [
          { model_id: 'm1', response_text: '겨울 바다로 진도 여행을 권합니다.' },
          { model_id: 'm2', response_text: '전북 마이산 탑사가 유명합니다.' },
        ],
      },
    ],
  };
  const after2 = updateSilence(after1, towns, hitPayload);
  assert.equal(after2.answers, 364);
  assert.deepEqual(after2.found, [
    { region: '전북 진안군', week: '2027-01-10' },
    { region: '전남 진도군', week: '2027-01-10' },
  ]);

  // 그다음 주에 진도가 또 나와도 found에 중복 추가되지 않음
  const hitAgainPayload = {
    results: [
      {
        week_start: '2027-01-17',
        models: [{ model_id: 'm1', name: 'M1' }],
        question: { slug: 'q1', text: 'Q1' },
        responses: [{ model_id: 'm1', response_text: '진도 신비의 바닷길 축제' }],
      },
    ],
  };
  const after3 = updateSilence(after2, towns, hitAgainPayload);
  assert.equal(after3.found.filter((f) => f.region === '전남 진도군').length, 1);

  // --out이 기본 경로가 아니면 silence.json을 건드리지 않음
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jangnal-fetch-'));
  try {
    const silencePath = path.join(__dirname, 'data/genrank/silence.json');
    const beforeSilenceText = fs.readFileSync(silencePath, 'utf8');
    const questions = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data/genrank/questions.json'), 'utf8')
    );
    const fakePayload = {
      results: questions.map((q) => ({
        week_start: '2027-01-24',
        models: [
          { model_id: 'm1', name: 'M1' },
          { model_id: 'm2', name: 'M2' },
        ],
        question: { slug: q.slug, text: q.text },
        responses: [
          { model_id: 'm1', response_text: '진도군 여행', entities: [] },
          { model_id: 'm2', response_text: '안동 하회마을', entities: [] },
        ],
      })),
    };
    const fromFile = path.join(tmpDir, 'payload.json');
    const outFile = path.join(tmpDir, 'week_out.json');
    fs.writeFileSync(fromFile, JSON.stringify(fakePayload), 'utf8');
    execFileSync(
      process.execPath,
      [path.join(__dirname, 'scripts/fetch-genrank.mjs'), '--from', fromFile, '--out', outFile],
      { cwd: __dirname, stdio: 'pipe' }
    );
    assert.ok(fs.existsSync(outFile));
    assert.equal(
      fs.readFileSync(silencePath, 'utf8'),
      beforeSilenceText,
      '--out이 기본 경로가 아니면 silence.json은 바뀌면 안 됨'
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6. silentCount가 0이면 첫 화면 침묵 칸을 빼고 예전 모습으로 돌아간다', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jangnal-zero-'));
  try {
    const allFound = indep.townsRaw
      .filter((t) => Boolean(t.name_patterns))
      .map((t) => ({ region: t.region, week: '2027-01-03' }));
    const zeroSilencePath = path.join(tmpDir, 'silence.json');
    fs.writeFileSync(
      zeroSilencePath,
      JSON.stringify({
        weeks: ['2026-12-20', '2026-12-27', '2027-01-03'],
        answers: 540,
        models: 6,
        questions: 30,
        found: allFound,
      }),
      'utf8'
    );
    const site0 = generateSiteFiles({
      silenceJsonPath: zeroSilencePath,
      todayStr: '2026-12-27',
      basePath: '',
      siteUrl: 'http://localhost:8080',
    });
    assert.equal(site0.dataset.silence.silentCount, 0);
    assert.equal(site0.dataset.silence.silentWithMarketCount, 0);
    const home0 = site0.files.get('index.html');
    assert.ok(!home0.includes('id="silence"'), 'silentCount=0이면 #silence 제외');
    assert.ok(!home0.includes('id="silence-finding"'), 'silentCount=0이면 silence-finding 제외');
    assert.ok(home0.includes('class="sheet-finding"'), 'silentCount=0이면 예전 sheet-finding 복귀');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('7. BASE_PATH=/abc 에서 고장 쪽 모든 링크·canonical·og:image·sitemap이 맞다', () => {
  const generated = generateSiteFiles({
    todayStr,
    basePath: '/abc',
    siteUrl: 'https://example.com',
  });
  const fileKeys = new Set(generated.files.keys());
  const badLinks = [];

  for (const [relPath, content] of generated.files.entries()) {
    if (!relPath.startsWith('town/') || !relPath.endsWith('.html')) continue;
    for (const m of content.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      const val = m[1];
      if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('#')) continue;
      if (!val.startsWith('/abc/')) {
        badLinks.push(`${relPath}: missing /abc -> ${val}`);
        continue;
      }
      const stripped = val.slice('/abc/'.length).split(/[?#]/)[0];
      const key = stripped === '' || stripped.endsWith('/') ? `${stripped}index.html` : stripped;
      if (!fileKeys.has(key)) {
        badLinks.push(`${relPath}: missing target -> ${val}`);
      }
    }
    assert.ok(content.includes('href="https://example.com/abc/town/'), `${relPath} canonical 오류`);
    assert.ok(content.includes('content="https://example.com/abc/og/'), `${relPath} og:image 오류`);
  }
  assert.equal(badLinks.length, 0, `BASE_PATH=/abc 오류: ${badLinks.slice(0, 6).join(', ')}`);

  const sitemap = generated.files.get('sitemap.xml');
  assert.ok(sitemap.includes('<loc>https://example.com/abc/town/</loc>'));
  assert.ok(
    sitemap.includes(`<loc>https://example.com/abc/town/${generated.dataset.towns[0].slug}/</loc>`)
  );
});

test('8. 중문오일시장이 제주 서귀포시에 3·8일로 있고 2027-01-03에 서귀포가 열린다', () => {
  const seogwipo = dataset.cities.find((c) => c.region === '제주 서귀포시');
  assert.ok(seogwipo, '제주 서귀포시가 cities에 있어야 함');
  const jungmun = seogwipo.markets.find((m) => m.name === '중문오일시장');
  assert.ok(jungmun, '제주 서귀포시에 중문오일시장이 있어야 함');
  assert.equal(jungmun.cycle, '3일+8일');
  assert.equal(jangnal.getMarketStatusOnDate(jungmun, '2027-01-03').status, 'open');
  assert.equal(jangnal.getMarketStatusOnDate(jungmun, '2027-01-08').status, 'open');
  assert.equal(jangnal.getMarketStatusOnDate(jungmun, '2027-01-04').status, 'closed');

  // 날짜 화면은 며칠씩 뒤로 밀려 나가므로 날짜를 고정해 새로 만든다
  const fixedSite = generateSiteFiles({
    todayStr: '2026-12-27',
    basePath: '',
    siteUrl: 'http://localhost:8080',
  });
  const day03Html = String(fixedSite.files.get('d/2027-01-03/index.html') || '');
  assert.ok(day03Html.includes('서귀포'), '2027-01-03 화면에 서귀포가 있어야 함');
  assert.ok(day03Html.includes('중문오일시장'), '2027-01-03 화면에 중문오일시장이 있어야 함');

  const cityHtml = fs.readFileSync(path.join(distDir, 'city', seogwipo.slug, 'index.html'), 'utf8');
  assert.ok(cityHtml.includes('중문오일시장'));
});

test('9. 금지 말·개발 말·CSS 꾸밈 규칙 검사', () => {
  const sampleTowns = [
    dataset.towns.find((t) => t.silent),
    dataset.towns.find((t) => !t.silent),
  ].filter(Boolean);
  const htmlFiles = [
    path.join(distDir, 'index.html'),
    path.join(distDir, 'town', 'index.html'),
    ...sampleTowns.map((t) => path.join(distDir, 'town', t.slug, 'index.html')),
  ];

  const bannedWords = ['AI 기반', '한눈에', '스마트', '인사이트', '해 보세요'];
  for (const fp of htmlFiles) {
    const html = fs.readFileSync(fp, 'utf8');
    const visible = stripTagsAndMeta(html);
    for (const w of bannedWords) {
      assert.ok(!visible.includes(w), `${path.relative(distDir, fp)} 금지 말 포함: ${w}`);
    }
    assert.ok(
      !/\b(?:undefined|NaN|null|needs_check)\b/.test(visible),
      `${path.relative(distDir, fp)} 개발 말 노출`
    );
  }

  const css = fs.readFileSync(path.join(distDir, 'style.css'), 'utf8');
  assert.ok(!/gradient\s*\(/i.test(css), 'CSS gradient 금지');
  assert.ok(!/box-shadow\s*:/i.test(css), 'CSS box-shadow 금지');
  assert.ok(!/999px/.test(css), 'CSS 알약 모양 금지');
  for (const sel of [
    '.silence-town-link',
    '.silence-meta-link',
    '.town-input',
    '.town-search-btn',
    '.town-result-link',
    '.town-share-btn',
    '.town-city-link',
    '.town-bottom-link',
    '.town-index-link',
  ]) {
    const idx = css.indexOf(`${sel} {`);
    assert.ok(idx >= 0, `CSS 규칙 누락: ${sel}`);
    const block = css.slice(idx, css.indexOf('}', idx));
    assert.ok(block.includes('min-height: 44px'), `${sel} 높이 44px 이상 필요`);
    assert.ok(!block.includes('border-radius'), `${sel} 둥근 모서리 금지`);
  }
});

console.log(`test_town 결과: 통과 ${passed} / 전체 ${passed + failed} (실패 ${failed})`);
if (failed > 0) {
  process.exit(1);
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { generateSiteFiles } from './build.mjs';
import * as jangnal from './src/jangnal.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 장소 이름을 못 박은 검사는 고정 견본으로 돌린다. 새 주 자료에서 그 장소가 빠져도 배포가 멈추지 않게.
const FIXED_WEEK = path.join(__dirname, 'test-fixtures', 'week_2026-12-20.json');
const PINNED_DATES = ['2026-12-26', '2026-12-31', '2027-01-31', '2027-02-06'];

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

function makeEl(id, initClasses = []) {
  const classes = new Set(initClasses);
  const attrs = new Map();
  const listeners = new Map();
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

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(String(k), String(v));
    },
    removeItem: (k) => {
      map.delete(String(k));
    },
    _dump: () => Object.fromEntries(map.entries()),
  };
}

function makeBlockedStorage() {
  return {
    getItem() {
      throw new Error('SecurityError: storage blocked');
    },
    setItem() {
      throw new Error('SecurityError: storage blocked');
    },
    removeItem() {
      throw new Error('SecurityError: storage blocked');
    },
  };
}

function runDayApp(site, { todayStr, isHome = true, localStorage = null }) {
  const marketSection = makeEl('market-section');
  const els = {
    'calendar-sheet': makeEl('calendar-sheet'),
    'date-stage': makeEl('date-stage'),
    'sheet-month': makeEl('sheet-month'),
    'sheet-day': makeEl('sheet-day'),
    'sheet-weekday': makeEl('sheet-weekday'),
    'sheet-lunar': makeEl('sheet-lunar'),
    'section-title': makeEl('section-title'),
    'all-ai-line': makeEl('all-ai-line'),
    'area-filter': makeEl('area-filter', ['area-filter', 'is-hidden']),
    'stale-notice': makeEl('stale-notice', ['stale-notice', 'is-hidden']),
    'day-notice': makeEl('day-notice', ['check-notice', 'is-hidden']),
    'day-ics-status': makeEl('day-ics-status'),
    'city-list': makeEl('city-list'),
    'more-cities-wrap': makeEl('more-cities-wrap'),
    'saved-cities-box': isHome ? makeEl('saved-cities-box') : null,
    'btn-prev': makeEl('btn-prev'),
    'btn-next': makeEl('btn-next'),
    'date-input': makeEl('date-input'),
  };
  els['city-list'].closest = (sel) => (sel === '.market-section' ? marketSection : null);

  const bodyEl = {
    dataset: {
      page: 'day',
      date: todayStr,
      basePath: '',
      isHome: isHome ? '1' : '0',
      startDate: site.startDate,
      endDate: site.endDate,
    },
    appendChild() {},
    removeChild() {},
  };

  const win = {
    matchMedia: () => ({ matches: true }),
    location: {
      protocol: 'http:',
      pathname: isHome ? '/' : `/d/${todayStr}/`,
      search: '',
      href: isHome ? 'http://localhost/' : `http://localhost/d/${todayStr}/`,
    },
    history: { pushState() {}, replaceState() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    addEventListener() {},
    __jangnalNet: { ready() {}, fail() {} },
  };
  if (localStorage !== undefined) {
    win.localStorage = localStorage;
  }

  const ctx = {
    window: win,
    document: {
      body: bodyEl,
      title: '',
      getElementById: (id) => els[id] || null,
      createElement: () => ({ href: '', download: '', click() {} }),
    },
    URLSearchParams,
  };
  vm.createContext(ctx);
  vm.runInContext(site.files.get('jangnal.js'), ctx);
  ctx.window.Jangnal.getTodayKST = () => todayStr;
  vm.runInContext(site.files.get('data.js'), ctx);
  vm.runInContext(site.files.get('app.js'), ctx);
  return { els, ctx, win };
}

function runCityApp(site, { citySlug, todayStr, localStorage = null }) {
  const btnSave = makeEl('btn-save-city');
  btnSave.dataset.city = citySlug;
  const saveStatus = makeEl('save-city-status');
  const nextDateLine = makeEl('next-date-line');
  const nextMarketsLine = makeEl('next-markets-line');
  const btnIcs = makeEl('btn-ics');
  const icsStatus = makeEl('ics-status');
  const els = {
    'btn-save-city': btnSave,
    'save-city-status': saveStatus,
    'next-date-line': nextDateLine,
    'next-markets-line': nextMarketsLine,
    'btn-ics': btnIcs,
    'ics-status': icsStatus,
  };
  const bodyEl = {
    dataset: {
      page: 'city',
      city: citySlug,
      basePath: '',
      startDate: site.startDate,
      endDate: site.endDate,
    },
    appendChild() {},
    removeChild() {},
  };
  const win = {
    matchMedia: () => ({ matches: true }),
    location: { protocol: 'http:', pathname: `/city/${citySlug}/`, search: '', href: `http://localhost/city/${citySlug}/` },
    setTimeout: () => 0,
    clearTimeout() {},
    addEventListener() {},
    __jangnalNet: { ready() {}, fail() {} },
  };
  if (localStorage !== undefined) {
    win.localStorage = localStorage;
  }
  const ctx = {
    window: win,
    document: {
      body: bodyEl,
      getElementById: (id) => els[id] || null,
      createElement: () => ({ href: '', download: '', click() {} }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(site.files.get('jangnal.js'), ctx);
  ctx.window.Jangnal.getTodayKST = () => todayStr;
  vm.runInContext(site.files.get('data.js'), ctx);
  vm.runInContext(site.files.get('app.js'), ctx);
  return { btnSave, saveStatus, nextDateLine, nextMarketsLine, els, ctx };
}

function independentVerifyFindings(site, todayStr) {
  const indexHtml = site.files.get('index.html');
  const ds = site.dataset;

  const findingsMatch = /<section class="findings-section" id="findings"[\s\S]*?<\/section>/.exec(indexHtml);
  assert.ok(findingsMatch, `${todayStr}: #findings 섹션이 있어야 함`);
  const findingsHtml = findingsMatch[0];
  assert.ok(!findingsHtml.includes('/road/'), `${todayStr}: #findings 안에 /road/ 링크가 없어야 함`);
  assert.ok(findingsHtml.includes('id="market-talk"'), `${todayStr}: id="market-talk" 유지`);

  // ① market-talk 독립 검증
  const mt = ds.marketTalk;
  const totalAnswers = (Number(mt.market_answers) || 0) + (Number(mt.other_answers) || 0);
  const totalSays = (Number(mt.market_says) || 0) + (Number(mt.other_says) || 0);
  assert.ok(
    findingsHtml.includes(`질문 ${ds.questionsCount}개를 물은 답 ${totalAnswers}개 가운데`),
    `${todayStr}: ① 답 수 불일치`
  );
  assert.ok(findingsHtml.includes(`장날을 알려 준 답은 ${totalSays}개`), `${todayStr}: ① 장날 답 수 불일치`);

  // ② 추천 시장 14곳 독립 집계 (places.csv와 marketKind 기준)
  const seenMarkets = new Map();
  for (const c of ds.cities) {
    for (const p of c.places) {
      if (p.kind !== '시장') continue;
      if (!seenMarkets.has(p.name)) seenMarkets.set(p.name, p.marketKind);
    }
  }
  const periodicNames = [];
  let dailyCount = 0;
  let checkCount = 0;
  for (const [name, kind] of seenMarkets.entries()) {
    if (kind === 'periodic') periodicNames.push(name);
    else if (kind === 'daily') dailyCount++;
    else checkCount++;
  }
  periodicNames.sort((a, b) => a.localeCompare(b, 'ko'));
  if (seenMarkets.size > 0) {
    assert.ok(
      findingsHtml.includes(
        `AI가 추천한 시장 ${seenMarkets.size}곳 가운데 날을 정해 서는 장은 ${periodicNames.length}곳${periodicNames.length > 0 ? '뿐' : ''}입니다.`
      ),
      `${todayStr}: ② 추천 시장 수 불일치`
    );
    if (checkCount > 0) {
      assert.ok(
        findingsHtml.includes(`${dailyCount}곳은 상설시장이고 ${checkCount}곳은 확인이 필요합니다.`),
        `${todayStr}: ② 상설/확인필요 수 불일치`
      );
    } else {
      assert.ok(
        findingsHtml.includes(`${dailyCount}곳은 상설시장입니다.`),
        `${todayStr}: ② 확인필요 0일 때 문구 불일치`
      );
      assert.ok(!findingsHtml.includes('확인이 필요합니다'), `${todayStr}: ② 확인필요 0이면 문구 제외`);
    }
    for (const nm of periodicNames) {
      assert.ok(findingsHtml.includes(nm), `${todayStr}: ② 정기시장 이름 누락: ${nm}`);
    }
  } else {
    assert.ok(!findingsHtml.includes('AI가 추천한 시장 '), `${todayStr}: 시장이 없는 주에는 ② 문장을 빼야 함`);
  }

  // ③ 모두 추천 여행지 + 토요일 52번 독립 재계산 (직접 요일·시장 상태 순회)
  const allAi = ds.cities.filter((c) => c.modelCount === ds.modelsCount);
  const withMarket = allAi.filter((c) => c.markets.length > 0);
  let sat = jangnal.addDays(todayStr, 1);
  while (jangnal.getWeekdayInfo(sat).index !== 6) sat = jangnal.addDays(sat, 1);

  let openSum = 0;
  let knownSum = 0;
  let checkSats = 0;
  let road3Sats = 0;
  let earliestRoad = '';

  for (let w = 0; w < 52; w++) {
    const d = jangnal.addDays(sat, w * 7);
    let openC = 0;
    let checkC = 0;
    for (const c of withMarket) {
      let hasOpen = false;
      let hasCheck = false;
      for (const m of c.markets) {
        const st = jangnal.getMarketStatusOnDate(m, d).status;
        if (st === 'open') hasOpen = true;
        else if (st === 'needs_check') hasCheck = true;
      }
      if (hasOpen) openC++;
      else if (hasCheck) checkC++;
    }
    openSum += openC;
    knownSum += withMarket.length - checkC;
    if (checkC > 0) checkSats++;

    // ④ 3일 이상 길 독립 검사: 5일→3일 순으로 findMarketRoads 직접 호출
    let best = null;
    for (const days of [5, 3]) {
      const roads = jangnal.findMarketRoads(allAi, d, days, { limit: 1 });
      if (roads.length > 0) {
        best = { days, road: roads[0] };
        break;
      }
    }
    if (best) {
      road3Sats++;
      if (!earliestRoad) {
        const pd = jangnal.parseDateStr(d);
        earliestRoad = `${pd.month}월 ${pd.day}일 ${best.road.stops.map((s) => s.city.displayName).join(' → ')}`;
      }
    }
  }

  const per100 = knownSum > 0 ? Math.round((openSum / knownSum) * 100) : 0;
  assert.ok(
    findingsHtml.includes(
      `AI ${ds.modelsCount}곳이 모두 추천한 여행지 ${allAi.length}곳 가운데 이 자료에 장날이 있는 곳은 ${withMarket.length}곳이고, 아무 토요일에나 가면 장날을 만나는 것은 100번에 ${per100}번쯤입니다.`
    ),
    `${todayStr}: ③ 문장 불일치 (per100=${per100})`
  );
  assert.ok(findingsHtml.includes(`(토요일 ${checkSats}번)`), `${todayStr}: ③ 확인 필요 토요일 수 불일치`);

  const itemCount = (findingsHtml.match(/<li class="finding-item">/g) || []).length;
  const methodCount = (findingsHtml.match(/<p class="finding-method">/g) || []).length;
  const expectedCount =
    2 +
    (ds.silence && ds.silence.silentCount > 0 ? 1 : 0) +
    (seenMarkets.size > 0 ? 1 : 0) +
    (road3Sats > 0 ? 1 : 0);
  assert.equal(itemCount, expectedCount, `${todayStr}: 항목 수`);
  assert.equal(methodCount, expectedCount, `${todayStr}: 셈 줄 수`);

  if (road3Sats > 0) {
    assert.ok(
      findingsHtml.includes(
        `그래도 AI ${ds.modelsCount}곳이 모두 추천한 곳만 이어서, 토요일 52번 가운데 ${road3Sats}번은 사흘 내내 장날인 길이 있습니다. 예: ${earliestRoad}.`
      ),
      `${todayStr}: ④ 문장 불일치 (${road3Sats}, ${earliestRoad})`
    );
  }
}

const pinnedSites = new Map();
for (const ds of PINNED_DATES) {
  pinnedSites.set(
    ds,
    generateSiteFiles({ weekJsonPath: FIXED_WEEK, todayStr: ds, basePath: '', siteUrl: 'http://localhost:8080' })
  );
}

// ==================== 1. 내 여행지 ====================
test('1-1. 첫 HTML에 빈 상태 글이 day-controls 바로 아래에 있고 여행지부터 고르기는 day-road-box 바로 아래에 있으며 날짜 화면에는 없다', () => {
  for (const ds of PINNED_DATES) {
    const site = pinnedSites.get(ds);
    const homeHtml = site.files.get('index.html');
    const emptyText =
      '여행지 화면에서 「내 여행지로 두기」를 누르면, 다음 장날까지 며칠 남았는지 여기서 세어 드립니다.';
    assert.ok(homeHtml.includes('id="saved-cities-box"'), `${ds}: 첫 화면에 saved-cities-box 누락`);
    assert.ok(homeHtml.includes(emptyText), `${ds}: 첫 HTML 빈 상태 글 누락`);

    const idxDateStage = homeHtml.indexOf('id="date-stage"');
    const idxControls = homeHtml.indexOf('class="day-controls"');
    const idxSaved = homeHtml.indexOf('id="saved-cities-box"');
    const idxRoad = homeHtml.indexOf('id="day-road-box"');
    const idxAllCities = homeHtml.indexOf('class="all-cities-fold"');
    assert.ok(
      idxDateStage >= 0 &&
        idxControls > idxDateStage &&
        idxSaved > idxControls &&
        idxRoad > idxSaved &&
        idxAllCities > idxRoad,
      `${ds}: saved-cities-box는 day-controls 아래·day-road-box 위, all-cities-fold는 day-road-box 아래에 있어야 함`
    );

    const dayHtml = site.files.get(`d/${ds}/index.html`);
    assert.ok(!dayHtml.includes('id="saved-cities-box"'), `${ds}: 날짜 화면에는 saved-cities-box가 없어야 함`);
  }
});

test('1-2. 내 여행지 저장·빼기·5곳 넘음·저장 막힘·없어진 slug·다음 장날 가까운 순 정렬', () => {
  const site = pinnedSites.get('2026-12-26');
  const cities = site.dataset.cities;
  const byDisplay = new Map(cities.map((c) => [c.displayName, c]));
  const pyeongchang = byDisplay.get('평창');
  const danyang = byDisplay.get('단양');
  const gapyeong = byDisplay.get('가평');
  const gyeongju = byDisplay.get('경주');
  const jeju = byDisplay.get('제주시');
  const gangneung = byDisplay.get('강릉');
  assert.ok(pyeongchang && danyang && gapyeong && gyeongju && jeju && gangneung);

  // 여행지 HTML에 버튼과 이 휴대폰 안내 문구 확인
  const pcHtml = site.files.get(`city/${pyeongchang.slug}/index.html`);
  assert.ok(pcHtml.includes('id="btn-save-city"'), '여행지 화면에 저장 단추 누락');
  assert.ok(pcHtml.includes('aria-pressed="false"'), '초기 aria-pressed="false" 누락');
  assert.ok(pcHtml.includes('내 여행지로 두기'), '초기 단추 글 누락');
  assert.ok(pcHtml.includes('이 휴대폰에만 남습니다'), '휴대폰 저장 안내 누락');

  // 저장·빼기 + slug만 저장 확인
  const storage = makeMemoryStorage();
  const c1 = runCityApp(site, { citySlug: pyeongchang.slug, todayStr: '2026-12-26', localStorage: storage });
  assert.equal(c1.btnSave.getAttribute('aria-pressed'), 'false');
  c1.btnSave.dispatch('click');
  assert.equal(c1.btnSave.getAttribute('aria-pressed'), 'true');
  assert.equal(c1.btnSave.textContent, '내 여행지에서 빼기');
  const storedAfterAdd = JSON.parse(storage.getItem(jangnal.SAVED_CITIES_KEY));
  assert.deepEqual(storedAfterAdd, [pyeongchang.slug], 'localStorage에는 slug 배열만 저장되어야 함');

  // 다시 누르면 빼기
  c1.btnSave.dispatch('click');
  assert.equal(c1.btnSave.getAttribute('aria-pressed'), 'false');
  assert.equal(c1.btnSave.textContent, '내 여행지로 두기');
  assert.deepEqual(JSON.parse(storage.getItem(jangnal.SAVED_CITIES_KEY)), []);

  // 5곳까지 저장되고 6번째는 막힘
  const five = [pyeongchang, danyang, gapyeong, gyeongju, jeju];
  for (const c of five) {
    const app = runCityApp(site, { citySlug: c.slug, todayStr: '2026-12-26', localStorage: storage });
    app.btnSave.dispatch('click');
    assert.equal(app.btnSave.getAttribute('aria-pressed'), 'true');
  }
  assert.equal(JSON.parse(storage.getItem(jangnal.SAVED_CITIES_KEY)).length, 5);

  const sixth = runCityApp(site, { citySlug: gangneung.slug, todayStr: '2026-12-26', localStorage: storage });
  sixth.btnSave.dispatch('click');
  assert.equal(sixth.btnSave.getAttribute('aria-pressed'), 'false', '6번째 여행지는 저장되면 안 됨');
  assert.ok(sixth.saveStatus.textContent.includes('5곳'), '5곳 제한 안내가 나와야 함');
  assert.equal(JSON.parse(storage.getItem(jangnal.SAVED_CITIES_KEY)).length, 5);

  // 저장 막힌 브라우저: 여행지 화면·첫 화면 모두 지정 문구 출력
  const blocked = makeBlockedStorage();
  const blockedCity = runCityApp(site, { citySlug: pyeongchang.slug, todayStr: '2026-12-26', localStorage: blocked });
  assert.equal(blockedCity.saveStatus.textContent, '이 브라우저에는 저장할 수 없습니다.');
  blockedCity.btnSave.dispatch('click');
  assert.equal(blockedCity.btnSave.getAttribute('aria-pressed'), 'false');
  assert.equal(blockedCity.saveStatus.textContent, '이 브라우저에는 저장할 수 없습니다.');

  const blockedHome = runDayApp(site, { todayStr: '2026-12-26', isHome: true, localStorage: blocked });
  assert.ok(
    blockedHome.els['saved-cities-box'].innerHTML.includes('이 브라우저에는 저장할 수 없습니다.'),
    '저장 막힌 브라우저에서 첫 화면 안내 불일치'
  );

  // 없어진 slug 무시 + 다음 장날 가까운 순 정렬 + 오늘 장날 표시 (2026-12-26)
  const openToday26 = cities.find((c) => {
    const n = jangnal.getNextMarketDay(c.markets, '2026-12-26');
    return n && n.status === 'open' && n.offsetDays === 0;
  });
  const next1Day26 = cities.find((c) => {
    const n = jangnal.getNextMarketDay(c.markets, '2026-12-26');
    return n && n.status === 'open' && n.offsetDays === 1;
  });
  const later26 = cities.find((c) => {
    const n = jangnal.getNextMarketDay(c.markets, '2026-12-26');
    return n && n.status === 'open' && n.offsetDays >= 3;
  });
  assert.ok(openToday26 && next1Day26 && later26);

  const sortStorage26 = makeMemoryStorage({
    [jangnal.SAVED_CITIES_KEY]: JSON.stringify([
      'no-such-city-deleted',
      later26.slug,
      next1Day26.slug,
      openToday26.slug,
    ]),
  });
  const home26 = runDayApp(site, { todayStr: '2026-12-26', isHome: true, localStorage: sortStorage26 });
  const box26Html = home26.els['saved-cities-box'].innerHTML;
  assert.ok(!box26Html.includes('no-such-city-deleted'), '없어진 slug는 무시되어야 함');
  const renderedSlugs26 = Array.from(box26Html.matchAll(/href="\/city\/([^/"]+)\/"/g)).map((m) => m[1]);
  assert.deepEqual(
    renderedSlugs26,
    [openToday26.slug, next1Day26.slug, later26.slug],
    '다음 장날이 가까운 순서대로 정렬되어야 함'
  );
  assert.ok(box26Html.includes('오늘 장날'), '오늘 장날 표시 누락');
  assert.ok(box26Html.includes('일 뒤('), '며칠 뒤(날짜) 표시 누락');

  // 앞 확인 필요 날이 있는 여행지 표시 (2026-12-31: 1·6일장 여행지는 오늘 확인 필요, 다음 확정 장날 1월 1일)
  const site31 = pinnedSites.get('2026-12-31');
  const only16City = site31.dataset.cities.find(
    (c) =>
      c.markets.length > 0 &&
      c.markets.every((m) => !m.forceCheck && m.slots.length === 2 && m.slots[0] === 1 && m.slots[1] === 6)
  );
  const laterCity31 = site31.dataset.cities.find((c) => {
    const n = jangnal.getNextMarketDay(c.markets, '2026-12-31');
    return n && n.status === 'open' && n.offsetDays >= 3;
  });
  assert.ok(only16City && laterCity31);

  const sortStorage31 = makeMemoryStorage({
    [jangnal.SAVED_CITIES_KEY]: JSON.stringify([laterCity31.slug, only16City.slug]),
  });
  const home31 = runDayApp(site31, { todayStr: '2026-12-31', isHome: true, localStorage: sortStorage31 });
  const box31Html = home31.els['saved-cities-box'].innerHTML;
  const renderedSlugs31 = Array.from(box31Html.matchAll(/href="\/city\/([^/"]+)\/"/g)).map((m) => m[1]);
  assert.deepEqual(renderedSlugs31, [only16City.slug, laterCity31.slug], '2026-12-31 정렬 일치');
  assert.ok(box31Html.includes('오늘은 확인 필요'), '앞 확인 필요 날 표시 누락');
});

// ==================== 2. 여행지 줄의 질문 링크 + 서버/앱 일치 ====================
test('2-1. 첫 화면의 genrank.com/ko-kr/q/ 링크 수가 여행지 줄 수 이상이고 aria-label/title·계절 조건을 지킨다', () => {
  for (const ds of PINNED_DATES) {
    const site = pinnedSites.get(ds);
    const homeHtml = site.files.get('index.html');
    const rowCount = (homeHtml.match(/<li class="city-item">/g) || []).length;
    const qLinks = homeHtml.match(/https:\/\/www\.genrank\.com\/ko-kr\/q\/[^"]+/g) || [];
    assert.ok(
      qLinks.length >= rowCount && rowCount > 0,
      `${ds}: genrank.com/ko-kr/q/ 링크 수(${qLinks.length})가 여행지 줄 수(${rowCount}) 이상이어야 함`
    );

    const actionQLinks = Array.from(
      homeHtml.matchAll(
        /<a class="city-action-link city-question-link" href="(https:\/\/www\.genrank\.com\/ko-kr\/q\/[^"]+)" target="_blank" rel="noopener noreferrer" aria-label="([^"]+)" title="([^"]+)">AI에 물은 질문<\/a>/g
      )
    );
    assert.equal(actionQLinks.length, rowCount, `${ds}: 모든 여행지 줄에 AI에 물은 질문 링크가 있어야 함`);
    for (const m of actionQLinks) {
      assert.ok(m[2].length > 0 && m[2] === m[3], `${ds}: aria-label과 title이 질문 글로 같아야 함`);
    }
  }

  // 겨울(2026-12-26)에 설악산/주왕산/내장산은 단풍 질문(철이 아닌 질문)을 고르지 않는다
  const dec26 = pinnedSites.get('2026-12-26');
  const dec26Html = dec26.files.get('index.html');
  for (const displayName of ['고성 (강원)', '청송', '순창', '장성']) {
    const city = dec26.dataset.cities.find((c) => c.displayName === displayName);
    if (!city) continue;
    const re = new RegExp(`<li class="city-item">[\\s\\S]*?href="/city/${city.slug}/"[\\s\\S]*?</li>`);
    const m = re.exec(dec26Html);
    assert.ok(m, `2026-12-26에 ${displayName} 줄이 있어야 함`);
    assert.ok(
      !m[0].includes('travel-mountains-best-general"'),
      `${displayName}: 겨울에 단풍 질문을 고르면 안 됨`
    );
  }

  // 여행지 화면의 장소 줄에도 같은 링크가 있다
  const danyang = dec26.dataset.cities.find((c) => c.displayName === '단양');
  const dyHtml = dec26.files.get(`city/${danyang.slug}/index.html`);
  assert.ok(dyHtml.includes('class="place-question-link"'), '여행지 화면 장소 줄에 질문 링크 누락');
});

test('2-2. 4개 기준일에서 서버 줄과 앱(app.js) 줄이 100% 같다', () => {
  const norm = (s) => s.replace(/>\s+</g, '><').trim();
  for (const ds of PINNED_DATES) {
    const site = pinnedSites.get(ds);
    const homeHtml = site.files.get('index.html');
    const ssrItems = (homeHtml.match(/<li class="city-item">[\s\S]*?<\/li>/g) || []).map(norm);
    const app = runDayApp(site, { todayStr: ds, isHome: true, localStorage: makeMemoryStorage() });
    // date-input change로 앱이 다시 그리게 함
    const otherDate = jangnal.addDays(ds, 1);
    app.els['date-input'].value = otherDate;
    app.els['date-input'].dispatch('change');
    app.els['date-input'].value = ds;
    app.els['date-input'].dispatch('change');
    const appCombined = app.els['city-list'].innerHTML + app.els['more-cities-wrap'].innerHTML;
    const appItems = (appCombined.match(/<li class="city-item">[\s\S]*?<\/li>/g) || []).map(norm);
    assert.deepEqual(appItems, ssrItems, `${ds}: 서버 줄과 앱 줄이 같아야 함`);
  }
});

// ==================== 3. 질문 쪽 시장 줄 바로잡기 ====================
test('3. 질문 쪽 대구 서문시장·강릉 중앙시장·단양 구경시장·구미새마을중앙시장·비시장 장소 검증', () => {
  for (const ds of PINNED_DATES) {
    const site = pinnedSites.get(ds);
    const marketQ = site.dataset.questions.find((q) => q.slug === 'shopping-best-general-4');
    assert.ok(marketQ, `${ds}: 전통시장 질문이 있어야 함`);
    const qHtml = site.files.get(`q/${marketQ.slug}/index.html`);

    const placeBlocks = qHtml.match(/<li class="q-place-item">[\s\S]*?<\/li>/g) || [];
    const getPlaceBlock = (placeName) => {
      const found = placeBlocks.find((b) => b.includes(`>${placeName}</a>`));
      assert.ok(found, `${ds}: 질문 쪽에 ${placeName} 항목이 있어야 함`);
      return found;
    };

    // 대구 서문시장 (daily, 다른 장 있음)
    const daeguBlock = getPlaceBlock('대구 서문시장');
    const daeguCityRow = /<div class="q-place-city-row">[\s\S]*?<\/div>/.exec(daeguBlock)[0];
    assert.ok(daeguCityRow.includes('상설시장'), `${ds}: 대구 서문시장은 상설시장 표시`);
    assert.ok(!daeguCityRow.includes('다음 장날'), `${ds}: 대구 서문시장 줄에 다른 장의 다음 장날이 붙으면 안 됨`);
    assert.ok(!daeguCityRow.includes('반야월') && !daeguCityRow.includes('칠곡'), `${ds}: 서문시장 줄에 다른 시장 이름 혼입`);
    const daeguOther = /<div class="q-place-other-row">[\s\S]*?<\/div>/.exec(daeguBlock);
    assert.ok(daeguOther && daeguOther[0].includes('대구의 다른 장:'), `${ds}: 대구 다른 장 줄 누락`);
    assert.ok(!daeguOther[0].includes('서문시장'), `${ds}: 대구 다른 장 줄에 서문시장이 들어가면 안 됨`);

    // 강릉 중앙시장 (daily, 다른 장 있음)
    const gangneungBlock = getPlaceBlock('강릉 중앙시장');
    const gangneungCityRow = /<div class="q-place-city-row">[\s\S]*?<\/div>/.exec(gangneungBlock)[0];
    assert.ok(gangneungCityRow.includes('상설시장'), `${ds}: 강릉 중앙시장은 상설시장 표시`);
    assert.ok(!gangneungCityRow.includes('다음 장날'), `${ds}: 강릉 중앙시장 줄에 다른 장의 날짜가 붙으면 안 됨`);
    const gangneungOther = /<div class="q-place-other-row">[\s\S]*?<\/div>/.exec(gangneungBlock);
    assert.ok(gangneungOther && gangneungOther[0].includes('강릉의 다른 장:'), `${ds}: 강릉 다른 장 줄 누락`);

    // 광장시장 (daily, 서울은 정기시장 없음 -> 다른 장 줄 없음)
    const gwangjangBlock = getPlaceBlock('광장시장');
    assert.ok(gwangjangBlock.includes('상설시장'), `${ds}: 광장시장 상설시장 표시`);
    assert.ok(!gwangjangBlock.includes('q-place-other-row'), `${ds}: 서울은 다른 장 줄이 없어야 함`);

    // 단양 구경시장 (periodic, 자기 장날 + 단양의 다른 장)
    const danyangBlock = getPlaceBlock('단양 구경시장');
    const danyangCityRow = /<div class="q-place-city-row">[\s\S]*?<\/div>/.exec(danyangBlock)[0];
    assert.ok(danyangCityRow.includes('이 시장의 다음 장날 '), `${ds}: 단양 구경시장은 이 시장의 다음 장날 표시`);
    const danyangOther = /<div class="q-place-other-row">[\s\S]*?<\/div>/.exec(danyangBlock);
    assert.ok(danyangOther && danyangOther[0].includes('단양의 다른 장:'), `${ds}: 단양 다른 장 줄 누락`);
    assert.ok(!danyangOther[0].includes('단양구경시장'), `${ds}: 단양 다른 장 줄에서 자기 시장은 빼야 함`);

    // 구미새마을중앙시장 (check)
    const gumiBlock = getPlaceBlock('구미새마을중앙시장');
    const gumiCityRow = /<div class="q-place-city-row">[\s\S]*?<\/div>/.exec(gumiBlock)[0];
    assert.ok(gumiCityRow.includes('이 시장의 장날은 확인 필요'), `${ds}: 구미새마을중앙시장 확인 필요 표시`);
    const gumiOther = /<div class="q-place-other-row">[\s\S]*?<\/div>/.exec(gumiBlock);
    assert.ok(gumiOther && gumiOther[0].includes('구미의 다른 장:'), `${ds}: 구미 다른 장 줄 누락`);
    assert.ok(!gumiOther[0].includes('구미새마을중앙시장'), `${ds}: 구미 다른 장 줄에서 자기 시장은 빼야 함`);

    // 미리 만든 쪽이라 「오늘」 대신 날짜로 적는다
    assert.ok(!qHtml.includes('오늘은 확인 필요'), `${ds}: 질문 쪽에 「오늘」 표현 금지`);

    // 시장이 아닌 장소는 「OO의 다음 장날 ... · ...」 형식
    const nonMarketQ = site.dataset.questions.find((q) => q.slug !== 'shopping-best-general-4');
    const nonMarketHtml = site.files.get(`q/${nonMarketQ.slug}/index.html`);
    assert.ok(
      /[가-힣]+의 다음 장날 /.test(nonMarketHtml),
      `${ds}: 시장이 아닌 장소는 누구의 장날인지 앞에 적어야 함`
    );
  }
});

// ==================== 4. 자료에서 찾은 것 4문장 독립 재검증 ====================
test('4-1. 4개 기준일 모두 「자료에서 찾은 것」 네 문장의 숫자가 독립 계산과 일치한다', () => {
  for (const ds of PINNED_DATES) {
    independentVerifyFindings(pinnedSites.get(ds), ds);
  }
});

test('4-1b. 지금 week.json으로 만든 판도 문장의 숫자와 질문 링크 수가 맞는다', () => {
  const today = process.env.BUILD_DATE || jangnal.getTodayKST();
  const site = generateSiteFiles({ todayStr: today, basePath: '', siteUrl: 'http://localhost:8080' });
  independentVerifyFindings(site, today);
  const home = site.files.get('index.html');
  const rows = (home.match(/<li class="city-item">/g) || []).length;
  const links = (home.match(/https:\/\/www\.genrank\.com\/ko-kr\/q\/[^"]+/g) || []).length;
  assert.ok(links >= rows, `질문 링크 ${links} >= 줄 ${rows}`);
});

test('4-2. formatFindings 경계 조건: 확인 필요 0곳이면 문구 생략, 길 0번이면 ④ 생략', () => {
  const res = jangnal.formatFindings({
    cities: [
      {
        region: '강원 평창군',
        displayName: '평창',
        slug: 'pyeongchang',
        modelCount: 6,
        places: [
          { name: '단양 구경시장', kind: '시장', marketKind: 'periodic' },
          { name: '광장시장', kind: '시장', marketKind: 'daily' },
        ],
        markets: [{ name: '평창장', slots: [5, 10], lat: 37.37, lon: 128.39 }],
      },
    ],
    modelsCount: 6,
    questionsCount: 10,
    marketTalk: { market_answers: 6, other_answers: 54, market_says: 1, other_says: 0 },
    weekStart: '2026-12-20',
    todayStr: '2026-12-26',
    dataDate: '2026-11-09',
  });
  const mktItem = res.find((f) => f.id === 'recommended-markets');
  assert.ok(mktItem, '② 항목이 있어야 함');
  assert.ok(mktItem.text.includes('1곳은 상설시장입니다.'), '확인 필요 0이면 상설시장만 적음');
  assert.ok(!mktItem.text.includes('확인이 필요합니다'), '확인 필요 0이면 확인 필요 문구 생략');
  assert.ok(!res.some((f) => f.id === 'all-ai-road'), '사흘 이상 길이 0번이면 ④ 문장을 빼야 함');
});

// ==================== 5. 28개 질문 사본 week.json 검증 ====================
test('5. 질문을 28개로 줄인 week.json 사본에서도 모든 검사가 통과한다', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jangnal-more-'));
  try {
    const origWeek = JSON.parse(
      fs.readFileSync(FIXED_WEEK, 'utf8')
    );
    const marketQSlug = origWeek.market_talk && origWeek.market_talk.market_question;
    // market_question을 유지한 채 28개만 남김
    const keptQuestions = origWeek.questions
      .filter((q) => q.slug === marketQSlug)
      .concat(origWeek.questions.filter((q) => q.slug !== marketQSlug).slice(0, 27));
    assert.equal(keptQuestions.length, 28);
    const keptSet = new Set(keptQuestions.map((q) => q.slug));

    const trimmedPlaces = (origWeek.places || [])
      .map((p) => ({
        ...p,
        mentions: (p.mentions || []).filter((m) => m && keptSet.has(m.question)),
      }))
      .filter((p) => p.mentions.length > 0);

    const modelsCount = (origWeek.models || []).length;
    const marketAnswers = Number(origWeek.market_talk.market_answers) || modelsCount;
    const trimmedWeek = {
      ...origWeek,
      questions: keptQuestions,
      places: trimmedPlaces,
      market_talk: {
        ...origWeek.market_talk,
        other_answers: (keptQuestions.length - 1) * modelsCount,
        market_answers: marketAnswers,
      },
    };

    const week28Path = path.join(tmpDir, 'week28.json');
    fs.writeFileSync(week28Path, JSON.stringify(trimmedWeek), 'utf8');

    const site28 = generateSiteFiles({
      weekJsonPath: week28Path,
      todayStr: '2026-12-26',
      basePath: '',
      siteUrl: 'http://localhost:8080',
    });
    assert.equal(site28.dataset.questionsCount, 28);

    // 4문장 독립 재검증 (답 168개 등 숫자가 빌드 때 다시 계산됨)
    independentVerifyFindings(site28, '2026-12-26');

    // 첫 화면 genrank.com/ko-kr/q/ 링크 수 >= 여행지 줄 수
    const home28 = site28.files.get('index.html');
    const rows28 = (home28.match(/<li class="city-item">/g) || []).length;
    const qLinks28 = (home28.match(/https:\/\/www\.genrank\.com\/ko-kr\/q\/[^"]+/g) || []).length;
    assert.ok(qLinks28 >= rows28 && rows28 > 0, `28개 질문 사본: 링크 ${qLinks28} >= 줄 ${rows28}`);

    // 대구 서문시장·강릉 중앙시장 줄 검증
    const mq28 = site28.files.get(`q/${marketQSlug}/index.html`);
    assert.ok(mq28.includes('대구 서문시장') && mq28.includes('대구의 다른 장:'));
    assert.ok(mq28.includes('강릉 중앙시장') && mq28.includes('강릉의 다른 장:'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ==================== 6. 금지 말·CSS 규칙 확인 ====================
test('6. 새 화면 요소에 금지 문구·개발 말이 없고 CSS 규칙을 지킨다', () => {
  const site = pinnedSites.get('2026-12-26');
  const css = site.files.get('style.css');
  assert.ok(!/gradient\s*\(/i.test(css), 'CSS gradient 금지');
  assert.ok(!/box-shadow\s*:/i.test(css), 'CSS box-shadow 금지');
  for (const sel of ['.saved-city-link', '.save-city-btn', '.place-question-link', '.city-action-link']) {
    const idx = css.indexOf(`${sel} {`);
    assert.ok(idx >= 0, `CSS에 ${sel} 규칙이 있어야 함`);
    const block = css.slice(idx, css.indexOf('}', idx));
    assert.ok(block.includes('min-height: 44px'), `${sel}는 높이 44px 이상이어야 함`);
    assert.ok(!block.includes('border-radius'), `${sel}에 둥근 모서리 금지`);
  }
  const homeHtml = site.files.get('index.html');
  for (const banned of ['한눈에', '스마트', '인사이트']) {
    assert.ok(!homeHtml.includes(banned), `금지 말 포함: ${banned}`);
  }
});

console.log(`test_more 결과: 통과 ${passed} / 전체 ${passed + failed} (실패 ${failed})`);
if (failed > 0) {
  process.exit(1);
}

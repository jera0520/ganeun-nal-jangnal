import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { generateSiteFiles, loadDataset } from './build.mjs';
import {
  ROAD_DAYS,
  ROAD_MAX_KM,
  addDays,
  buildKakaoDirectionUrl,
  DAY_ROAD_EMPTY,
  buildRoadICS,
  findLongestRoad,
  findMarketRoads,
  formatRoadChain,
  formatRoadDaysLabel,
  getDayCitiesSummary,
  getDayRoadBanner,
  getNextSaturday,
  getRegionAreas,
  haversineKm,
  parseDateStr,
  resolveRoadState,
  stripParenName,
} from './src/jangnal.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIXED_DATES = ['2026-12-26', '2026-12-31', '2027-01-31', '2027-02-06'];

let passed = 0;
let failed = 0;
const pendingAsync = [];

function test(name, fn) {
  try {
    const res = fn();
    if (res && typeof res.then === 'function') {
      pendingAsync.push(
        res.then(
          () => {
            passed++;
          },
          (err) => {
            failed++;
            console.error(`[FAIL] ${name}: ${err.message}`);
          }
        )
      );
      return;
    }
    passed++;
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${name}: ${err.message}`);
  }
}

function makeTrimmed28WeekJson() {
  const orig = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'data/genrank/week.json'), 'utf8')
  );
  const keptQuestions = orig.questions.slice(0, 28);
  const keptSlugs = new Set(keptQuestions.map((q) => q.slug));
  const trimmedPlaces = (orig.places || [])
    .map((p) => {
      const mentions = (p.mentions || []).filter((m) => m && keptSlugs.has(m.question));
      if (mentions.length === 0) return null;
      return { ...p, mentions };
    })
    .filter(Boolean);
  const trimmed = {
    ...orig,
    questions: keptQuestions,
    places: trimmedPlaces,
  };
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jangnal-road-28-'));
  const tmpPath = path.join(tmpDir, 'week28.json');
  fs.writeFileSync(tmpPath, JSON.stringify(trimmed), 'utf8');
  return { tmpDir, tmpPath };
}

function createMockElement(tag, initial = {}) {
  const listeners = new Map();
  const classes = new Set(initial.classes || []);
  const attrs = new Map(Object.entries(initial.attrs || {}));
  const el = {
    tagName: tag.toUpperCase(),
    id: initial.id || '',
    dataset: { ...(initial.dataset || {}) },
    value: initial.value || '',
    textContent: initial.textContent || '',
    innerHTML: initial.innerHTML || '',
    style: {},
    classList: {
      add(...cs) {
        for (const c of cs) classes.add(c);
      },
      remove(...cs) {
        for (const c of cs) classes.delete(c);
      },
      contains(c) {
        return classes.has(c);
      },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) {
            classes.delete(c);
            return false;
          }
          classes.add(c);
          return true;
        }
        if (force) classes.add(c);
        else classes.delete(c);
        return Boolean(force);
      },
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    },
    removeAttribute(k) {
      attrs.delete(k);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const list = listeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
    },
    querySelectorAll(sel) {
      return initial.querySelectorAll ? initial.querySelectorAll(sel, el) : [];
    },
    closest(sel) {
      const tokens = sel.split(',').map((s) => s.trim());
      for (const tok of tokens) {
        if (tok.startsWith('#') && el.id === tok.slice(1)) return el;
        if (tok.startsWith('.') && classes.has(tok.slice(1))) return el;
      }
      return null;
    },
    click() {
      if (typeof el._onClick === 'function') el._onClick(el);
    },
  };
  return el;
}

function runRoadAppInVm(generated, { search = '', basePath = '', navigatorOverrides = {} } = {}) {
  const roadHtml = generated.files.get('road/index.html');
  const fromMatch = roadHtml.match(/data-from="([^"]+)"/);
  const daysMatch = roadHtml.match(/data-days="([^"]+)"/);
  const areaMatch = roadHtml.match(/data-area="([^"]+)"/);
  const idxMatch = roadHtml.match(/data-i="([^"]+)"/);

  const body = createMockElement('body', {
    dataset: {
      page: 'road',
      from: fromMatch ? fromMatch[1] : '',
      days: daysMatch ? daysMatch[1] : '',
      area: areaMatch ? areaMatch[1] : 'all',
      i: idxMatch ? idxMatch[1] : '0',
      basePath,
      startDate: generated.startDate,
      endDate: generated.endDate,
    },
  });

  const dayButtons = ROAD_DAYS.map((d) =>
    createMockElement('button', {
      classes: ['road-days-btn'],
      dataset: { days: String(d) },
      attrs: { 'aria-pressed': String(d === Number(daysMatch?.[1])) },
    })
  );

  const elements = new Map();
  const reg = (id, el) => {
    el.id = id;
    elements.set(id, el);
    return el;
  };

  reg('road-title-days', createMockElement('span'));
  reg('road-lead', createMockElement('p'));
  reg('road-controls', createMockElement('form'));
  reg(
    'road-days-group',
    createMockElement('div', {
      querySelectorAll: (sel) => (sel === '.road-days-btn' ? dayButtons : []),
    })
  );
  reg('road-date-input', createMockElement('input', { value: body.dataset.from }));
  reg('road-area-select', createMockElement('select', { value: body.dataset.area }));
  const elBody = reg('road-body', createMockElement('section'));
  reg('road-areas-list', createMockElement('ul'));
  const elActionStatus = reg('road-action-status', createMockElement('p'));

  const downloads = [];
  const historyCalls = [];
  const winListeners = new Map();

  const loc = {
    protocol: 'https:',
    pathname: `${basePath}/road/`,
    search,
    href: `https://example.com${basePath}/road/${search}`,
  };

  const document = {
    body,
    title: '',
    getElementById(id) {
      if (id === 'road-action-status') return elActionStatus;
      return elements.get(id) || null;
    },
    createElement(tag) {
      const a = createMockElement(tag);
      a._onClick = () => {
        downloads.push({ href: a.href, download: a.download });
      };
      return a;
    },
  };
  body.appendChild = () => {};
  body.removeChild = () => {};

  const blobs = [];
  class MockBlob {
    constructor(parts, opts) {
      this.parts = parts;
      this.type = opts && opts.type;
      blobs.push(this);
    }
  }

  let blobCounter = 0;
  const blobUrlMap = new Map();
  const MockURL = class extends URL {};
  MockURL.createObjectURL = (blob) => {
    const u = `blob:mock-${++blobCounter}`;
    blobUrlMap.set(u, blob);
    return u;
  };
  MockURL.revokeObjectURL = () => {};

  const windowObj = {
    location: loc,
    document,
    history: {
      pushState(state, title, url) {
        historyCalls.push({ kind: 'push', state, url });
        const u = new URL(url, 'https://example.com');
        loc.pathname = u.pathname;
        loc.search = u.search;
        loc.href = u.href;
      },
      replaceState(state, title, url) {
        historyCalls.push({ kind: 'replace', state, url });
      },
    },
    matchMedia: () => ({ matches: false }),
    setTimeout: (fn) => {
      fn();
      return 1;
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    __jangnalNet: { ready() {}, fail() {} },
  };

  const ctx = {
    window: windowObj,
    document,
    navigator: { ...navigatorOverrides },
    URLSearchParams,
    URL: MockURL,
    Blob: MockBlob,
    Promise,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(generated.files.get('jangnal.js'), ctx);
  vm.runInContext(generated.files.get('data.js'), ctx);
  vm.runInContext(generated.files.get('app.js'), ctx);

  return {
    ctx,
    body,
    elements,
    dayButtons,
    elBody,
    elActionStatus,
    downloads,
    blobUrlMap,
    historyCalls,
    loc,
  };
}

function runDayAppInVm(generated, dateStr, { isHome = false, basePath = '' } = {}) {
  const html = generated.files.get(isHome ? 'index.html' : `d/${dateStr}/index.html`);
  const roadHiddenInitially = /id="day-road-box"/.test(html)
    ? /class="day-road-box is-hidden"/.test(html)
    : true;

  const body = createMockElement('body', {
    dataset: {
      page: 'day',
      date: dateStr,
      basePath,
      isHome: isHome ? '1' : '0',
      startDate: generated.startDate,
      endDate: generated.endDate,
    },
  });

  const elements = new Map();
  const reg = (id, el) => {
    el.id = id;
    elements.set(id, el);
    return el;
  };

  reg('calendar-sheet', createMockElement('article', { classes: ['calendar-sheet'] }));
  reg('date-stage', createMockElement('header'));
  reg('sheet-month', createMockElement('span'));
  reg('sheet-day', createMockElement('span'));
  reg('sheet-weekday', createMockElement('span'));
  reg('sheet-lunar', createMockElement('p'));
  reg('section-title', createMockElement('h1'));
  reg('all-ai-line', createMockElement('p'));
  const elDayRoadBox = reg(
    'day-road-box',
    createMockElement('a', {
      classes: roadHiddenInitially ? ['day-road-box', 'is-hidden'] : ['day-road-box'],
    })
  );
  const elDayRoadTitle = reg('day-road-title', createMockElement('span'));
  const elDayRoadRoute = reg('day-road-route', createMockElement('span'));
  reg('area-filter', createMockElement('div', { classes: ['is-hidden'] }));
  reg('stale-notice', createMockElement('p', { classes: ['is-hidden'] }));
  reg('day-notice', createMockElement('p', { classes: ['is-hidden'] }));
  reg('day-ics-status', createMockElement('p'));
  reg('city-list', createMockElement('ul'));
  reg('more-cities-wrap', createMockElement('div'));
  reg('btn-prev', createMockElement('a'));
  reg('btn-next', createMockElement('a'));
  const dateInput = reg('date-input', createMockElement('input', { value: dateStr }));

  const loc = {
    protocol: 'https:',
    pathname: isHome ? `${basePath}/` : `${basePath}/d/${dateStr}/`,
    search: '',
    href: `https://example.com${isHome ? `${basePath}/` : `${basePath}/d/${dateStr}/`}`,
  };

  const document = {
    body,
    title: '',
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => createMockElement(tag),
  };

  const windowObj = {
    location: loc,
    document,
    history: {
      pushState() {},
      replaceState() {},
    },
    matchMedia: () => ({ matches: true }),
    setTimeout: (fn) => {
      fn();
      return 1;
    },
    addEventListener() {},
    __jangnalNet: { ready() {}, fail() {} },
  };

  const ctx = {
    window: windowObj,
    document,
    navigator: {},
    URLSearchParams,
    URL,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(generated.files.get('jangnal.js'), ctx);
  vm.runInContext(generated.files.get('data.js'), ctx);
  vm.runInContext(generated.files.get('app.js'), ctx);

  return {
    elements,
    elDayRoadBox,
    elDayRoadTitle,
    elDayRoadRoute,
    dateInput,
  };
}

function assertValidRoad(cities, road, expectedDays, expectedStartDate, label) {
  assert.equal(road.stops.length, expectedDays, `${label}: stops 길이 일치`);
  const seenSlugs = new Set();
  let sumKm = 0;

  for (let i = 0; i < road.stops.length; i++) {
    const stop = road.stops[i];
    const expectedDate = addDays(expectedStartDate, i);
    assert.equal(stop.dateStr, expectedDate, `${label}: 정거장 ${i} 날짜 일치`);

    // 1) 그 날짜 getDayCitiesSummary의 openCities에 있음
    const daySummary = getDayCitiesSummary(cities, stop.dateStr);
    const matchedCity = daySummary.openCities.find((c) => c.city.slug === stop.city.slug);
    assert.ok(
      matchedCity,
      `${label}: ${stop.dateStr} ${stop.city.displayName}이 openCities에 있어야 함`
    );
    assert.ok(
      matchedCity.markets.some((m) => m.name === stop.market.name),
      `${label}: ${stop.dateStr} ${stop.market.name}이 openMarkets에 있어야 함`
    );

    // 2) 여행지가 겹치지 않음
    assert.ok(
      !seenSlugs.has(stop.city.slug),
      `${label}: 여행지 ${stop.city.slug} 중복`
    );
    seenSlugs.add(stop.city.slug);

    // 3) 구간 60km 이하 및 거리 재계산 일치
    if (i === 0) {
      assert.equal(stop.km, 0, `${label}: 첫날 km=0`);
    } else {
      const prev = road.stops[i - 1];
      const recomputed = haversineKm(prev, stop);
      assert.ok(stop.km <= ROAD_MAX_KM, `${label}: 구간 ${stop.km}km <= ${ROAD_MAX_KM}km`);
      assert.ok(
        Math.abs(stop.km - recomputed) < 1e-6,
        `${label}: 구간 거리 haversineKm 일치`
      );
      sumKm += stop.km;
    }
  }

  // 4) 합계가 맞음
  assert.ok(
    Math.abs(road.totalKm - sumKm) < 1e-6,
    `${label}: totalKm(${road.totalKm}) === 구간 합(${sumKm})`
  );
}

function runSuiteForDataset(tag, weekJsonPath) {
  const dataset = loadDataset({ weekJsonPath });
  const cities = dataset.cities;

  test(`[${tag}] 길 불변성: 모든 정거장이 openCities에 있고, 중복 없고, 60km 이하, 합계 일치`, () => {
    const sampleDates = ['2026-12-26', '2027-01-02', '2027-01-16', '2027-02-09', '2027-02-13'];
    const areas = getRegionAreas().map((a) => a.id);
    let checkedRoads = 0;

    for (const d of sampleDates) {
      for (const area of areas) {
        for (const days of ROAD_DAYS) {
          const roads = findMarketRoads(cities, d, days, { area });
          assert.ok(roads.length <= 3, `${tag} ${d} ${area} ${days}d: limit 3 이하`);
          for (const road of roads) {
            assertValidRoad(cities, road, days, d, `${tag} ${d} ${area} ${days}d`);
            if (area !== 'all') {
              assert.equal(
                road.stops[0].city.area,
                area,
                `${tag}: 첫날만 지정 권역(${area})`
              );
            }
            checkedRoads++;
          }
        }
      }
    }
    assert.ok(checkedRoads >= 40, `${tag}: 충분한 길 검사 (${checkedRoads}개)`);
  });

  test(`[${tag}] .ics 날짜·제목·형식 검증 + 카카오 길찾기 URL 검증`, () => {
    const roads = findMarketRoads(cities, '2027-01-16', 5, { area: 'gangwon' });
    assert.ok(roads.length >= 1, `${tag}: 2027-01-16 강원 닷새 길 존재`);
    const road = roads[0];
    const ics = buildRoadICS(road, { area: 'gangwon' });
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));

    const dtStarts = [...ics.matchAll(/DTSTART;VALUE=DATE:(\d{8})/g)].map((m) => m[1]);
    const dtEnds = [...ics.matchAll(/DTEND;VALUE=DATE:(\d{8})/g)].map((m) => m[1]);
    const summaries = [...ics.matchAll(/SUMMARY:([^\r\n]+)/g)].map((m) => m[1]);
    assert.equal(dtStarts.length, road.stops.length, 'VEVENT 수가 정거장 수와 같음');
    assert.deepEqual(
      dtStarts,
      road.stops.map((s) => s.dateStr.replace(/-/g, '')),
      '.ics DTSTART가 길의 날짜와 같음'
    );
    assert.deepEqual(
      dtEnds,
      road.stops.map((s) => addDays(s.dateStr, 1).replace(/-/g, '')),
      '.ics DTEND가 다음 날(하루짜리 일정)'
    );
    for (let i = 0; i < road.stops.length; i++) {
      const s = road.stops[i];
      const expectedTitle = `${stripParenName(s.city.displayName)} 장날 · ${s.market.name}`;
      assert.ok(
        summaries[i].includes(expectedTitle.replace(/,/g, '\\,')),
        `ICS 제목 일치: ${summaries[i]}`
      );
      if (i > 0) {
        const dirUrl = buildKakaoDirectionUrl(road.stops[i - 1], s);
        assert.match(
          dirUrl,
          /^https:\/\/map\.kakao\.com\/link\/from\/[^,]+,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?\/to\/[^,]+,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/,
          `카카오 길찾기 URL 형식: ${dirUrl}`
        );
      }
    }
  });

  for (const todayStr of FIXED_DATES) {
    test(`[${tag}] 고정판(${todayStr}): 첫 HTML 길 글·다른 권역·길 없는 날 칸·sitemap·금지 문구`, () => {
      const generated = generateSiteFiles({
        weekJsonPath,
        todayStr,
        siteUrl: 'https://example.com',
      });

      const roadHtml = generated.files.get('road/index.html');
      assert.ok(roadHtml, `${tag} ${todayStr}: road/index.html 생성`);
      assert.ok(roadHtml.includes('<title>장돌뱅이 길 — 가는 날이 장날</title>'));
      assert.ok(roadHtml.includes('name="description"'));
      assert.ok(roadHtml.includes('rel="canonical" href="https://example.com/road/"'));
      assert.ok(
        roadHtml.includes(
          '길은 시장 사이 직선거리로 하루 60km 안에서 찾습니다. 실제 찻길은 더 깁니다. 좌표가 없는 장과 확인이 필요한 장은 넣지 않았습니다.'
        )
      );
      assert.ok(roadHtml.includes('AI 추천: <a class="section-source-link"'));
      assert.ok(roadHtml.includes('출처: GenRank.com'));
      assert.ok(roadHtml.includes('다른 권역에서 떠나는 길'));

      // 금지 문구 및 개발 말 노출 검사 (HTML 본문 텍스트 기준)
      const roadVisibleText = roadHtml
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<[^>]+>/g, ' ');
      for (const banned of ['한눈에', '스마트', '인사이트', 'AI 기반']) {
        assert.ok(!roadVisibleText.includes(banned), `${tag} ${todayStr}: 금지 문구 ${banned}`);
      }
      assert.ok(!/\b(?:open|null)\b/.test(roadVisibleText), `${tag} ${todayStr}: 개발 말 노출 없음`);

      // 기본 길 = 빌드 날짜 다음 토요일 전국 최장 길
      const expectedFrom = getNextSaturday(todayStr);
      assert.ok(roadHtml.includes(`data-from="${expectedFrom}"`), `기본 출발일 ${expectedFrom}`);
      const expectedState = resolveRoadState(cities, {}, { defaultFrom: expectedFrom });

      if (expectedState.road) {
        for (const stop of expectedState.road.stops) {
          assert.ok(
            roadHtml.includes(stop.city.displayName),
            `${tag} ${todayStr}: 첫 HTML에 정거장 ${stop.city.displayName}`
          );
          assert.ok(
            roadHtml.includes(stop.market.name),
            `${tag} ${todayStr}: 첫 HTML에 시장 ${stop.market.name}`
          );
          assert.ok(
            roadHtml.includes(`/city/${stop.city.slug}/`),
            `${tag} ${todayStr}: 첫 HTML에 여행지 링크 ${stop.city.slug}`
          );
        }
        assert.ok(
          roadHtml.includes(`모두 ${Math.round(expectedState.road.totalKm)}km.`),
          `${tag} ${todayStr}: 첫 HTML에 합계 km`
        );
        assert.ok(roadHtml.includes('https://map.kakao.com/link/from/'), '첫 HTML에 길 찾기 링크');
      } else {
        // 2027-01-31 -> 다음 토요일 2027-02-06(설 연휴)
        assert.ok(roadHtml.includes('길은 찾지 못했습니다.'), `${tag} ${todayStr}: 길 없음 안내`);
        assert.ok(roadHtml.includes('설 연휴'), `${tag} ${todayStr}: 확인 필요 사유(설 연휴)`);
        assert.ok(!roadVisibleText.includes('오늘'), `${tag} ${todayStr}: 미리 만든 쪽에 오늘 대신 날짜`);
      }

      // 다른 권역 한 줄씩 확인
      for (const a of getRegionAreas().filter((x) => x.id !== 'all')) {
        assert.ok(roadHtml.includes(`>${a.label}<`), `${tag} ${todayStr}: 권역 ${a.label}`);
        const areaLongest = findLongestRoad(cities, expectedFrom, { area: a.id, limit: 1 });
        if (areaLongest) {
          const chain = formatRoadChain(areaLongest.roads[0]);
          assert.ok(roadHtml.includes(chain), `${tag} ${todayStr}: 권역 ${a.label} 길 글(${chain})`);
        } else {
          assert.ok(
            roadHtml.includes('이날 떠나는 길을 찾지 못했습니다'),
            `${tag} ${todayStr}: 권역 ${a.label} 길 없음 문구`
          );
        }
      }

      // 첫 화면(index.html) 및 날짜 화면의 길 한 칸 확인
      const homeHtml = generated.files.get('index.html');
      const homeBanner = getDayRoadBanner(cities, todayStr);
      if (homeBanner) {
        assert.ok(
          homeHtml.includes('class="day-road-box" id="day-road-box"'),
          `${tag} ${todayStr}: 길이 있는 날은 숨기지 않음`
        );
        assert.ok(homeHtml.includes('이날 떠나는 장돌뱅이 길'));
        assert.ok(homeHtml.includes(homeBanner.headline));
        assert.ok(homeHtml.includes(homeBanner.routeText));
        assert.ok(
          homeHtml.includes(`href="/road/?from=${todayStr}&amp;days=${homeBanner.days}"`),
          `${tag} ${todayStr}: 첫 화면 길 링크`
        );
        assert.ok(
          !homeBanner.routeText.includes('('),
          `${tag} ${todayStr}: displayName 괄호 제거 (${homeBanner.routeText})`
        );
      } else {
        assert.ok(
          homeHtml.includes(DAY_ROAD_EMPTY.routeText) && homeHtml.includes('href="/road/"'),
          `${tag} ${todayStr}: 길 없는 날은 다른 날을 찾는 링크`
        );
      }

      // 날짜 화면 중 길 없는 날(2026-12-31, 2027-01-31, 2027-02-06)이 범위 안에 있으면 숨은 칸 확인
      for (const noRoadDate of ['2026-12-31', '2027-01-31', '2027-02-06']) {
        const dHtml = generated.files.get(`d/${noRoadDate}/index.html`);
        if (dHtml) {
          assert.ok(
            dHtml.includes(DAY_ROAD_EMPTY.routeText),
            `${tag} ${todayStr}: d/${noRoadDate} 다른 날을 찾는 링크`
          );
        }
      }

      // sitemap에 /road/ 포함
      const sitemap = generated.files.get('sitemap.xml');
      assert.ok(sitemap.includes('<loc>https://example.com/road/</loc>'));
    });
  }

  test(`[${tag}] 서버와 앱(app.js) 일치 + 다른 길 + ICS + 보내기(share/clipboard/fallback) + 길 없는 날/제주/잘못된 주소`, async () => {
    const generated = generateSiteFiles({
      weekJsonPath,
      todayStr: '2026-12-26',
      siteUrl: 'https://example.com',
    });
    const defaultFrom = getNextSaturday('2026-12-26');
    const serverDefault = resolveRoadState(cities, {}, { defaultFrom });

    // 1) 기본 주소("")에서 서버와 앱이 같은 길을 냄
    const vmDefault = runRoadAppInVm(generated, { search: '' });
    assert.equal(vmDefault.body.dataset.from, serverDefault.from);
    assert.equal(Number(vmDefault.body.dataset.days), serverDefault.days);
    assert.equal(vmDefault.body.dataset.area, 'all');
    assert.equal(Number(vmDefault.body.dataset.i), 0);
    for (const stop of serverDefault.road.stops) {
      assert.ok(vmDefault.elBody.innerHTML.includes(stop.city.displayName));
      assert.ok(vmDefault.elBody.innerHTML.includes(stop.market.name));
    }

    // 2) 특정 쿼리(?from=2027-01-16&days=5&area=gangwon&i=0)에서 서버와 앱 일치
    const serverGw = resolveRoadState(
      cities,
      { from: '2027-01-16', days: '5', area: 'gangwon', i: '0' },
      { defaultFrom }
    );
    const vmGw = runRoadAppInVm(generated, {
      search: '?from=2027-01-16&days=5&area=gangwon&i=0',
    });
    assert.equal(vmGw.body.dataset.from, '2027-01-16');
    assert.equal(vmGw.body.dataset.days, '5');
    assert.equal(vmGw.body.dataset.area, 'gangwon');
    assert.ok(vmGw.elements.get('road-lead').textContent.includes('1월 16일부터, 강원에서 떠나는 장돌뱅이 길.'));
    assert.ok(
      vmGw.elements
        .get('road-lead')
        .textContent.includes(`모두 ${Math.round(serverGw.road.totalKm)}km.`)
    );
    for (const stop of serverGw.road.stops) {
      assert.ok(vmGw.elBody.innerHTML.includes(stop.city.displayName));
      assert.ok(vmGw.elBody.innerHTML.includes(stop.market.name));
    }

    // 앱이 그린 「길 찾기」의 출발과 도착이 길의 순서와 같다
    const gwLegs = [...vmGw.elBody.innerHTML.matchAll(/road-leg-dir" href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(
      gwLegs,
      serverGw.road.stops.slice(1).map((s, k) => buildKakaoDirectionUrl(serverGw.road.stops[k], s))
    );

    // 3) 앱에서 ICS 내려받기 -> 날짜·제목 검증
    const icsBtnTarget = createMockElement('button', { id: 'btn-road-ics' });
    vmGw.elBody.dispatchEvent({
      type: 'click',
      target: icsBtnTarget,
      preventDefault() {},
    });
    assert.equal(vmGw.downloads.length, 1, 'ICS 다운로드 1회 발생');
    const blob = vmGw.blobUrlMap.get(vmGw.downloads[0].href);
    const icsText = blob.parts.join('');
    const icsDates = [...icsText.matchAll(/DTSTART;VALUE=DATE:(\d{8})/g)].map((m) => m[1]);
    assert.deepEqual(
      icsDates,
      serverGw.road.stops.map((s) => s.dateStr.replace(/-/g, ''))
    );

    // 4) 다른 길 선택 (i=1) -> 길 바뀜 + pushState
    if (serverGw.altRoads.length > 0) {
      const alt = serverGw.altRoads[0];
      const altLink = createMockElement('a', {
        classes: ['road-alt-link'],
        dataset: {
          roadFrom: '2027-01-16',
          roadDays: '5',
          roadArea: 'gangwon',
          roadI: String(alt.index),
        },
      });
      vmGw.elBody.dispatchEvent({ type: 'click', target: altLink, preventDefault() {} });
      assert.equal(vmGw.body.dataset.i, String(alt.index));
      assert.ok(vmGw.elBody.innerHTML.includes(alt.road.stops[0].city.displayName));
      assert.ok(vmGw.loc.search.includes(`i=${alt.index}`));
    }

    // 5) 이 길 보내기 3가지 경로: navigator.share / clipboard / text fallback
    let sharedPayload = null;
    const vmShare = runRoadAppInVm(generated, {
      search: '?from=2027-01-16&days=5&area=gangwon&i=0',
      navigatorOverrides: {
        share(p) {
          sharedPayload = p;
          return Promise.resolve();
        },
      },
    });
    vmShare.elBody.dispatchEvent({
      type: 'click',
      target: createMockElement('button', { id: 'btn-road-share' }),
      preventDefault() {},
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(sharedPayload && sharedPayload.url.includes('area=gangwon'));

    let copiedUrl = '';
    const vmClip = runRoadAppInVm(generated, {
      search: '?from=2027-01-16&days=5&area=gangwon&i=0',
      navigatorOverrides: {
        clipboard: {
          writeText(u) {
            copiedUrl = u;
            return Promise.resolve();
          },
        },
      },
    });
    vmClip.elBody.dispatchEvent({
      type: 'click',
      target: createMockElement('button', { id: 'btn-road-share' }),
      preventDefault() {},
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(copiedUrl.includes('from=2027-01-16'));
    assert.ok(vmClip.elActionStatus.textContent.includes('복사했습니다'));

    const vmFallback = runRoadAppInVm(generated, {
      search: '?from=2027-01-16&days=5&area=gangwon&i=0',
      navigatorOverrides: {},
    });
    vmFallback.elBody.dispatchEvent({
      type: 'click',
      target: createMockElement('button', { id: 'btn-road-share' }),
      preventDefault() {},
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(
      vmFallback.elActionStatus.textContent.includes('https://example.com/road/?from=2027-01-16'),
      '공유·복사 실패 시 주소를 글로 보여 줌'
    );

    // 6) 제주 닷새 길 없음 -> 같은 날 더 짧은 길 권유 + 클릭 시 전환
    const vmJeju = runRoadAppInVm(generated, {
      search: '?from=2027-01-16&days=5&area=jeju&i=0',
    });
    assert.ok(
      vmJeju.elBody.innerHTML.includes('1월 16일에 제주에서 떠나는 닷새 길은 찾지 못했습니다.'),
      '제주 닷새 길 없음 문구'
    );
    const jejuShorter = findMarketRoads(cities, '2027-01-16', 2, { area: 'jeju', limit: 1 });
    if (jejuShorter.length > 0) {
      assert.ok(vmJeju.elBody.innerHTML.includes('같은 날 이틀 길 보기'), '같은 날 이틀 길 권유');
      const sugLink = createMockElement('a', {
        classes: ['road-suggest-link'],
        dataset: { roadFrom: '2027-01-16', roadDays: '2', roadArea: 'jeju', roadI: '0' },
      });
      vmJeju.elBody.dispatchEvent({ type: 'click', target: sugLink, preventDefault() {} });
      assert.equal(vmJeju.body.dataset.days, '2');
      assert.ok(vmJeju.elBody.innerHTML.includes(jejuShorter[0].stops[0].city.displayName));
    }

    // 7) 31일(2026-12-31) 및 설 연휴(2027-02-06) 길 없음 안내 + 14일 안 첫날 권유
    const vmDec31 = runRoadAppInVm(generated, {
      search: '?from=2026-12-31&days=5&area=all&i=0',
    });
    assert.ok(
      vmDec31.elBody.innerHTML.includes('12월 31일에 전국에서 떠나는 닷새 길은 찾지 못했습니다.')
    );
    assert.ok(vmDec31.elBody.innerHTML.includes('12월 31일(31일)'));
    assert.ok(vmDec31.elBody.innerHTML.includes('1월 1일'));

    const vmSeol = runRoadAppInVm(generated, {
      search: '?from=2027-02-06&days=5&area=all&i=0',
    });
    assert.ok(
      vmSeol.elBody.innerHTML.includes('2월 6일에 전국에서 떠나는 닷새 길은 찾지 못했습니다.')
    );
    assert.ok(vmSeol.elBody.innerHTML.includes('설 연휴'));
    assert.ok(vmSeol.elBody.innerHTML.includes('2월 9일'));

    // 8) 잘못된 주소 값 -> 기본값 복구
    const vmBad = runRoadAppInVm(generated, {
      search: '?from=2027-99-99&days=99&area=mars&i=-5',
    });
    assert.equal(vmBad.body.dataset.from, serverDefault.from);
    assert.equal(Number(vmBad.body.dataset.days), serverDefault.days);
    assert.equal(vmBad.body.dataset.area, 'all');
    assert.equal(vmBad.body.dataset.i, '0');

    const vmBadIdx = runRoadAppInVm(generated, {
      search: '?from=2027-01-16&days=5&area=gangwon&i=99',
    });
    assert.equal(vmBadIdx.body.dataset.i, '0');

    // 9) 날짜 화면 앱에서 날짜 변경 시 길 한 칸 갱신 및 길 없는 날 숨김
    const vmDay = runDayAppInVm(generated, '2026-12-26', { isHome: false });
    vmDay.dateInput.value = '2026-12-31';
    vmDay.dateInput.dispatchEvent({ type: 'change' });
    assert.equal(vmDay.elDayRoadRoute.textContent, DAY_ROAD_EMPTY.routeText, '앱에서 2026-12-31로 옮기면 다른 날 안내');
    assert.equal(vmDay.elDayRoadBox.getAttribute('href'), '/road/');

    vmDay.dateInput.value = '2027-01-02';
    vmDay.dateInput.dispatchEvent({ type: 'change' });
    const jan2Banner = getDayRoadBanner(cities, '2027-01-02');
    assert.ok(jan2Banner, '2027-01-02 길 존재');
    assert.ok(!vmDay.elDayRoadBox.classList.contains('is-hidden'), '2027-01-02 길 한 칸 다시 보임');
    assert.equal(vmDay.elDayRoadTitle.textContent, jan2Banner.headline);
    assert.equal(vmDay.elDayRoadRoute.textContent, jan2Banner.routeText);
    assert.equal(
      vmDay.elDayRoadBox.getAttribute('href'),
      `/road/?from=2027-01-02&days=${jan2Banner.days}`
    );
  });

  test(`[${tag}] BASE_PATH=/abc 링크·글꼴·canonical·sitemap 검증`, () => {
    const generated = generateSiteFiles({
      weekJsonPath,
      todayStr: '2026-12-26',
      basePath: '/abc',
      siteUrl: 'https://example.com',
    });
    const fileKeys = new Set(generated.files.keys());

    const roadHtml = generated.files.get('road/index.html');
    assert.ok(roadHtml.includes('href="/abc/"'));
    assert.ok(roadHtml.includes('action="/abc/road/"'));
    assert.ok(roadHtml.includes('src="/abc/jangnal.js"'));
    assert.ok(roadHtml.includes('src="/abc/data.js"'));
    assert.ok(roadHtml.includes('src="/abc/app.js"'));
    assert.ok(roadHtml.includes('rel="canonical" href="https://example.com/abc/road/"'));
    assert.ok(!/url\((['"]?)\/fonts\//.test(roadHtml), '인라인 CSS 글꼴에 /abc 반영');

    for (const rel of ['road/index.html', 'index.html', 'd/2026-12-26/index.html', 'd/2026-12-31/index.html']) {
      const html = generated.files.get(rel);
      for (const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
        const val = m[1];
        if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('#')) {
          continue;
        }
        assert.ok(val.startsWith('/abc/'), `${rel}: /abc 누락 -> ${val}`);
        const stripped = val.slice('/abc/'.length).split(/[?#]/)[0];
        const key = stripped === '' || stripped.endsWith('/') ? `${stripped}index.html` : stripped;
        assert.ok(fileKeys.has(key), `${rel}: 없는 대상 -> ${val} (key=${key})`);
      }
    }

    const sitemap = generated.files.get('sitemap.xml');
    assert.ok(sitemap.includes('<loc>https://example.com/abc/road/</loc>'));

    // 앱에서도 BASE_PATH=/abc 적용 확인
    const vmAbc = runRoadAppInVm(generated, {
      search: '?from=2027-01-16&days=5&area=gangwon&i=0',
      basePath: '/abc',
    });
    assert.ok(vmAbc.elBody.innerHTML.includes('href="/abc/city/'));
    if (vmAbc.elBody.innerHTML.includes('road-alt-link')) {
      assert.ok(vmAbc.elBody.innerHTML.includes('href="/abc/road/?'));
    }
  });
}

// 1) 오늘 데이터 (30개 질문)
runSuiteForDataset('오늘 자료', path.join(__dirname, 'data/genrank/week.json'));

// 2) 질문을 28개로 줄인 데이터
const trimmed28 = makeTrimmed28WeekJson();
runSuiteForDataset('질문 28개', trimmed28.tmpPath);

// 3) 실제 dist 빌드 산출물 검증 (현재 BUILD_DATE 기준)
test('dist/road/index.html 및 CSS 규칙 검증', () => {
  const distDir = path.join(__dirname, 'dist');
  const roadHtml = fs.readFileSync(path.join(distDir, 'road/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(distDir, 'style.css'), 'utf8');
  assert.ok(roadHtml.includes('id="road-title"'));
  assert.ok(roadHtml.includes('id="road-controls"'));
  assert.ok(roadHtml.includes('id="road-areas-list"'));
  assert.ok(!/gradient\s*\(/i.test(css));
  assert.ok(!/box-shadow\s*:/i.test(css));
  assert.ok(!/999px/.test(css));
  assert.ok(css.includes('.day-road-box'));
  assert.ok(css.includes('.road-days-btn'));
  assert.ok(css.includes('@media (max-width: 360px)'));
});

await Promise.all(pendingAsync);
try {
  fs.rmSync(trimmed28.tmpDir, { recursive: true, force: true });
} catch {
  // ignore cleanup error
}

console.log(`장돌뱅이 길 시험 결과: 통과 ${passed} / 전체 ${passed + failed} (실패 ${failed})`);
if (failed > 0) process.exit(1);

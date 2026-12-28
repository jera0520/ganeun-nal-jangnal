import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as jangnal from './src/jangnal.mjs';
import {
  addDays,
  addressToRegion,
  applyMarketFixes,
  buildCityICS,
  buildDateRange,
  formatCheckDaysNote,
  formatCityICSExcludedNote,
  formatFindingShort,
  formatKoreanWeek,
  formatMarketTalk,
  getCheckDaysBefore,
  getCityICSExcludedCheckDays,
  getDateTone,
  getDayCitiesSummary,
  getLunarDate,
  getMarketStatusOnDate,
  getNextAreaMarketDay,
  getNextMarketDay,
  getRegionAreas,
  getStaleDataMessage,
  getTodayKST,
  normalizeBasePath,
  normalizeSiteUrl,
  parseCycle,
  regionToArea,
} from './src/jangnal.mjs';
import { generateSiteFiles, loadDataset } from './build.mjs';
import { escapeHtml, escapeStyleContent, renderCityPage, renderDayPage, renderQuestionPage } from './src/templates.mjs';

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
  }
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

// 1) 장날 계산 규칙 시험
test('2일+7일 주기 (2, 7, 12, 17, 22, 27)', () => {
  const openDays = [];
  for (let d = 1; d <= 31; d++) {
    const ds = `2027-01-${String(d).padStart(2, '0')}`;
    const res = getMarketStatusOnDate('2일+7일', ds);
    if (res.status === 'open') openDays.push(d);
    else assert.equal(res.status, 'closed', `2027-01-${d} should be closed`);
  }
  assert.deepEqual(openDays, [2, 7, 12, 17, 22, 27]);
});

test('5일+10일 주기 (5, 10, 15, 20, 25, 30)', () => {
  const openDays = [];
  for (let d = 1; d <= 31; d++) {
    const ds = `2027-01-${String(d).padStart(2, '0')}`;
    const res = getMarketStatusOnDate('5일+10일', ds);
    if (res.status === 'open') openDays.push(d);
    else assert.equal(res.status, 'closed', `2027-01-${d} should be closed`);
  }
  assert.deepEqual(openDays, [5, 10, 15, 20, 25, 30]);
});

test('1일+6일 주기 (1, 6, 11, 16, 21, 26 + 31일 확인 필요)', () => {
  const openDays = [];
  for (let d = 1; d <= 30; d++) {
    const ds = `2027-01-${String(d).padStart(2, '0')}`;
    const res = getMarketStatusOnDate('1일+6일', ds);
    if (res.status === 'open') openDays.push(d);
    else assert.equal(res.status, 'closed', `2027-01-${d} should be closed`);
  }
  assert.deepEqual(openDays, [1, 6, 11, 16, 21, 26]);

  const d31Jan = getMarketStatusOnDate('1일+6일', '2027-01-31');
  assert.equal(d31Jan.status, 'needs_check');
  assert.equal(d31Jan.reason, '31일');

  const d31Dec = getMarketStatusOnDate('1일+6일', '2026-12-31');
  assert.equal(d31Dec.status, 'needs_check');
  assert.equal(d31Dec.reason, '31일');
});

test('4일 단일 주기 (4, 14, 24)', () => {
  const openDays = [];
  for (let d = 1; d <= 31; d++) {
    const ds = `2027-01-${String(d).padStart(2, '0')}`;
    const res = getMarketStatusOnDate('4일', ds);
    if (res.status === 'open') openDays.push(d);
    else assert.equal(res.status, 'closed');
  }
  assert.deepEqual(openDays, [4, 14, 24]);
});

test('2일+4일+7일+9일 복합 주기', () => {
  const openDays = [];
  for (let d = 1; d <= 31; d++) {
    const ds = `2027-01-${String(d).padStart(2, '0')}`;
    const res = getMarketStatusOnDate('2일+4일+7일+9일', ds);
    if (res.status === 'open') openDays.push(d);
    else assert.equal(res.status, 'closed');
  }
  assert.deepEqual(openDays, [2, 4, 7, 9, 12, 14, 17, 19, 22, 24, 27, 29]);
});

test('매일 주기 제외', () => {
  assert.equal(parseCycle('매일'), null);
  assert.equal(getMarketStatusOnDate('매일', '2026-12-25').status, 'excluded');
});

test('설날 2027-02-07과 앞뒤 하루(02-06, 02-08) 확인 필요', () => {
  const feb6 = getMarketStatusOnDate('1일+6일', '2027-02-06');
  assert.equal(feb6.status, 'needs_check');
  assert.equal(feb6.reason, '설 연휴');

  const feb7 = getMarketStatusOnDate('2일+7일', '2027-02-07');
  assert.equal(feb7.status, 'needs_check');
  assert.equal(feb7.reason, '설 연휴');

  const feb7Multi = getMarketStatusOnDate('2일+4일+7일+9일', '2027-02-07');
  assert.equal(feb7Multi.status, 'needs_check');

  const feb8 = getMarketStatusOnDate('3일+8일', '2027-02-08');
  assert.equal(feb8.status, 'needs_check');
  assert.equal(feb8.reason, '설 연휴');

  assert.equal(getMarketStatusOnDate('5일+10일', '2027-02-07').status, 'closed');
  assert.equal(getMarketStatusOnDate('5일+10일', '2027-02-05').status, 'open');
  assert.equal(getMarketStatusOnDate('4일+9일', '2027-02-09').status, 'open');
});

// 2) 지역 열쇠 규칙 및 matchCityToMarket 제거 검증
test('지역 열쇠 규칙 (addressToRegion) 및 matchCityToMarket 제거', () => {
  assert.equal(typeof jangnal.matchCityToMarket, 'undefined');
  assert.equal(addressToRegion('전남광주통합특별시 광산구 사암로215번길 41'), '광주');
  assert.equal(addressToRegion('전남광주통합특별시 순천시 장평로 60'), '전남 순천시');
  assert.equal(addressToRegion('전남광주통합특별시 구례군 구례읍 5일시장작은길 20'), '전남 구례군');
  assert.equal(addressToRegion('강원특별자치도 고성군 간성읍 수성로 3'), '강원 고성군');
  assert.equal(addressToRegion('경상남도 고성군 고성읍 성내로112번길 75-8'), '경남 고성군');
  assert.equal(addressToRegion('경기도 광주시 경안로 25-1'), '경기 광주시');
  assert.equal(addressToRegion('대구광역시 북구 칠곡중앙대로 123'), '대구');
  assert.equal(addressToRegion('대구광역시 군위군 의흥면 읍내5길 7'), '대구 군위군');
  assert.equal(addressToRegion('울산광역시 중구 태화로 123'), '울산');
  assert.equal(addressToRegion('울산광역시 울주군 언양읍 장터1길 12-1'), '울산 울주군');
  assert.equal(addressToRegion('인천광역시 부평구 부평문화로80번길 6-7'), '인천');
  assert.equal(addressToRegion('인천광역시 강화군 강화읍 중앙로 17-9'), '인천 강화군');
  assert.equal(addressToRegion('제주특별자치도 제주시 관덕로8길 25'), '제주 제주시');
});

// 3) 실제 자료 로드 및 필수 매칭 시험 ①~⑥
// dataset·distDir: 지금 자료(매주 바뀜). 숫자 일치와 하한만 본다.
// fixed·fixedDist: 2026-12-20 주 고정 견본. 특정 지역·장소·장이 있어야 하는 시험은 이것으로 본다.
const dataset = loadDataset();
const FIXED_WEEK = path.join(__dirname, 'test-fixtures', 'week_2026-12-20.json');
const fixed = loadDataset({ weekJsonPath: FIXED_WEEK });
const byRegion = new Map(fixed.cities.map((c) => [c.region, c]));
const fixedDist = fs.mkdtempSync(path.join(os.tmpdir(), 'jangnal-test-'));
process.on('exit', () => fs.rmSync(fixedDist, { recursive: true, force: true }));
for (const [rel, content] of generateSiteFiles({ weekJsonPath: FIXED_WEEK }).files) {
  const p = path.join(fixedDist, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

test('CSV 파싱: 전체 1403줄, 매일 1024 제외, 정기시장 379곳', () => {
  assert.equal(dataset.csvStats.totalRows, 1403);
  assert.equal(dataset.csvStats.dailyCount, 1024);
  assert.equal(dataset.csvStats.periodicCount, 379);
  assert.equal(dataset.csvStats.skippedRows, 0);
  assert.equal(dataset.dataDate, '2026-11-09');
});

test('① 지역 광주에 경안시장이 없고 송정5일시장이 있다', () => {
  const gwangju = byRegion.get('광주');
  assert.ok(gwangju, '지역 광주가 있어야 함');
  const names = gwangju.markets.map((m) => m.name);
  assert.ok(!names.some((n) => n.includes('경안시장')), '광주에 경안시장이 없어야 함');
  assert.ok(names.includes('송정5일시장'), '광주에 송정5일시장이 있어야 함');

  const html = fs.readFileSync(
    path.join(fixedDist, 'city', gwangju.slug, 'index.html'),
    'utf8'
  );
  assert.ok(!html.includes('경안시장'));
  assert.ok(html.includes('송정5일시장'));
});

test('② 강원 고성군에는 간성·거진, 고성시장(경남)은 없다', () => {
  const goseong = byRegion.get('강원 고성군');
  assert.ok(goseong, '지역 강원 고성군이 있어야 함');
  const names = goseong.markets.map((m) => m.name);
  assert.ok(names.some((n) => n.includes('간성')), '간성 시장이 있어야 함');
  assert.ok(names.some((n) => n.includes('거진')), '거진 시장이 있어야 함');
  assert.ok(!names.some((n) => n === '고성시장'), '경남 고성시장이 없어야 함');
  assert.ok(
    goseong.markets.every((m) => m.address.startsWith('강원')),
    '강원 고성군 시장은 모두 강원 주소여야 함'
  );

  const html = fs.readFileSync(
    path.join(fixedDist, 'city', goseong.slug, 'index.html'),
    'utf8'
  );
  assert.ok(html.includes('고성 (강원)'));
  assert.ok(html.includes('간성'));
  assert.ok(html.includes('거진'));
  assert.ok(!html.includes('경상남도 고성군'));
});

test('③ 울산 울주군과 울산이 나뉜다', () => {
  const ulsan = byRegion.get('울산');
  const ulju = byRegion.get('울산 울주군');
  assert.ok(ulsan && ulju, '울산과 울산 울주군이 모두 있어야 함');
  assert.notEqual(ulsan.slug, ulju.slug);
  const ulsanNames = new Set(ulsan.markets.map((m) => m.name));
  const uljuNames = new Set(ulju.markets.map((m) => m.name));
  assert.ok(ulsanNames.size > 0 && uljuNames.size > 0);
  for (const n of uljuNames) {
    assert.ok(!ulsanNames.has(n), `울주군 시장(${n})이 울산에 섞이면 안 됨`);
  }
  assert.ok(fs.existsSync(path.join(fixedDist, 'city', ulsan.slug, 'index.html')));
  assert.ok(fs.existsSync(path.join(fixedDist, 'city', ulju.slug, 'index.html')));
});

test('④ 대구에 군위군 시장이 없다', () => {
  const daegu = byRegion.get('대구');
  assert.ok(daegu, '지역 대구가 있어야 함');
  const names = daegu.markets.map((m) => m.name);
  assert.ok(!names.includes('의흥시장'), '대구에 군위군 의흥시장이 없어야 함');
  assert.ok(!names.includes('군위전통시장'), '대구에 군위전통시장이 없어야 함');
  assert.ok(
    daegu.markets.every((m) => !m.address.includes('군위군')),
    '대구 시장 주소에 군위군이 없어야 함'
  );
  assert.equal(daegu.markets.length, 5);
});

test('⑤ 장날 있는 지역·없는 지역 수 (견본은 정확히, 지금 자료는 하한만)', () => {
  const count = (cities, has) => cities.filter((c) => c.markets.length > 0 === has).length;
  assert.equal(count(fixed.cities, true), 67);
  assert.equal(count(fixed.cities, false), 9);
  assert.ok(count(dataset.cities, true) >= 30, `장날 있는 지역이 ${count(dataset.cities, true)}곳뿐`);
});

test('⑥ 2027-01-02~01-30 모든 날에 장이 서는 지역이 있다 (견본 15곳, 지금 자료 8곳 이상)', () => {
  for (let d = 2; d <= 30; d++) {
    const ds = `2027-01-${String(d).padStart(2, '0')}`;
    const summary = getDayCitiesSummary(dataset.cities, ds);
    assert.ok(
      summary.openCities.length >= 8,
      `${ds} 장이 서는 지역이 ${summary.openCities.length}곳으로 8곳 미만`
    );
    assert.ok(getDayCitiesSummary(fixed.cities, ds).openCities.length >= 15, `${ds} 견본 15곳 미만`);
    const p = path.join(distDir, 'd', ds, 'index.html');
    if (fs.existsSync(p)) {
      const html = fs.readFileSync(p, 'utf8');
      assert.ok(
        html.includes(`이날 장이 서는 여행지 ${summary.openCities.length}곳`),
        `${ds} HTML 제목 개수 불일치`
      );
    }
  }
});

// 4) 음력(dangi) 및 요일/공휴일 색 구분 시험
test('Node Intl dangi 음력 및 요일/공휴일 톤 계산', () => {
  assert.equal(getLunarDate('2026-12-25').label, '음력 11월 17일');
  assert.equal(getLunarDate('2027-02-07').label, '음력 1월 1일');
  assert.equal(getDateTone('2026-12-25'), 'holiday');
  assert.equal(getDateTone('2026-12-26'), 'saturday');
  assert.equal(getDateTone('2026-12-27'), 'holiday');
  assert.equal(getDateTone('2026-12-28'), 'weekday');
  assert.equal(getDateTone('2027-01-01'), 'holiday');
  assert.equal(getDateTone('2027-02-07'), 'holiday');
});

// 5) _note 조건부 표시 시험
test('_note 유무에 따른 시안 문구 조건부 출력', () => {
  const common = {
    dateStr: '2026-12-25',
    cities: dataset.cities,
    modelsCount: dataset.modelsCount,
    weekStart: dataset.weekStart,
    sourceUrl: dataset.sourceUrl,
    dataDate: dataset.dataDate,
    basePath: '',
    siteUrl: 'http://localhost:8080',
    startDate: '2026-12-25',
    endDate: '2027-02-22',
  };
  const withNote = renderDayPage({ ...common, hasDraftNote: true });
  const withoutNote = renderDayPage({ ...common, hasDraftNote: false });
  assert.ok(withNote.includes('시안. 추천 자료는 공개 화면 한 쪽을 옮긴 값'));
  assert.ok(!withoutNote.includes('시안. 추천 자료는 공개 화면 한 쪽을 옮긴 값'));
});

// 6) dist/ 산출물 구조·내용 시험
const todayStr = process.env.BUILD_DATE || getTodayKST();
const siteUrl = normalizeSiteUrl(process.env.SITE_URL || 'http://localhost:8080');
const basePath = normalizeBasePath(process.env.BASE_PATH || '');
const origin = `${siteUrl}${basePath}`;
const expectedRange = buildDateRange(todayStr, {
  pastDays: 30,
  futureDays: 60,
  minDate: '2026-12-25',
});

// 특정 날짜(2027-01-02, 2027-01-31, 2027-02-07 등)나 개장 첫 화면을 검사하기 위한 메모리 고정판
const PINNED_TODAY = '2026-12-26';
const pinnedSite = generateSiteFiles({
  todayStr: PINNED_TODAY,
  minDate: '2026-12-25',
  basePath: '',
  siteUrl: 'http://localhost:8080',
});

test('dist/index.html 필수 요소, 더 보기, 출처, 발견 링크, 권역 필터(무JS 숨김) 확인', () => {
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const todaySummary = getDayCitiesSummary(dataset.cities, todayStr);
  const todayTotalCount = todaySummary.openCities.length + todaySummary.checkCities.length;
  assert.ok(html.includes('이날 장이 서는 여행지') || html.includes('이날 장날 확인이 필요한 여행지'));
  assert.ok(html.includes('출처: GenRank.com'));
  assert.ok(html.includes(`${formatKoreanWeek(dataset.weekStart)}에 물은 답`));
  assert.ok(html.includes(`GenRank.com, ${formatKoreanWeek(dataset.weekStart)}`));
  assert.ok(html.includes('장날: 전국전통시장표준데이터(2026-11-09)'));
  assert.ok(!html.includes('시안. 추천 자료는 공개 화면 한 쪽을 옮긴 값'));
  assert.ok(html.includes('음력 '));
  assert.ok(html.includes('전날'));
  assert.ok(html.includes('다음 날'));
  assert.ok(html.includes('type="date"'));
  assert.ok(html.includes('rel="canonical"'));
  assert.ok(html.includes('property="og:image"'));
  // 첫 화면을 보냈을 때 뜨는 그림은 「AI가 한 번도 말하지 않은 고장」
  assert.ok(html.includes('/og/silence.png'));
  assert.ok(html.includes(`AI ${dataset.modelsCount}곳 중 `));
  assert.ok(html.includes('AI 추천: '));
  if (todayTotalCount > 10) {
    assert.ok(html.includes('more-cities-fold'), '10곳 초과 시 더 보기 details가 있어야 함');
  }
  assert.ok(
    pinnedSite.files.get('index.html').includes('more-cities-fold'),
    '고정판(2026-12-26) 첫 화면에는 10곳 초과 더 보기 details가 있어야 함'
  );
  if (dataset.silence && dataset.silence.silentCount > 0) {
    assert.ok(html.includes('href="#silence-finding"'), '첫 화면에 #silence-finding 링크가 있어야 함');
    const daySample = fs.readFileSync(path.join(distDir, 'd', todayStr, 'index.html'), 'utf8');
    assert.ok(daySample.includes('href="#market-talk"'), '날짜 화면 상단 발견 링크가 #market-talk를 가리켜야 함');
  } else {
    assert.ok(html.includes('href="#market-talk"'), '상단 발견 링크가 #market-talk를 가리켜야 함');
  }
  assert.ok(html.includes('id="market-talk"'), '하단 발견 문단에 id="market-talk"가 있어야 함');
  assert.ok(html.includes('class="area-filter is-hidden"'), 'JS 없을 때 권역 단추 줄이 숨겨져야 함');
  assert.ok(html.includes('aria-pressed="true"'));
  assert.ok(!html.includes('noindex'));
});

test('⑦ 축제 장소가 날짜 화면에 꼬리말 없이 나오지 않는다', () => {
  const festivalNames = new Set();
  const nonFestivalRegionsFestivals = new Set();
  for (const c of fixed.cities) {
    const hasNonFest = c.places.some((p) => p.kind !== '축제');
    for (const p of c.places) {
      if (p.kind === '축제') {
        festivalNames.add(p.name);
        if (hasNonFest) nonFestivalRegionsFestivals.add(p.name);
      }
    }
  }
  assert.ok(festivalNames.size > 0);

  const dayFiles = [
    path.join(fixedDist, 'index.html'),
    ...expectedRange.dates.map((ds) => path.join(fixedDist, 'd', ds, 'index.html')),
  ];

  let checkedLines = 0;
  let sawFestivalOnlyLine = false;

  for (const filePath of dayFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    const matches = html.matchAll(/<span class="city-places">([^<]+)<\/span>/g);
    for (const m of matches) {
      checkedLines++;
      const text = m[1];
      for (const fest of festivalNames) {
        if (text.includes(fest)) {
          assert.ok(
            text.includes('(축제 기간 확인)'),
            `${path.basename(path.dirname(filePath))}: 축제 "${fest}"가 꼬리말 없이 출력됨 -> ${text}`
          );
          assert.ok(
            !nonFestivalRegionsFestivals.has(fest),
            `비축제 장소가 있는 지역의 축제 "${fest}"가 날짜 화면에 출력됨 -> ${text}`
          );
          sawFestivalOnlyLine = true;
        }
      }
    }
  }
  assert.ok(checkedLines > 100);
  assert.ok(sawFestivalOnlyLine, '축제 전용 지역(예: 화천 산천어축제)이 꼬리말과 함께 나와야 함');
});

test('dist/d/<YYYY-MM-DD>/index.html 30일 전(2026-12-25 이후)~60일 뒤 생성, 고유 title/description, 정적 앞뒤 링크', () => {
  const { dates, startDate, endDate } = expectedRange;
  assert.ok(startDate >= '2026-12-25', `2026-12-25 이전 날짜가 생성됨: ${startDate}`);
  assert.equal(endDate, addDays(todayStr, 60));

  const actualDirs = fs.readdirSync(path.join(distDir, 'd')).sort();
  assert.deepEqual(actualDirs, dates, 'dist/d/ 날짜 폴더 목록이 예상 범위와 달라야 하지 않음');
  assert.ok(
    actualDirs.every((d) => d >= '2026-12-25'),
    '2026-12-25 이전 날짜 쪽이 존재함'
  );

  const titles = new Set();
  const descs = new Set();
  for (let i = 0; i < dates.length; i++) {
    const ds = dates[i];
    const p = path.join(distDir, 'd', ds, 'index.html');
    assert.ok(fs.existsSync(p), `Missing day page: ${p}`);
    const html = fs.readFileSync(p, 'utf8');
    const tm = /<title>([^<]+)<\/title>/.exec(html);
    const dm = /<meta name="description" content="([^"]+)">/.exec(html);
    assert.ok(tm && tm[1].length > 5, `Missing title on ${ds}`);
    assert.ok(dm && dm[1].length > 10, `Missing description on ${ds}`);
    assert.ok(!titles.has(tm[1]), `Duplicate title: ${tm[1]}`);
    assert.ok(!descs.has(dm[1]), `Duplicate description: ${dm[1]}`);
    titles.add(tm[1]);
    descs.add(dm[1]);

    assert.ok(html.includes(`rel="canonical" href="${origin}/d/${ds}/"`));
    assert.ok(html.includes('href="#market-talk"'), `${ds} 상단 발견 링크 누락`);
    assert.ok(html.includes('id="market-talk"'), `${ds} 하단 발견 문단 누락`);

    if (i > 0) {
      const prevDs = dates[i - 1];
      assert.ok(
        html.includes(`href="${basePath}/d/${prevDs}/"`),
        `${ds} missing static prev link`
      );
    }
    if (i < dates.length - 1) {
      const nextDs = dates[i + 1];
      assert.ok(
        html.includes(`href="${basePath}/d/${nextDs}/"`),
        `${ds} missing static next link`
      );
    }
  }
  assert.equal(titles.size, dates.length);
  assert.equal(descs.size, dates.length);

  for (const checkDate of ['2026-12-31', '2027-01-31', '2027-02-06', '2027-02-07', '2027-02-08', '2027-09-14']) {
    const p = path.join(distDir, 'd', checkDate, 'index.html');
    if (fs.existsSync(p)) {
      const html = fs.readFileSync(p, 'utf8');
      assert.ok(html.includes('확인 필요'), `${checkDate} page must display 확인 필요`);
    }
  }
});

test('dist/city/<slug>/index.html 지역마다 생성, ASCII slug, 추천장소·질문·축제·가까운 장날 검증', () => {
  const titles = new Set();
  const slugs = new Set();

  for (const city of dataset.cities) {
    assert.match(city.slug, /^[a-z0-9-]+$/, `비ASCII/잘못된 slug: ${city.slug}`);
    assert.ok(!slugs.has(city.slug), `중복 slug: ${city.slug}`);
    slugs.add(city.slug);

    const p = path.join(distDir, 'city', city.slug, 'index.html');
    assert.ok(fs.existsSync(p), `Missing city page: ${city.slug}`);
    const html = fs.readFileSync(p, 'utf8');

    const tm = /<title>([^<]+)<\/title>/.exec(html);
    assert.ok(tm && !titles.has(tm[1]), `Duplicate/missing city title: ${city.region}`);
    titles.add(tm[1]);

    assert.ok(html.includes(`rel="canonical" href="${origin}/city/${city.slug}/"`));
    assert.ok(html.includes(`${formatKoreanWeek(dataset.weekStart)} 측정`));
    assert.ok(html.includes('어떤 질문에서 나왔나'));
    assert.ok(html.includes('https://www.genrank.com/ko-kr/q/'));
    assert.ok(html.includes('https://www.genrank.com/ko-kr/e/'));
    assert.ok(!html.includes('길찾기'), `${city.region}에 '길찾기' 문구가 남아 있으면 안 됨`);

    // 질문 링크 최대 5개 확인
    const qMatches = html.match(/class="question-link"/g) || [];
    assert.ok(qMatches.length >= 1 && qMatches.length <= 5, `${city.region} 질문 수: ${qMatches.length}`);

    const hasFest = city.places.some((pl) => pl.kind === '축제');
    const hasNonFest = city.places.some((pl) => pl.kind !== '축제');
    if (hasNonFest) {
      assert.ok(html.includes('AI가 여기서 추천한 곳'), `${city.region} 추천 곳 누락`);
    }
    if (hasFest) {
      assert.ok(html.includes('기간은 공식 안내에서 확인하세요'), `${city.region} 축제 안내 누락`);
    }

    const bodyHtml = html.slice(html.indexOf('<body'));
    if (city.markets.length === 0) {
      assert.ok(
        bodyHtml.includes('이 자료에는 장날이 없음'),
        `${city.region} must state 이 자료에는 장날이 없음`
      );
      if (city.center) {
        assert.ok(bodyHtml.includes('가까운 장날 여행지'), `${city.region} 가까운 장날 여행지 누락`);
        assert.ok(bodyHtml.includes('시장 위치로 잰 직선 거리'), `${city.region} 직선 거리 안내 누락`);
        const nearbyMatches = bodyHtml.match(/class="nearby-link"/g) || [];
        assert.equal(nearbyMatches.length, 3, `${city.region} 가까운 장날 여행지는 3곳이어야 함`);
      } else {
        assert.ok(
          !bodyHtml.includes('가까운 장날 여행지'),
          `${city.region}은 좌표가 없으므로 가까운 장날 여행지 칸을 만들지 않아야 함`
        );
      }
    } else {
      assert.ok(html.includes('다음 장날'), `${city.region} missing 다음 장날`);
      assert.ok(html.includes('장날을 달력에 넣기'), `${city.region} missing ICS button`);
      assert.ok(
        city.markets.every((m) => html.includes(escapeHtml(jangnal.buildMapUrl(city.region, m)))),
        `${city.region} missing map link`
      );
      assert.ok(html.includes('지도에서 보기'), `${city.region} missing 지도에서 보기 link`);
      const stripCells = html.match(/class="strip-cell/g) || [];
      assert.equal(stripCells.length, 10, `${city.region} must have 10 strip cells`);
    }
  }
});

test('⑧ BASE_PATH=/x로 만들었을 때 /x 없이 시작하는 내부 링크가 0개', () => {
  const generated = generateSiteFiles({
    todayStr,
    basePath: '/x',
    siteUrl: 'https://example.com',
  });

  const badLinks = [];
  for (const [relPath, content] of generated.files.entries()) {
    if (relPath.endsWith('.html')) {
      for (const m of content.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
        const val = m[1];
        if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('#')) {
          continue;
        }
        if (!val.startsWith('/x/')) {
          badLinks.push(`${relPath}: ${val}`);
        }
      }
      assert.ok(
        content.includes('href="https://example.com/x/'),
        `${relPath} canonical missing /x`
      );
      assert.ok(
        content.includes('content="https://example.com/x/og/'),
        `${relPath} og:image missing /x`
      );
    } else if (relPath === 'style.css') {
      for (const m of content.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)) {
        const val = m[2];
        if (!val.startsWith('/x/')) {
          badLinks.push(`${relPath}: ${val}`);
        }
      }
    }
  }

  assert.equal(badLinks.length, 0, `/x 없는 내부 링크 발견: ${badLinks.slice(0, 5).join(', ')}`);
  assert.ok(generated.files.get('sitemap.xml').includes('<loc>https://example.com/x/</loc>'));
  assert.ok(
    generated.files.get('robots.txt').includes('Sitemap: https://example.com/x/sitemap.xml')
  );
});

test('⑨ dist 안에 grk_와 response_text가 0개', () => {
  const allFiles = walkFiles(distDir);
  assert.ok(allFiles.length > 100);
  const grkToken = 'grk' + '_';
  const respToken = 'response' + '_text';
  const hits = [];

  for (const f of allFiles) {
    if (/\.(woff2?|png|jpg|jpeg|webp|ico)$/i.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    if (text.includes(grkToken)) hits.push(`${f}: ${grkToken}`);
    if (text.includes(respToken)) hits.push(`${f}: ${respToken}`);
  }
  assert.equal(hits.length, 0, `민감 문자열 발견: ${hits.join(', ')}`);
});

test('⑩ market_talk 문장의 숫자가 week.json과 같다 (+ 발견 링크·0개/여러 개 단위 시험)', () => {
  const week = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'data/genrank/week.json'), 'utf8')
  );
  const modelsCount = week.models.length;
  const questionsCount = week.questions.length;
  const totalAnswers = week.market_talk.market_answers + week.market_talk.other_answers;
  const totalSays = week.market_talk.market_says + week.market_talk.other_says;

  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const m = /<p class="market-talk-note" id="market-talk">([\s\S]*?)<\/p>/.exec(html);
  assert.ok(m, 'dist/index.html에 market-talk-note 문단이 있어야 함');
  const rawParagraph = m[1];
  const plainText = rawParagraph.replace(/<[^>]+>/g, '').trim();

  assert.ok(plainText.includes(`AI ${modelsCount}곳에`));
  assert.ok(plainText.includes(`질문 ${questionsCount}개를`));
  assert.ok(plainText.includes(`답 ${totalAnswers}개 가운데`));
  assert.ok(plainText.includes(`알려 준 답은 ${totalSays}개`));
  assert.ok(
    rawParagraph.includes(
      `https://www.genrank.com/ko-kr/q/${week.market_talk.market_question}`
    ),
    '하단 문단에 전통시장 질문 링크가 있어야 함'
  );

  const expectedShort = formatFindingShort({ marketTalk: week.market_talk });
  if (dataset.silence && dataset.silence.silentCount > 0) {
    const dayHtml = fs.readFileSync(path.join(distDir, 'd', todayStr, 'index.html'), 'utf8');
    assert.ok(dayHtml.includes(expectedShort), '날짜 화면에 상단 한 줄 발견 문구가 있어야 함');
  } else {
    assert.ok(html.includes(expectedShort), '상단 한 줄 발견 문구가 있어야 함');
  }

  // 고정 견본(2026-12-20 주, 질문 30개)의 정확한 문장 검증
  const fixedIndexHtml = fs.readFileSync(path.join(fixedDist, 'index.html'), 'utf8');
  const fixedMt = /<p class="market-talk-note" id="market-talk">([\s\S]*?)<\/p>/.exec(fixedIndexHtml);
  assert.ok(fixedMt, '고정 견본 index.html에 market-talk-note 문단이 있어야 함');
  const fixedPlainText = fixedMt[1].replace(/<[^>]+>/g, '').trim();
  assert.ok(
    fixedPlainText.includes(
      'AI 6곳에 국내 여행 질문 30개를 물은 답 180개 가운데 장날을 알려 준 답은 2개, 둘 다 전통시장을 물었을 때였습니다. (2026년 12월 20일 주)'
    )
  );
  assert.ok(
    fixedPlainText.includes('가평 잣고을시장과 단양구경시장의 장날이었습니다.')
  );
  assert.equal(
    formatFindingShort({ marketTalk: fixed.marketTalk }),
    'AI 답 180개 중 장날을 알려 준 답은 2개뿐이었습니다.'
  );

  if (dataset.weekStart === '2026-12-20' && questionsCount === 30 && totalAnswers === 180 && totalSays === 2) {
    assert.ok(
      plainText.includes(
        'AI 6곳에 국내 여행 질문 30개를 물은 답 180개 가운데 장날을 알려 준 답은 2개, 둘 다 전통시장을 물었을 때였습니다. (2026년 12월 20일 주)'
      )
    );
    assert.ok(
      plainText.includes('가평 잣고을시장과 단양구경시장의 장날이었습니다.')
    );
    assert.equal(
      expectedShort,
      'AI 답 180개 중 장날을 알려 준 답은 2개뿐이었습니다.'
    );
  }

  // 다른 주(week_start != 2026-12-20)일 때는 가평/단양 문장을 붙이지 않는다
  const otherWeekHtml = renderDayPage({
    dateStr: '2026-12-27',
    cities: dataset.cities,
    modelsCount,
    weekStart: '2026-12-27',
    sourceUrl: dataset.sourceUrl,
    dataDate: dataset.dataDate,
    basePath: '',
    siteUrl: 'http://localhost:8080',
    startDate: '2026-12-25',
    endDate: '2027-02-23',
    marketTalk: week.market_talk,
    marketTalkText: formatMarketTalk({
      modelsCount,
      questionsCount,
      marketTalk: week.market_talk,
      weekStart: '2026-12-27',
    }),
    findingShortText: expectedShort,
  });
  assert.ok(
    !otherWeekHtml.includes('가평 잣고을시장과 단양구경시장의 장날이었습니다.'),
    '2026-12-20이 아닌 주에는 가평/단양 안내를 붙이지 않아야 함'
  );

  // 0개, 1개, 여러 개, 혼합 케이스 문장 검증
  assert.equal(
    formatMarketTalk({
      modelsCount: 6,
      questionsCount: 30,
      marketTalk: { market_answers: 6, market_says: 0, other_answers: 174, other_says: 0 },
      weekStart: '2026-12-20',
    }),
    'AI 6곳에 국내 여행 질문 30개를 물은 답 180개 가운데 장날을 알려 준 답은 0개였습니다. (2026년 12월 20일 주)'
  );
  assert.equal(
    formatMarketTalk({
      modelsCount: 6,
      questionsCount: 30,
      marketTalk: { market_answers: 6, market_says: 4, other_answers: 174, other_says: 0 },
      weekStart: '2026-12-20',
    }),
    'AI 6곳에 국내 여행 질문 30개를 물은 답 180개 가운데 장날을 알려 준 답은 4개, 모두 전통시장을 물었을 때였습니다. (2026년 12월 20일 주)'
  );
  assert.equal(
    formatMarketTalk({
      modelsCount: 6,
      questionsCount: 30,
      marketTalk: { market_answers: 6, market_says: 2, other_answers: 174, other_says: 3 },
      weekStart: '2026-12-20',
    }),
    'AI 6곳에 국내 여행 질문 30개를 물은 답 180개 가운데 장날을 알려 준 답은 5개(전통시장 질문 2개, 다른 질문 3개)였습니다. (2026년 12월 20일 주)'
  );
});

test('ICS 생성 검증 (31일·설 연휴 제외 및 VCALENDAR 형식)', () => {
  const gyeongju = byRegion.get('경북 경주시');
  const ics = buildCityICS(gyeongju, '2027-01-30', 12);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270130'));
  assert.ok(!ics.includes('DTSTART;VALUE=DATE:20270131'), '31일은 ICS 확정 장날에서 제외');
  assert.ok(!ics.includes('DTSTART;VALUE=DATE:20270206'), '설 전날은 ICS 확정 장날에서 제외');
  assert.ok(!ics.includes('DTSTART;VALUE=DATE:20270207'), '설날은 ICS 확정 장날에서 제외');
  assert.ok(!ics.includes('DTSTART;VALUE=DATE:20270208'), '설 다음날은 ICS 확정 장날에서 제외');
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270209'));
});

test('sitemap.xml, robots.txt, 404.html 생성 검증', () => {
  const sitemap = fs.readFileSync(path.join(distDir, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.includes(`<loc>${origin}/</loc>`));
  assert.ok(sitemap.includes(`<loc>${origin}/road/</loc>`));
  assert.ok(sitemap.includes(`<loc>${origin}/city/${dataset.cities[0].slug}/</loc>`));
  assert.ok(sitemap.includes(`<loc>${origin}/q/</loc>`));
  assert.ok(sitemap.includes(`<loc>${origin}/q/${dataset.questions[0].slug}/</loc>`));
  const urlCount = (sitemap.match(/<url>/g) || []).length;
  assert.equal(
    urlCount,
    1 +
      1 +
      expectedRange.dates.length +
      dataset.cities.length +
      1 +
      dataset.questions.length +
      (dataset.towns.length > 0 ? 1 + dataset.towns.length : 0)
  );

  const robots = fs.readFileSync(path.join(distDir, 'robots.txt'), 'utf8');
  assert.ok(robots.includes('User-agent: *'));
  assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`));

  const notFound = fs.readFileSync(path.join(distDir, '404.html'), 'utf8');
  assert.ok(notFound.includes('<title>'));
  assert.ok(notFound.includes('rel="canonical"'));
  assert.ok(notFound.includes('property="og:image"'));
  assert.ok(notFound.includes(`href="${basePath}/"`));
  assert.ok(notFound.includes('출처: GenRank.com'));
});

test('CSS 규칙, woff2 참조, 금지 문구, 브라우저 번들 검증', () => {
  const css = fs.readFileSync(path.join(distDir, 'style.css'), 'utf8');
  assert.ok(!/gradient\s*\(/i.test(css), 'CSS must not use gradients');
  assert.ok(!/box-shadow\s*:/i.test(css), 'CSS must not use box-shadow');
  assert.ok(!/999px/.test(css), 'CSS must not use pill buttons');
  assert.ok(css.includes('prefers-reduced-motion'), 'CSS must handle reduced motion');
  assert.ok(css.includes('min-height: 44px'), 'CSS must enforce >=44px tap targets');
  assert.ok(css.includes('/fonts/Hahmlet.woff2'), 'CSS must reference Hahmlet.woff2');
  assert.ok(css.includes('/fonts/JangnalSans-Regular.woff2'));
  assert.ok(css.includes('/fonts/JangnalSans-SemiBold.woff2'));

  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  for (const banned of ['AI 기반', '한눈에', '스마트한', '인사이트']) {
    assert.ok(!indexHtml.includes(banned), `Banned phrase found: ${banned}`);
  }

  // 브라우저용 dist/jangnal.js + dist/data.js VM 로드 시험
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'jangnal.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'data.js'), 'utf8'), ctx);
  assert.equal(typeof ctx.window.Jangnal.getMarketStatusOnDate, 'function');
  assert.equal(typeof ctx.window.Jangnal.formatDayPlacesSummary, 'function');
  assert.equal(ctx.window.__JANGNAL_DATA__.cities.length, dataset.cities.length);
  assert.equal(
    ctx.window.Jangnal.getMarketStatusOnDate('1일+6일', '2027-01-31').status,
    'needs_check'
  );
});

test('README.md 필수 항목 및 API 키 안전성 검증', () => {
  const readme = fs.readFileSync(path.join(__dirname, 'README.md'), 'utf8');
  assert.ok(readme.includes('GET /api/v2/questions/results'));
  assert.ok(readme.includes('GET /api/v2/runs'));
  assert.ok(readme.includes('GENRANK_API_KEY'));
  assert.ok(readme.includes('전국전통시장표준데이터'));
  assert.ok(!readme.includes('grk' + '_'));
});

// 7) 독립 검수 반영 새 시험 ①~⑦ + 단위 시험
test('새 시험 ①: 감포시장이 3·8일에 서고 4·9일에는 안 선다', () => {
  const gyeongju = byRegion.get('경북 경주시');
  assert.ok(gyeongju);
  const gampo = gyeongju.markets.find((m) => m.name === '감포시장');
  assert.ok(gampo, '경주시에 감포시장이 있어야 함');
  assert.equal(gampo.cycle, '3일+8일');
  assert.equal(getMarketStatusOnDate(gampo, '2027-01-03').status, 'open');
  assert.equal(getMarketStatusOnDate(gampo, '2027-01-08').status, 'open');
  assert.equal(getMarketStatusOnDate(gampo, '2027-01-13').status, 'open');
  assert.equal(getMarketStatusOnDate(gampo, '2027-01-04').status, 'closed');
  assert.equal(getMarketStatusOnDate(gampo, '2027-01-09').status, 'closed');

  const gyeongjuHtml = fs.readFileSync(
    path.join(fixedDist, 'city', gyeongju.slug, 'index.html'),
    'utf8'
  );
  assert.ok(gyeongjuHtml.includes('감포시장'));
  assert.ok(gyeongjuHtml.includes('공공데이터와 달라 바로잡음'));
  assert.ok(
    gyeongjuHtml.includes('https://gyeongju.go.kr/tour/page.do?mnu_uid=4826')
  );

  // 생성된 날짜 쪽 중 3·8일(평상시)에는 감포시장이 나오고 4·9일에는 안 나와야 함
  const sample38 = expectedRange.dates.find((d) => {
    const day = Number(d.slice(8, 10));
    return (day % 10 === 3 || day % 10 === 8) && getMarketStatusOnDate(gampo, d).status === 'open';
  });
  const sample49 = expectedRange.dates.find((d) => {
    const day = Number(d.slice(8, 10));
    return day % 10 === 4 || day % 10 === 9;
  });
  assert.ok(sample38 && sample49);
  const html38 = fs.readFileSync(path.join(fixedDist, 'd', sample38, 'index.html'), 'utf8');
  const html49 = fs.readFileSync(path.join(fixedDist, 'd', sample49, 'index.html'), 'utf8');
  assert.ok(html38.includes('감포시장'), `${sample38}에 감포시장이 있어야 함`);
  assert.ok(!html49.includes('감포시장'), `${sample49}에 감포시장이 나오면 안 됨`);
});

test('바로잡기 표: 광탄·남정·완도·부산·여수·영주', () => {
  const slots = (region, name) => byRegion.get(region)?.markets.find((m) => m.name === name)?.slots;
  assert.deepEqual(slots('경기 파주시', '광탄시장'), [5, 10]);
  assert.deepEqual(slots('경북 영덕군', '남정시장'), [2, 7]);
  assert.equal(slots('전남 완도군', '완도남양시장(구 완도종합시장)'), undefined);
  assert.deepEqual(slots('전남 완도군', '완도전통시장'), [5, 10]);
  assert.deepEqual(slots('부산', '구포시장'), [3, 8]);
  assert.deepEqual(slots('전남 여수시', '여수 서시장'), [4, 9]);
  assert.deepEqual(slots('경북 영주시', '풍기인삼시장(풍기장)'), [3, 8]);
  assert.deepEqual(slots('경북 영주시', '영주공설시장(영주장)'), [5, 10]);
  assert.deepEqual(slots('부산', '하단오일상설시장'), [2, 7]);
});

test('새 시험 ②: 구미새마을중앙시장이 서는 날은 확인 필요 (+ market_fixes 오류·add 동작)', () => {
  const gumi = byRegion.get('경북 구미시');
  assert.ok(gumi);
  const saemaeul = gumi.markets.find((m) => m.name === '구미새마을중앙시장');
  assert.ok(saemaeul, '구미시에 구미새마을중앙시장이 있어야 함');

  for (let d = 1; d <= 31; d++) {
    const ds = `2027-01-${String(d).padStart(2, '0')}`;
    const res = getMarketStatusOnDate(saemaeul, ds);
    if (d % 10 === 1 || d % 10 === 6) {
      assert.equal(res.status, 'needs_check', `${ds} 구미새마을중앙시장은 needs_check여야 함`);
      assert.equal(res.reason, '다른 안내에는 상설시장');
    } else {
      assert.equal(res.status, 'closed', `${ds} 구미새마을중앙시장은 closed여야 함`);
    }
  }

  const gumiHtml = fs.readFileSync(
    path.join(fixedDist, 'city', gumi.slug, 'index.html'),
    'utf8'
  );
  assert.ok(gumiHtml.includes('구미새마을중앙시장'));
  assert.ok(gumiHtml.includes('확인 필요'));
  assert.ok(gumiHtml.includes('다른 안내에는 상설시장'));

  const sample16 = expectedRange.dates.find((d) => {
    const day = Number(d.slice(8, 10));
    return day % 10 === 1 || day % 10 === 6;
  });
  assert.ok(sample16);
  const html16 = fs.readFileSync(path.join(fixedDist, 'd', sample16, 'index.html'), 'utf8');
  assert.ok(html16.includes('구미새마을중앙시장'), `${sample16}에 구미새마을중앙시장이 있어야 함`);
  assert.ok(
    html16.includes('구미새마을중앙시장 (확인 필요)') || html16.includes('확인 필요'),
    `${sample16} 구미새마을중앙시장에 확인 필요가 표시되어야 함`
  );

  // 원본에 없는 region+market에 fix/check하면 이름을 찍고 중단
  assert.throws(
    () =>
      applyMarketFixes(
        [],
        {},
        'region,market,action,cycle,address,lat,lon,source,note\n경북 경주시,없는시장,fix,3일+8일,,,,,'
      ),
    /경북 경주시.*없는시장/
  );
  assert.throws(
    () =>
      applyMarketFixes(
        [],
        {},
        'region,market,action,cycle,address,lat,lon,source,note\n경북 영덕군,없는시장2,check,,,,,,'
      ),
    /경북 영덕군.*없는시장2/
  );

  // add는 빈 좌표를 허용하고 새 시장을 추가한다
  const added = applyMarketFixes(
    [],
    {},
    'region,market,action,cycle,address,lat,lon,source,note\n부산,구포시장,add,3일+8일,부산광역시 북구 구포시장2길 7,,,https://example.com,기사 확인'
  );
  assert.equal(added.markets.length, 1);
  assert.equal(added.markets[0].name, '구포시장');
  assert.equal(added.markets[0].lat, null);
  assert.equal(added.markets[0].lon, null);
  assert.equal(added.fixStats.addCount, 1);
});

test('새 시험 ③: 2027-01-05 창원 추천에 벚꽃 장소가 꼬리말 없이 안 나오고 2027-04-05에는 나온다', () => {
  const janSummary = getDayCitiesSummary(fixed.cities, '2027-01-05');
  const janAll = [...janSummary.openCities, ...janSummary.checkCities];
  const janChangwonIdx = janAll.findIndex((item) => item.city.region === '경남 창원시');
  assert.ok(janChangwonIdx >= 0, '2027-01-05에 창원이 있어야 함(마천시장 5일)');
  const janChangwon = janAll[janChangwonIdx];
  assert.equal(janChangwon.isOffSeason, true);
  assert.ok(
    janChangwon.placesSummary.text.includes('(벚꽃철)'),
    `2027-01-05 창원 추천에 (벚꽃철) 꼬리말 필요: ${janChangwon.placesSummary.text}`
  );
  // 같은 묶음(서는 장 / 확인 필요) 안에서 철에 맞는 지역들보다 뒤에 놓여야 함
  const janGroup = janSummary.openCities.includes(janChangwon)
    ? janSummary.openCities
    : janSummary.checkCities;
  const lastInSeasonIdx = janGroup.reduce(
    (acc, item, idx) => (!item.isOffSeason ? idx : acc),
    -1
  );
  assert.ok(
    janGroup.indexOf(janChangwon) > lastInSeasonIdx,
    '2027-01-05 철 지난 창원은 철에 맞는 지역들 뒤로 가야 함'
  );

  const aprSummary = getDayCitiesSummary(fixed.cities, '2027-04-05');
  const aprAll = [...aprSummary.openCities, ...aprSummary.checkCities];
  const aprChangwon = aprAll.find((item) => item.city.region === '경남 창원시');
  assert.ok(aprChangwon, '2027-04-05에 창원이 있어야 함(마천시장 5일)');
  assert.equal(aprChangwon.isOffSeason, false);
  assert.ok(
    aprChangwon.placesSummary.text.includes('경화역') &&
      !aprChangwon.placesSummary.text.includes('(벚꽃철)'),
    `2027-04-05 창원 추천에 벚꽃 장소가 꼬리말 없이 나와야 함: ${aprChangwon.placesSummary.text}`
  );

  // 정적 HTML 출력 확인 (렌더 함수 + dist에 있으면 디스크 파일도 검증)
  const checkRendered = (dateStr, expectTag) => {
    const diskPath = path.join(fixedDist, 'd', dateStr, 'index.html');
    const html = fs.existsSync(diskPath)
      ? fs.readFileSync(diskPath, 'utf8')
      : renderDayPage({
          dateStr,
          cities: fixed.cities,
          modelsCount: fixed.modelsCount,
          weekStart: fixed.weekStart,
          sourceUrl: fixed.sourceUrl,
          dataDate: fixed.dataDate,
          basePath,
          siteUrl,
          startDate: expectedRange.startDate,
          endDate: expectedRange.endDate,
          marketTalk: fixed.marketTalk,
          marketTalkText: fixed.marketTalkText,
          findingShortText: fixed.findingShortText,
        });
    const m = /class="city-row-main" href="[^"]*\/city\/changwon\/"[\s\S]*?<span class="city-places">([^<]+)<\/span>/.exec(
      html
    );
    assert.ok(m, `${dateStr} HTML에서 창원 추천 줄을 찾을 수 없음`);
    if (expectTag) {
      assert.ok(m[1].includes('(벚꽃철)'), `${dateStr} 창원 HTML 꼬리말 누락: ${m[1]}`);
    } else {
      assert.ok(
        m[1].includes('경화역') && !m[1].includes('(벚꽃철)'),
        `${dateStr} 창원 HTML 벚꽃 장소가 꼬리말 없이 나와야 함: ${m[1]}`
      );
    }
  };
  checkRendered('2027-01-05', true);
  checkRendered('2027-04-05', false);
});

test('새 시험 ④: 권역마다 지역이 하나 이상이고 모든 지역이 권역 하나에 들어간다', () => {
  const areas = getRegionAreas().filter((a) => a.id !== 'all');
  const validIds = new Set(areas.map((a) => a.id));
  const counts = new Map(areas.map((a) => [a.id, 0]));

  for (const city of fixed.cities) {
    const areaId = regionToArea(city.region);
    assert.ok(
      validIds.has(areaId),
      `지역 "${city.region}"의 권역(${areaId})이 유효하지 않음`
    );
    assert.equal(city.area, areaId);
    counts.set(areaId, counts.get(areaId) + 1);
  }

  for (const area of areas) {
    assert.ok(
      counts.get(area.id) >= 1,
      `권역 ${area.label}(${area.id})에 속한 지역이 0곳`
    );
  }

  // 권역에 장이 없는 날 다음 장날 탐색 검증 (제주 2026-12-25: 5·10일 서귀포향토오일장은 있으나 2026-12-26은 1·6일)
  const jejuDec26 = getDayCitiesSummary(fixed.cities, '2026-12-26', 'jeju');
  if (jejuDec26.openCities.length === 0 && jejuDec26.checkCities.length === 0) {
    const nextJeju = getNextAreaMarketDay(fixed.cities, 'jeju', '2026-12-26');
    assert.ok(nextJeju && nextJeju.dateStr > '2026-12-26' && nextJeju.cities.length > 0);
  }
});

test('새 시험 ⑤: 날짜 화면 모든 줄에 genrank.com/ko-kr/e/ 링크가 있다', () => {
  const dayFiles = [
    path.join(distDir, 'index.html'),
    ...expectedRange.dates.map((ds) => path.join(distDir, 'd', ds, 'index.html')),
  ];

  let totalRows = 0;
  for (const filePath of dayFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    assert.ok(
      html.includes(`GenRank.com, ${formatKoreanWeek(dataset.weekStart)}`),
      `${filePath} 목록 제목 아래 GenRank 측정 주 링크 누락`
    );
    const items = html.match(/<li class="city-item">[\s\S]*?<\/li>/g) || [];
    for (const block of items) {
      totalRows++;
      assert.ok(
        block.includes('https://www.genrank.com/ko-kr/e/'),
        `${filePath} 줄에 genrank.com/ko-kr/e/ 링크 누락: ${block.slice(0, 120)}`
      );
    }
  }
  assert.ok(totalRows > 100);
});

test('새 시험 ⑥: style.css의 date-stage가 touch-action: pan-y다', () => {
  const css = fs.readFileSync(path.join(distDir, 'style.css'), 'utf8');
  const m = /\.date-stage\s*\{([^}]*)\}/.exec(css);
  assert.ok(m, 'dist/style.css에 .date-stage 규칙이 있어야 함');
  assert.ok(
    /touch-action\s*:\s*pan-y\s*;/.test(m[1]),
    `.date-stage에 touch-action: pan-y가 없음: ${m[1]}`
  );
  assert.ok(
    !/touch-action\s*:\s*none/.test(m[1]),
    '.date-stage에 touch-action: none이 남아 있으면 안 됨'
  );
});

test('새 시험 ⑦: 정적 HTML의 목록 순서와 브라우저 묶음 함수로 만든 순서가 같다', () => {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'jangnal.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'data.js'), 'utf8'), ctx);

  const sampleDates = Array.from(
    new Set([
      todayStr,
      expectedRange.dates[0],
      expectedRange.dates[Math.floor(expectedRange.dates.length / 2)],
      expectedRange.dates[expectedRange.dates.length - 1],
    ])
  );

  for (const ds of sampleDates) {
    const filePath =
      ds === todayStr
        ? path.join(distDir, 'index.html')
        : path.join(distDir, 'd', ds, 'index.html');
    const html = fs.readFileSync(filePath, 'utf8');
    const htmlSlugs = Array.from(
      html.matchAll(/<a class="city-row-main" href="[^"]*\/city\/([a-z0-9-]+)\/">/g),
      (m) => m[1]
    );
    const summary = ctx.window.Jangnal.getDayCitiesSummary(
      ctx.window.__JANGNAL_DATA__.cities,
      ds
    );
    const browserSlugs = [...summary.openCities, ...summary.checkCities].map(
      (item) => item.city.slug
    );
    assert.ok(htmlSlugs.length > 0, `${ds} 정적 HTML 목록이 비어 있음`);
    assert.deepEqual(
      htmlSlugs,
      browserSlugs,
      `${ds} 정적 HTML 목록 순서와 브라우저 묶음 함수 순서가 다름`
    );
  }
});

test('묵은 자료 알림: 측정 주 시작일에서 15일 넘게 지났을 때만 문구 반환', () => {
  assert.equal(getStaleDataMessage('2026-12-20', '2026-12-25'), '');
  assert.equal(getStaleDataMessage('2026-12-20', '2027-01-04'), '');
  assert.equal(
    getStaleDataMessage('2026-12-20', '2027-01-05'),
    '새 주 자료를 아직 받지 못했습니다. 12월 20일 주 답입니다.'
  );
});

test('앞에 보일 이름 세 개에 한쪽이 다른 쪽을 품는 이름이 같이 나오지 않는다', () => {
  assert.deepEqual(
    jangnal
      .pickTopPlaces(['광안리', '부산 해운대해수욕장', '광안리 해수욕장', '해운대', '감천문화마을'].map((name) => ({ name })))
      .map((p) => p.name),
    ['광안리', '부산 해운대해수욕장', '감천문화마을']
  );
});

test('「확인 필요」 장이 한 곳이라도 보이는 날에는 안내가 뜬다', () => {
  let shown = 0;
  for (let i = 0; i < 60; i++) {
    const ds = addDays('2026-12-26', i);
    const summary = getDayCitiesSummary(dataset.cities, ds);
    const items = [...summary.openCities, ...summary.checkCities];
    const hasCheck = items.some((item) => (item.checkMarkets || []).length > 0);
    const notice = jangnal.getDayNotice(ds, summary);
    if (items.some((item) => (item.checkMarkets || []).some((m) => m.forceCheck))) {
      assert.ok(notice, `${ds}에 안내가 있어야 함`);
      shown++;
    }
    if (!hasCheck) assert.equal(notice, '', `${ds}에는 안내가 없어야 함`);
  }
  assert.ok(shown > 0);
});

test('지도 링크: 좌표가 있으면 핀, 없으면 주소 검색. 괄호는 뺀다', () => {
  assert.equal(
    jangnal.buildMapUrl('경남 하동군', { name: '계천공설시장(계천시장)', lat: 34.9, lon: 127.8 }),
    `https://map.kakao.com/link/map/${encodeURIComponent('계천공설시장')},34.9,127.8`
  );
  assert.equal(
    jangnal.buildMapUrl('경북 영주시', { name: '영주공설시장(영주장)', address: '경상북도 영주시 구성로330번길 34-1', lat: null, lon: null }),
    `https://map.kakao.com/link/search/${encodeURIComponent('경상북도 영주시 구성로330번길 34-1')}`
  );
});

test('첫 HTML(일력·여행지·404)에 인라인 CSS·@media·달력에 넣기·세 가지 안내 글이 있다', () => {
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const todayParsed = jangnal.parseDateStr(todayStr);
  const md = `${todayParsed.month}월 ${todayParsed.day}일`;
  const slowMsg = `장날 자료를 받는 중입니다. 아래 목록은 ${md} 것입니다.`;
  const failMsg = `장날 자료를 받지 못했습니다. 아래 목록은 ${md} 것입니다.`;
  const offlineMsg = '인터넷이 끊겼습니다. 받아 둔 장날은 계속 볼 수 있습니다.';
  const todaySummary = getDayCitiesSummary(dataset.cities, todayStr);

  assert.ok(indexHtml.includes('<style>'), 'index.html에 인라인 <style>이 있어야 함');
  assert.ok(!indexHtml.includes('rel="stylesheet"'), 'index.html에 외부 stylesheet 링크가 없어야 함');
  assert.ok(indexHtml.includes('@media (max-width: 390px)'), 'index.html에 휴대폰 @media 규칙이 있어야 함');
  if (todaySummary.openCities.length > 0) {
    assert.ok(indexHtml.includes('달력에 넣기'), '확정 장날이 있는 날 index.html에는 달력에 넣기 단추가 있어야 함');
    assert.ok(indexHtml.includes('city-ics-link'), '확정 장날이 있는 날 index.html에는 city-ics-link가 있어야 함');
  } else {
    assert.ok(!indexHtml.includes('city-ics-link'), '확인 필요뿐인 날 index.html에는 달력 단추가 없어야 함');
    assert.ok(!indexHtml.includes('>달력에 넣기</a>'), '확인 필요뿐인 날 index.html에는 달력에 넣기가 없어야 함');
  }
  assert.ok(
    pinnedSite.files.get('index.html').includes('달력에 넣기'),
    '고정판(2026-12-26) index.html에는 달력에 넣기 단추가 있어야 함'
  );
  assert.ok(indexHtml.includes('role="status"'), 'index.html에 role="status" 칸이 있어야 함');
  assert.ok(indexHtml.includes(slowMsg), 'index.html에 3초 지연 안내 글이 있어야 함');
  assert.ok(indexHtml.includes(failMsg), 'index.html에 받기 실패 안내 글이 있어야 함');
  assert.ok(indexHtml.includes(offlineMsg), 'index.html에 오프라인 안내 글이 있어야 함');
  assert.ok(indexHtml.includes('다시 받기'), 'index.html에 다시 받기 단추가 있어야 함');
  assert.ok(indexHtml.includes('id="day-ics-status" aria-live="polite"'), '달력 저장 aria-live 칸이 있어야 함');

  const cssHead = fs.readFileSync(path.join(distDir, 'style.css'), 'utf8').split('\n').slice(0, 5).join('\n');
  assert.ok(cssHead.includes('Hahmlet') && cssHead.includes('Jangnal Sans') && cssHead.includes('44px'));

  const firstCityHtml = fs.readFileSync(
    path.join(distDir, 'city', dataset.cities[0].slug, 'index.html'),
    'utf8'
  );
  assert.ok(firstCityHtml.includes('<style>') && !firstCityHtml.includes('rel="stylesheet"'));
  assert.ok(firstCityHtml.includes('role="status"'));
  assert.ok(firstCityHtml.includes(slowMsg) && firstCityHtml.includes(failMsg) && firstCityHtml.includes(offlineMsg));

  const notFoundHtml = fs.readFileSync(path.join(distDir, '404.html'), 'utf8');
  assert.ok(notFoundHtml.includes('<style>') && !notFoundHtml.includes('rel="stylesheet"'));

  const escaped = escapeStyleContent('body { content: "</style><script>alert(1)</script>"; }');
  assert.ok(!/<\/style/i.test(escaped), '</style>이 그대로 남아 태그가 깨지면 안 됨');
});

test('하루짜리 .ics에는 VEVENT 날짜가 보고 있는 그날뿐이다', () => {
  const targetDate = '2027-01-02';
  const summary = getDayCitiesSummary(dataset.cities, targetDate);
  assert.ok(summary.openCities.length > 0);
  const sampleCity = summary.openCities[0].city;
  const ics = buildCityICS(sampleCity, targetDate, 1);

  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
  const starts = [...ics.matchAll(/DTSTART;VALUE=DATE:(\d{8})/g)].map((m) => m[1]);
  assert.deepEqual(starts, ['20270102'], '하루짜리 .ics는 그날 VEVENT 하나만 있어야 함');
  const ends = [...ics.matchAll(/DTEND;VALUE=DATE:(\d{8})/g)].map((m) => m[1]);
  assert.deepEqual(ends, ['20270103']);

  const holidayIcs = buildCityICS(sampleCity, '2027-02-07', 1);
  assert.ok(!holidayIcs.includes('BEGIN:VEVENT'), '확인 필요(설날) 하루짜리 .ics는 VEVENT가 없어야 함');
});

test('확인 필요 줄에는 달력에 넣기 단추가 없고 지도만 있다', () => {
  const checkDates = ['2027-01-31', '2027-02-07', '2027-01-02'];
  let openRowCount = 0;
  let checkRowCount = 0;

  function verifyRowActions(html, label) {
    const items = html.match(/<li class="city-item">[\s\S]*?<\/li>/g) || [];
    for (const block of items) {
      if (block.includes('class="city-row is-check"')) {
        checkRowCount++;
        assert.ok(!block.includes('달력에 넣기'), `${label} 확인 필요 줄에 달력에 넣기가 있으면 안 됨`);
        assert.ok(!block.includes('city-ics-link'), `${label} 확인 필요 줄에 city-ics-link가 있으면 안 됨`);
        assert.ok(block.includes('class="city-action-link city-map-link"'), `${label} 확인 필요 줄에 지도 링크가 있어야 함`);
      } else {
        openRowCount++;
        assert.ok(block.includes('class="city-action-link city-ics-link"'), `${label} 개장 줄에 달력 단추가 있어야 함`);
        assert.ok(block.includes('>달력에 넣기</a>'), `${label} 개장 줄에 달력에 넣기 글자가 있어야 함`);
        assert.ok(block.includes('class="city-action-link city-map-link"'), `${label} 개장 줄에 지도 링크가 있어야 함`);
      }
    }
  }

  for (const ds of checkDates) {
    const html = pinnedSite.files.get(`d/${ds}/index.html`);
    assert.ok(html, `고정판에 d/${ds}/index.html이 있어야 함`);
    verifyRowActions(html, `고정판 ${ds}`);
  }
  assert.ok(openRowCount > 0 && checkRowCount > 0, '개장 줄과 확인 필요 줄을 모두 검사해야 함');

  // 오늘 dist/index.html도 같은 규칙을 지켜야 함
  verifyRowActions(fs.readFileSync(path.join(distDir, 'index.html'), 'utf8'), `dist ${todayStr}`);
});

test('서버 줄과 앱(app.js) 줄의 모양이 같고, 달력 내려받기·네트워크 안내가 동작한다', () => {
  function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (x, force) => {
        if (force === undefined) {
          if (set.has(x)) set.delete(x);
          else set.add(x);
        } else if (force) set.add(x);
        else set.delete(x);
      },
      contains: (x) => set.has(x),
    };
  }
  function makeEl(id, initialClasses = []) {
    const listeners = {};
    const attrs = {};
    const el = {
      id,
      innerHTML: '',
      textContent: '',
      value: '',
      dataset: {},
      style: {},
      classList: makeClassList(initialClasses),
      setAttribute: (k, v) => {
        attrs[k] = String(v);
      },
      removeAttribute: (k) => {
        delete attrs[k];
      },
      getAttribute: (k) => attrs[k] || null,
      addEventListener: (t, fn) => {
        (listeners[t] = listeners[t] || []).push(fn);
      },
      dispatch: (t, ev = {}) => {
        for (const fn of listeners[t] || []) fn(ev);
      },
      querySelectorAll: () => [],
      closest: () => null,
    };
    return el;
  }

  // 1) 네트워크 안내 인라인 스크립트 동작 검증 (지연 3초 / 실패 / 오프라인·온라인)
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const inlineScriptMatch = /<script>([\s\S]*?)<\/script>/.exec(indexHtml);
  assert.ok(inlineScriptMatch, '첫 HTML에 인라인 네트워크 안내 스크립트가 있어야 함');
  const netScript = inlineScriptMatch[1];

  function runNetScenario() {
    const netBox = makeEl('net-status', ['net-status', 'is-hidden']);
    const netTxt = makeEl('net-status-text');
    const netBtn = makeEl('net-retry-btn', ['net-retry-btn', 'is-hidden']);
    const winListeners = {};
    const docListeners = {};
    const timers = new Map();
    let nextTimer = 1;
    let reloaded = false;
    const win = {
      location: { reload: () => { reloaded = true; } },
      navigator: { onLine: true },
      setTimeout: (fn, ms) => {
        const id = nextTimer++;
        timers.set(id, { fn, ms });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
      addEventListener: (t, fn) => {
        (winListeners[t] = winListeners[t] || []).push(fn);
      },
    };
    const ctx = {
      window: win,
      navigator: win.navigator,
      document: {
        getElementById: (id) =>
          id === 'net-status' ? netBox : id === 'net-status-text' ? netTxt : id === 'net-retry-btn' ? netBtn : null,
        addEventListener: (t, fn) => {
          (docListeners[t] = docListeners[t] || []).push(fn);
        },
      },
    };
    vm.createContext(ctx);
    vm.runInContext(netScript, ctx);
    return { netBox, netTxt, netBtn, win, timers, winListeners, docListeners, isReloaded: () => reloaded };
  }

  const s1 = runNetScenario();
  assert.ok(s1.netBox.classList.contains('is-hidden'), '처음에는 가짜 로딩을 띄우지 않아야 함');
  const slowTimer = [...s1.timers.values()].find((t) => t.ms === 3000);
  assert.ok(slowTimer, '3초 타이머가 등록되어야 함');
  slowTimer.fn();
  assert.ok(!s1.netBox.classList.contains('is-hidden'));
  assert.ok(s1.netTxt.textContent.includes('장날 자료를 받는 중입니다.'));
  assert.ok(s1.netBtn.classList.contains('is-hidden'), '지연 중에는 다시 받기 단추가 숨겨져야 함');
  s1.win.__jangnalNet.fail();
  assert.ok(s1.netTxt.textContent.includes('장날 자료를 받지 못했습니다.'));
  assert.ok(!s1.netBtn.classList.contains('is-hidden'), '실패 시 다시 받기 단추가 보여야 함');
  s1.netBtn.dispatch('click');
  assert.ok(s1.isReloaded(), '다시 받기 누르면 새로 고침해야 함');

  const s2 = runNetScenario();
  s2.win.__jangnalNet.ready();
  assert.ok(s2.netBox.classList.contains('is-hidden'));
  (s2.winListeners.offline || []).forEach((fn) => fn());
  assert.ok(!s2.netBox.classList.contains('is-hidden'));
  assert.equal(s2.netTxt.textContent, '인터넷이 끊겼습니다. 받아 둔 장날은 계속 볼 수 있습니다.');
  (s2.winListeners.online || []).forEach((fn) => fn());
  assert.ok(s2.netBox.classList.contains('is-hidden'), '다시 연결되면 오프라인 안내를 지워야 함');

  // 2) app.js 실행하여 서버 줄과 앱 줄이 100% 같은지, 달력 내려받기 aria-live 확인
  const checkDates = ['2027-01-02', '2027-01-31'];
  const marketSection = makeEl('market-section');
  const els = {
    'calendar-sheet': makeEl('calendar-sheet'),
    'date-stage': makeEl('date-stage'),
    'sheet-month': makeEl('sheet-month'),
    'sheet-day': makeEl('sheet-day'),
    'sheet-weekday': makeEl('sheet-weekday'),
    'sheet-lunar': makeEl('sheet-lunar'),
    'section-title': makeEl('section-title'),
    'area-filter': makeEl('area-filter', ['area-filter', 'is-hidden']),
    'stale-notice': makeEl('stale-notice', ['stale-notice', 'is-hidden']),
    'day-notice': makeEl('day-notice', ['check-notice', 'is-hidden']),
    'day-ics-status': makeEl('day-ics-status'),
    'city-list': makeEl('city-list'),
    'more-cities-wrap': makeEl('more-cities-wrap'),
    'btn-prev': makeEl('btn-prev'),
    'btn-next': makeEl('btn-next'),
    'date-input': makeEl('date-input'),
  };
  els['city-list'].closest = (sel) => (sel === '.market-section' ? marketSection : null);

  let downloadedIcs = null;
  let downloadedFilename = null;
  const bodyEl = {
    dataset: {
      page: 'day',
      date: PINNED_TODAY,
      basePath: '',
      isHome: '0',
      startDate: pinnedSite.startDate,
      endDate: pinnedSite.endDate,
    },
    appendChild: () => {},
    removeChild: () => {},
  };

  let readyCalled = false;
  const appWin = {
    matchMedia: () => ({ matches: true }),
    location: { protocol: 'http:', pathname: `/d/${PINNED_TODAY}/`, search: '', href: `http://localhost/d/${PINNED_TODAY}/` },
    history: { pushState: () => {}, replaceState: () => {} },
    setTimeout: () => 0,
    clearTimeout: () => {},
    addEventListener: () => {},
    __jangnalNet: { ready: () => { readyCalled = true; }, fail: () => {} },
  };
  const appCtx = {
    window: appWin,
    document: {
      body: bodyEl,
      title: '',
      getElementById: (id) => els[id] || null,
      createElement: () => ({
        href: '',
        download: '',
        click() {
          downloadedFilename = this.download;
        },
      }),
    },
    Blob: class MockBlob {
      constructor(parts) {
        this.text = parts.join('');
      }
    },
    URL: {
      createObjectURL: (blob) => {
        downloadedIcs = blob.text;
        return 'blob:mock';
      },
      revokeObjectURL: () => {},
    },
    URLSearchParams,
  };
  vm.createContext(appCtx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'jangnal.js'), 'utf8'), appCtx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'data.js'), 'utf8'), appCtx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'app.js'), 'utf8'), appCtx);
  assert.ok(readyCalled, 'app.js 시작 시 __jangnalNet.ready()를 불러야 함');

  const norm = (s) => s.replace(/>\s+</g, '><').trim();
  for (const ds of checkDates) {
    els['date-input'].value = ds;
    els['date-input'].dispatch('change');
    const appCombined = els['city-list'].innerHTML + els['more-cities-wrap'].innerHTML;
    const appItems = (appCombined.match(/<li class="city-item">[\s\S]*?<\/li>/g) || []).map(norm);
    const ssrHtml = pinnedSite.files.get(`d/${ds}/index.html`);
    assert.ok(ssrHtml, `고정판에 d/${ds}/index.html이 있어야 함`);
    const ssrItems = (ssrHtml.match(/<li class="city-item">[\s\S]*?<\/li>/g) || []).map(norm);
    assert.ok(ssrItems.length > 0, `${ds}에 비교할 여행지 줄이 있어야 함`);
    assert.deepEqual(appItems, ssrItems, `${ds} 서버 줄과 앱 줄의 모양이 같아야 함`);
  }
  if (!basePath) {
    els['date-input'].value = todayStr;
    els['date-input'].dispatch('change');
    const appCombined = els['city-list'].innerHTML + els['more-cities-wrap'].innerHTML;
    const appItems = (appCombined.match(/<li class="city-item">[\s\S]*?<\/li>/g) || []).map(norm);
    const ssrHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    const ssrItems = (ssrHtml.match(/<li class="city-item">[\s\S]*?<\/li>/g) || []).map(norm);
    assert.deepEqual(appItems, ssrItems, `오늘(${todayStr}) dist 서버 줄과 앱 줄의 모양이 같아야 함`);
  }

  // 달력에 넣기 클릭 -> 하루짜리 ICS 저장 및 aria-live 문구 확인
  const targetDate = '2027-01-02';
  const openSample = getDayCitiesSummary(dataset.cities, targetDate).openCities[0].city;
  let prevented = false;
  marketSection.dispatch('click', {
    preventDefault: () => { prevented = true; },
    target: {
      closest: (sel) =>
        sel === '.city-ics-link'
          ? { dataset: { icsCity: openSample.slug, icsDate: targetDate } }
          : null,
    },
  });
  assert.ok(prevented);
  assert.equal(downloadedFilename, `jangnal-${openSample.slug}-${targetDate}.ics`);
  assert.deepEqual(
    [...downloadedIcs.matchAll(/DTSTART;VALUE=DATE:(\d{8})/g)].map((m) => m[1]),
    ['20270102']
  );
  assert.equal(
    els['day-ics-status'].textContent,
    `1월 2일 ${openSample.displayName} 장날을 내려받았습니다.`
  );

  // 실패 시 aria-live 안내 확인
  marketSection.dispatch('click', {
    preventDefault: () => {},
    target: {
      closest: (sel) =>
        sel === '.city-ics-link'
          ? { dataset: { icsCity: 'no-such-city', icsDate: targetDate } }
          : null,
    },
  });
  assert.equal(
    els['day-ics-status'].textContent,
    '달력 파일을 만들지 못했습니다. 여행지 화면에서 다시 해 보세요.'
  );
});

test('BASE_PATH=/abc로 만들어도 인라인 <style>과 style.css의 글꼴 주소가 맞다', () => {
  const generated = generateSiteFiles({
    todayStr,
    basePath: '/abc',
    siteUrl: 'https://example.com',
  });
  const targets = [
    'style.css',
    'index.html',
    `d/${todayStr}/index.html`,
    `city/${dataset.cities[0].slug}/index.html`,
    '404.html',
  ];
  for (const rel of targets) {
    const content = generated.files.get(rel);
    assert.ok(content, `${rel} 생성 누락`);
    assert.ok(content.includes("url('/abc/fonts/Hahmlet.woff2')"), `${rel} Hahmlet 경로 오류`);
    assert.ok(content.includes("url('/abc/fonts/JangnalSans-Regular.woff2')"), `${rel} Regular 경로 오류`);
    assert.ok(content.includes("url('/abc/fonts/JangnalSans-SemiBold.woff2')"), `${rel} SemiBold 경로 오류`);
    assert.ok(!/url\((['"]?)\/fonts\//.test(content), `${rel}에 /abc 없는 /fonts/ 주소가 남음`);
    if (rel.endsWith('.html')) {
      assert.ok(content.includes('<style>') && !content.includes('rel="stylesheet"'));
    }
  }
});

// 8) 질문 쪽(/q/, /q/<slug>/), AI 전원 추천 줄, 자료에서 찾은 것, 링크 무결성, BASE_PATH=/abc
test('질문 쪽(week.json 질문 수)과 목록 1개 생성, 고유 제목·설명·canonical, 출처·GenRank 주소, 첫 화면·여행지 쪽 연결', () => {
  const week = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'data/genrank/week.json'), 'utf8')
  );
  const expectedQuestionCount = Array.isArray(week.questions) ? week.questions.length : 0;
  assert.ok(expectedQuestionCount > 0, 'week.json에 질문이 1개 이상 있어야 함');
  assert.equal(dataset.questions.length, expectedQuestionCount, 'dataset 질문 수가 week.json 질문 수와 같아야 함');
  assert.equal(fixed.questions.length, 30, '고정 견본(week_2026-12-20.json) 질문은 30개여야 함');

  const qIndexPath = path.join(distDir, 'q', 'index.html');
  assert.ok(fs.existsSync(qIndexPath), 'dist/q/index.html이 있어야 함');
  const qIndexHtml = fs.readFileSync(qIndexPath, 'utf8');
  const qIndexTitleMatch = /<title>([^<]+)<\/title>/.exec(qIndexHtml);
  assert.ok(qIndexTitleMatch, '/q/ title 누락');
  assert.ok(qIndexHtml.includes(`rel="canonical" href="${origin}/q/"`));
  assert.ok(qIndexHtml.includes('출처: GenRank.com'));
  assert.ok(
    qIndexHtml.includes(`질문으로 고르기 (${expectedQuestionCount}개)`),
    '/q/ 제목에 week.json 질문 수가 표시되어야 함'
  );

  const allTitles = new Set([qIndexTitleMatch[1]]);
  const allDescs = new Set();
  const qIndexDescMatch = /<meta name="description" content="([^"]+)">/.exec(qIndexHtml);
  assert.ok(qIndexDescMatch, '/q/ description 누락');
  allDescs.add(qIndexDescMatch[1]);

  const sitemap = fs.readFileSync(path.join(distDir, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.includes(`<loc>${origin}/q/</loc>`), 'sitemap에 /q/ 누락');

  for (const q of dataset.questions) {
    assert.ok(
      qIndexHtml.includes(`href="${basePath}/q/${q.slug}/"`),
      `/q/ 목록에 ${q.slug} 링크 누락`
    );
    assert.ok(
      qIndexHtml.includes(`추천 ${q.places.length}곳`),
      `/q/ 목록에 ${q.slug} 추천 장소 수 누락`
    );
    assert.ok(
      sitemap.includes(`<loc>${origin}/q/${q.slug}/</loc>`),
      `sitemap에 /q/${q.slug}/ 누락`
    );

    const qPagePath = path.join(distDir, 'q', q.slug, 'index.html');
    assert.ok(fs.existsSync(qPagePath), `질문 쪽 누락: ${qPagePath}`);
    const html = fs.readFileSync(qPagePath, 'utf8');

    const tm = /<title>([^<]+)<\/title>/.exec(html);
    const dm = /<meta name="description" content="([^"]+)">/.exec(html);
    assert.ok(tm && !allTitles.has(tm[1]), `중복/누락 title: ${q.slug}`);
    assert.ok(dm && !allDescs.has(dm[1]), `중복/누락 description: ${q.slug}`);
    allTitles.add(tm[1]);
    allDescs.add(dm[1]);

    assert.ok(html.includes(`<h1 class="q-title">${escapeHtml(q.text)}</h1>`), `${q.slug} h1 불일치`);
    assert.ok(html.includes(`rel="canonical" href="${origin}/q/${q.slug}/"`));
    assert.ok(html.includes('출처'), `${q.slug} 출처 문구 누락`);
    assert.ok(html.includes('GenRank.com'), `${q.slug} GenRank.com 문구 누락`);
    assert.ok(
      html.includes(`https://www.genrank.com/ko-kr/q/${encodeURIComponent(q.slug)}`),
      `${q.slug} GenRank 질문 링크 누락`
    );
    assert.ok(html.includes('GenRank.com에서 이 질문의 답 보기'));
    assert.ok(html.includes(`${formatKoreanWeek(dataset.weekStart)} 측정`));

    // AI 추천 수 내림차순 확인
    const counts = Array.from(
      html.matchAll(/<span class="q-place-stat">AI \d+곳 중 (\d+)곳<\/span>/g),
      (m) => Number(m[1])
    );
    assert.equal(counts.length, q.places.length, `${q.slug} 장소 수 불일치`);
    for (let i = 1; i < counts.length; i++) {
      assert.ok(counts[i - 1] >= counts[i], `${q.slug} AI 수 내림차순 위반`);
    }

    for (const p of q.places) {
      assert.ok(
        html.includes(`https://www.genrank.com/ko-kr/e/${encodeURIComponent(p.slug)}`),
        `${q.slug} 장소 링크 누락: ${p.name}`
      );
      for (const c of p.cities) {
        assert.ok(
          html.includes(`href="${basePath}/city/${c.slug}/"`),
          `${q.slug} 여행지 링크 누락: ${c.slug}`
        );
      }
    }
  }
  assert.equal(
    allTitles.size,
    expectedQuestionCount + 1,
    `질문 ${expectedQuestionCount}쪽 + 목록 1쪽의 제목이 모두 달라야 함`
  );
  assert.equal(
    allDescs.size,
    expectedQuestionCount + 1,
    `질문 ${expectedQuestionCount}쪽 + 목록 1쪽의 설명이 모두 달라야 함`
  );

  // 첫 화면에 질문으로 고르기 (N개) 링크
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert.ok(
    indexHtml.includes(`href="${basePath}/q/"`) &&
      indexHtml.includes(`질문으로 고르기 (${expectedQuestionCount}개)`),
    '첫 화면에 질문으로 고르기 링크가 있어야 함'
  );

  // 여행지 쪽에 원래 GenRank 질문 링크와 내부 /q/<slug>/ 링크가 함께 있음
  const validQSlugs = new Set(dataset.questions.map((q) => q.slug));
  for (const city of dataset.cities) {
    const cityHtml = fs.readFileSync(path.join(distDir, 'city', city.slug, 'index.html'), 'utf8');
    const topQs = city.questions.slice(0, 5);
    for (const q of topQs) {
      assert.ok(
        cityHtml.includes(`https://www.genrank.com/ko-kr/q/${encodeURIComponent(q.slug)}`),
        `${city.slug} 원래 GenRank 질문 링크 누락: ${q.slug}`
      );
      if (validQSlugs.has(q.slug)) {
        assert.ok(
          cityHtml.includes(`href="${basePath}/q/${q.slug}/"`),
          `${city.slug} 내부 질문 쪽 링크 누락: ${q.slug}`
        );
      }
    }
  }
});

test('질문 쪽 장소 수의 합이 week.json의 (장소, 질문) 쌍 수에서 places.csv에 없는 장소를 뺀 값과 같다', () => {
  const week = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'data/genrank/week.json'), 'utf8')
  );
  const csvRows = jangnal.parseCSV(
    fs.readFileSync(path.join(__dirname, 'data/places.csv'), 'utf8')
  );
  const header = csvRows[0].map((h) => h.trim());
  const colName = header.indexOf('name');
  const colRegion = header.indexOf('region');
  const csvNames = new Set();
  for (let i = 1; i < csvRows.length; i++) {
    const r = csvRows[i];
    if (!r || r.length < 3) continue;
    const n = (r[colName] || '').trim();
    const reg = (r[colRegion] || '').trim();
    if (n && reg) csvNames.add(n);
  }
  const validQSlugs = new Set(week.questions.map((q) => q.slug));

  let totalPairs = 0;
  let missingPairs = 0;
  for (const wp of week.places) {
    const inCsv = csvNames.has(wp.name);
    const seenQ = new Set();
    for (const m of wp.mentions || []) {
      if (!m || !m.question || !validQSlugs.has(m.question)) continue;
      if (seenQ.has(m.question)) continue;
      seenQ.add(m.question);
      totalPairs++;
      if (!inCsv) missingPairs++;
    }
  }

  let renderedSum = 0;
  for (const q of dataset.questions) {
    const html = fs.readFileSync(path.join(distDir, 'q', q.slug, 'index.html'), 'utf8');
    const items = html.match(/<li class="q-place-item">/g) || [];
    renderedSum += items.length;
  }

  assert.equal(renderedSum, totalPairs - missingPairs);
  assert.ok(renderedSum > 0);
});

test('날짜 화면 all-ai-line 수를 다른 방법으로 다시 센 값과 비교 + 확인 필요 날(2027-01-31) 검증', () => {
  // 독립 계산: week.json + places.csv에서 모델 6곳 모두 추천한 지역 직접 집계
  const week = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'data/genrank/week.json'), 'utf8')
  );
  const csvRows = jangnal.parseCSV(
    fs.readFileSync(path.join(__dirname, 'data/places.csv'), 'utf8')
  );
  const header = csvRows[0].map((h) => h.trim());
  const colName = header.indexOf('name');
  const colRegion = header.indexOf('region');
  const wpByName = new Map(week.places.map((p) => [p.name, p]));
  const modelsByRegion = new Map();
  for (let i = 1; i < csvRows.length; i++) {
    const r = csvRows[i];
    if (!r || r.length < 3) continue;
    const n = (r[colName] || '').trim();
    const reg = (r[colRegion] || '').trim();
    const wp = wpByName.get(n);
    if (!n || !reg || !wp) continue;
    if (!modelsByRegion.has(reg)) modelsByRegion.set(reg, new Set());
    const set = modelsByRegion.get(reg);
    for (const m of wp.mentions || []) {
      for (const mod of m.models || []) {
        if (mod) set.add(mod);
      }
    }
  }
  const expectedModelsCount = week.models.length;
  const allAiRegions = Array.from(modelsByRegion.entries())
    .filter(([, mods]) => mods.size === expectedModelsCount)
    .map(([reg]) => reg);
  const cityByRegion = new Map(dataset.cities.map((c) => [c.region, c]));

  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'jangnal.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(distDir, 'data.js'), 'utf8'), ctx);

  const checkTargets = [
    { ds: todayStr, html: fs.readFileSync(path.join(distDir, 'index.html'), 'utf8'), label: `dist ${todayStr}` },
    { ds: '2027-01-31', html: pinnedSite.files.get('d/2027-01-31/index.html'), label: '고정판 2027-01-31' },
    { ds: '2027-02-07', html: pinnedSite.files.get('d/2027-02-07/index.html'), label: '고정판 2027-02-07' },
  ];

  for (const { ds, html, label } of checkTargets) {
    assert.ok(html, `${label} HTML이 있어야 함`);
    let openCount = 0;
    let checkCount = 0;
    for (const reg of allAiRegions) {
      const city = cityByRegion.get(reg);
      const statuses = (city.markets || []).map((m) => getMarketStatusOnDate(m, ds).status);
      if (statuses.includes('open')) openCount++;
      else if (statuses.includes('needs_check')) checkCount++;
    }
    const expectedLine =
      `AI ${expectedModelsCount}곳이 모두 추천한 여행지 ${allAiRegions.length}곳 가운데 이날 장날인 곳 ${openCount}곳` +
      (checkCount > 0 ? `, 확인 필요 ${checkCount}곳` : '');

    const m = /<p class="all-ai-line" id="all-ai-line">([^<]+)<\/p>/.exec(html);
    assert.ok(m, `${label}에 id="all-ai-line"이 있어야 함`);
    assert.equal(m[1], expectedLine, `${label} all-ai-line 불일치`);

    // 브라우저 묶음 함수도 같은 결과를 반환해야 함
    const browserLine = ctx.window.Jangnal.formatAllAiDayLine(
      ctx.window.__JANGNAL_DATA__.cities,
      ctx.window.__JANGNAL_DATA__.modelsCount,
      ds
    );
    assert.equal(browserLine, expectedLine, `${label} 브라우저 formatAllAiDayLine 불일치`);

    if (ds === '2027-01-31') {
      assert.ok(checkCount > 0, '2027-01-31 확인 필요 수는 0보다 커야 함');
      assert.ok(
        m[1].includes(`장날인 곳 0곳, 확인 필요 ${checkCount}곳`),
        `2027-01-31에 확인 필요 수가 같이 나와야 함: ${m[1]}`
      );
    }
  }

  // getNextMarketDay: forceCheck 장만 있을 때 확인 필요로 반환
  const forceOnlyNext = jangnal.getNextMarketDay(
    [{ name: '시험장', cycle: '1일+6일', slots: [1, 6], forceCheck: true }],
    '2027-01-02'
  );
  assert.ok(forceOnlyNext && forceOnlyNext.status === 'needs_check');
  assert.equal(forceOnlyNext.dateStr, '2027-01-06');
});

test('첫 화면에만 「자료에서 찾은 것」 4문장(formatFindings)이 있고 숫자가 독립 계산과 일치한다', () => {
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('자료에서 찾은 것'), '첫 화면에 자료에서 찾은 것 제목 누락');
  const findingItems = indexHtml.match(/<li class="finding-item">/g) || [];
  const methodLines = indexHtml.match(/<p class="finding-method">/g) || [];
  assert.ok(indexHtml.includes('id="market-talk"'));

  // 날짜 화면(/d/<date>/)에는 자료에서 찾은 것 칸이 없어야 함
  const sampleDayHtml = fs.readFileSync(
    path.join(distDir, 'd', expectedRange.dates[0], 'index.html'),
    'utf8'
  );
  assert.ok(!sampleDayHtml.includes('id="findings"'), '날짜 화면에는 자료에서 찾은 것 칸이 없어야 함');

  // 독립 계산으로 ②(추천 시장), ③(모두 추천 여행지 + 토요일 비율), ④(모두 추천 사흘 이상 길) 검증
  const marketPlaces = new Map();
  for (const c of dataset.cities) {
    for (const p of c.places || []) {
      if (p.kind === '시장' && !marketPlaces.has(p.name)) marketPlaces.set(p.name, p);
    }
  }
  const periodicMkts = Array.from(marketPlaces.values()).filter((p) => p.marketKind === 'periodic');
  const dailyMkts = Array.from(marketPlaces.values()).filter((p) => p.marketKind === 'daily');
  const checkMkts = Array.from(marketPlaces.values()).filter(
    (p) => p.marketKind !== 'periodic' && p.marketKind !== 'daily'
  );
  if (marketPlaces.size > 0) {
    assert.ok(
      indexHtml.includes(
        `AI가 추천한 시장 ${marketPlaces.size}곳 가운데 날을 정해 서는 장은 ${periodicMkts.length}곳${periodicMkts.length > 0 ? '뿐' : ''}입니다.`
      ),
      '② 문장 추천 시장 수 불일치'
    );
    for (const p of periodicMkts) {
      assert.ok(indexHtml.includes(p.name), `② 문장에 정기시장 이름 누락: ${p.name}`);
    }
    if (checkMkts.length > 0) {
      assert.ok(
        indexHtml.includes(`${dailyMkts.length}곳은 상설시장이고 ${checkMkts.length}곳은 확인이 필요합니다.`),
        '② 문장 상설·확인 필요 수 불일치'
      );
    } else {
      assert.ok(indexHtml.includes(`${dailyMkts.length}곳은 상설시장입니다.`), '② 문장 상설 수 불일치');
    }
  } else {
    assert.ok(!indexHtml.includes('AI가 추천한 시장 '), '시장이 없는 주에는 ② 문장을 빼야 함');
  }

  const allAi = dataset.cities.filter((c) => c.modelCount === dataset.modelsCount);
  const withMarket = allAi.filter((c) => c.markets.length > 0);
  let sat = addDays(todayStr, 1);
  while (jangnal.getWeekdayInfo(sat).index !== 6) sat = addDays(sat, 1);
  let sumOpen = 0;
  let checkSats = 0;
  let known = 0;
  let road3Plus = 0;
  let firstRoadEx = '';
  for (let i = 0; i < 52; i++) {
    const d = addDays(sat, i * 7);
    let o = 0;
    let ch = 0;
    for (const c of withMarket) {
      const sts = c.markets.map((m) => getMarketStatusOnDate(m, d).status);
      if (sts.includes('open')) o++;
      else if (sts.includes('needs_check')) ch++;
    }
    sumOpen += o;
    known += withMarket.length - ch;
    if (ch > 0) checkSats++;
    const longest = jangnal.findLongestRoad(allAi, d, { limit: 1 });
    if (longest && longest.days >= 3) {
      road3Plus++;
      if (!firstRoadEx) {
        const pd = jangnal.parseDateStr(d);
        firstRoadEx = `${pd.month}월 ${pd.day}일 ${longest.roads[0].stops.map((s) => s.city.displayName).join(' → ')}`;
      }
    }
  }
  const per100 = Math.round((sumOpen / known) * 100);
  const expectedItemsCount =
    2 +
    (dataset.silence && dataset.silence.silentCount > 0 ? 1 : 0) +
    (marketPlaces.size > 0 ? 1 : 0) +
    (road3Plus > 0 ? 1 : 0);
  assert.equal(findingItems.length, expectedItemsCount, `자료에서 찾은 것 항목은 ${expectedItemsCount}개여야 함`);
  assert.equal(methodLines.length, expectedItemsCount, '문장마다 어떻게 셌는지 한 줄이 있어야 함');
  assert.ok(
    indexHtml.includes(
      `AI ${dataset.modelsCount}곳이 모두 추천한 여행지 ${allAi.length}곳 가운데 이 자료에 장날이 있는 곳은 ${withMarket.length}곳이고, 아무 토요일에나 가면 장날을 만나는 것은 100번에 ${per100}번쯤입니다.`
    ),
    `③ 문장 불일치: ${per100}`
  );
  assert.ok(
    indexHtml.includes(`(토요일 ${checkSats}번)`),
    `③ 확인 필요 토요일 횟수 불일치: ${checkSats}`
  );
  if (road3Plus > 0) {
    assert.ok(
      indexHtml.includes(`토요일 52번 가운데 ${road3Plus}번은 사흘 내내 장날인 길이 있습니다. 예: ${firstRoadEx}.`),
      `④ 문장 불일치: ${road3Plus} / ${firstRoadEx}`
    );
  }
});

test('안쪽 링크가 모두 실제 있는 dist 파일을 가리킨다', () => {
  const htmlFiles = walkFiles(distDir).filter((f) => f.endsWith('.html'));
  assert.ok(htmlFiles.length > 100);
  const broken = [];

  for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    for (const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      const val = m[1];
      if (
        val.startsWith('http://') ||
        val.startsWith('https://') ||
        val.startsWith('#') ||
        val.startsWith('mailto:')
      ) {
        continue;
      }
      const clean = val.split(/[?#]/)[0];
      if (!clean.startsWith('/')) continue;
      let rel = clean;
      if (basePath && rel.startsWith(`${basePath}/`)) {
        rel = rel.slice(basePath.length);
      }
      rel = rel.replace(/^\/+/, '');
      let target;
      if (rel === '' || rel.endsWith('/')) {
        target = path.join(distDir, rel, 'index.html');
      } else {
        target = path.join(distDir, rel);
      }
      if (!fs.existsSync(target)) {
        broken.push(`${path.relative(distDir, filePath)} -> ${val}`);
      }
    }
  }
  assert.equal(broken.length, 0, `깨진 안쪽 링크 발견: ${broken.slice(0, 10).join(', ')}`);
});

test('BASE_PATH=/abc 로 만들어도 모든 안쪽 링크와 대상 파일이 맞다', () => {
  const generated = generateSiteFiles({
    todayStr,
    basePath: '/abc',
    siteUrl: 'https://example.com',
  });
  const fileKeys = new Set(generated.files.keys());
  const badLinks = [];

  for (const [relPath, content] of generated.files.entries()) {
    if (relPath.endsWith('.html')) {
      for (const m of content.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
        const val = m[1];
        if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('#')) {
          continue;
        }
        if (!val.startsWith('/abc/')) {
          badLinks.push(`${relPath}: missing /abc prefix -> ${val}`);
          continue;
        }
        const stripped = val.slice('/abc/'.length).split(/[?#]/)[0];
        const key = stripped === '' || stripped.endsWith('/') ? `${stripped}index.html` : stripped;
        if (!fileKeys.has(key)) {
          badLinks.push(`${relPath}: target not found -> ${val} (key=${key})`);
        }
      }
      assert.ok(
        content.includes('href="https://example.com/abc/'),
        `${relPath} canonical missing /abc/`
      );
      assert.ok(
        content.includes('content="https://example.com/abc/og/'),
        `${relPath} og:image missing /abc/`
      );
    } else if (relPath === 'style.css') {
      for (const m of content.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)) {
        if (!m[2].startsWith('/abc/')) badLinks.push(`style.css: ${m[2]}`);
      }
    }
  }

  assert.equal(badLinks.length, 0, `BASE_PATH=/abc 오류: ${badLinks.slice(0, 8).join(', ')}`);
  const sitemap = generated.files.get('sitemap.xml');
  assert.ok(sitemap.includes('<loc>https://example.com/abc/q/</loc>'));
  assert.ok(sitemap.includes(`<loc>https://example.com/abc/q/${dataset.questions[0].slug}/</loc>`));
  assert.ok(
    generated.files.get('robots.txt').includes('Sitemap: https://example.com/abc/sitemap.xml')
  );
});

// 9) (다)(라)(마) 새 검사: 다음 장날 앞 확인 필요, 30일 .ics 제외 안내, 네트워크 상태 복원
test('(다) 다음 장날 앞 확인 필요 안내: 2026-12-31·2027-02-06 1·6일장 여행지·질문 화면·app.js', () => {
  // 1·6일장만 있는 여행지(예: 강릉)와 1·6/2·7/3·8 복합 여행지(예: 경주)
  const only16City = fixed.cities.find(
    (c) =>
      c.markets.length > 0 &&
      c.markets.every(
        (m) => !m.forceCheck && m.slots.length === 2 && m.slots[0] === 1 && m.slots[1] === 6
      )
  );
  const gyeongju = byRegion.get('경북 경주시');
  assert.ok(only16City, '고정 견본에 1·6일장 전용 여행지가 있어야 함');
  assert.ok(gyeongju, '고정 견본에 경주가 있어야 함');

  // 단위 검증: getNextMarketDay 유지 + getCheckDaysBefore + formatCheckDaysNote
  const nextDec31 = getNextMarketDay(only16City.markets, '2026-12-31');
  assert.equal(nextDec31.dateStr, '2027-01-01');
  assert.equal(nextDec31.status, 'open');
  const checksDec31 = getCheckDaysBefore(only16City.markets, '2026-12-31');
  assert.deepEqual(checksDec31.map((d) => d.dateStr), ['2026-12-31']);
  assert.equal(formatCheckDaysNote(checksDec31, '2026-12-31'), '오늘은 확인 필요');

  const checksDec27 = getCheckDaysBefore(only16City.markets, '2026-12-27');
  assert.deepEqual(checksDec27.map((d) => d.dateStr), ['2026-12-31']);
  assert.equal(formatCheckDaysNote(checksDec27, '2026-12-27'), '12월 31일은 확인 필요');

  const nextFeb06 = getNextMarketDay(only16City.markets, '2027-02-06');
  assert.equal(nextFeb06.dateStr, '2027-02-11');
  assert.equal(nextFeb06.status, 'open');
  const checksFeb06 = getCheckDaysBefore(only16City.markets, '2027-02-06');
  assert.deepEqual(checksFeb06.map((d) => d.dateStr), ['2027-02-06']);
  assert.equal(formatCheckDaysNote(checksFeb06, '2027-02-06'), '오늘은 확인 필요');

  // 여러 날 확인 필요 (경주 2027-02-06: 02-06, 02-07, 02-08)
  const checksGyeongjuFeb06 = getCheckDaysBefore(gyeongju.markets, '2027-02-06');
  assert.deepEqual(checksGyeongjuFeb06.map((d) => d.dateStr), ['2027-02-06', '2027-02-07', '2027-02-08']);
  assert.equal(formatCheckDaysNote(checksGyeongjuFeb06, '2027-02-06'), '오늘 외 2일은 확인 필요');
  assert.equal(formatCheckDaysNote(checksGyeongjuFeb06, '2027-02-05'), '2월 6일 외 2일은 확인 필요');

  // 개장일에는 앞 확인 필요 없음
  assert.deepEqual(getCheckDaysBefore(only16City.markets, '2026-12-26'), []);

  // SSR(여행지·질문 화면) + CSR(app.js) 일치 검증: 2026-12-31, 2027-02-06, 2026-12-27
  const qWithCity = fixed.questions.find((q) =>
    q.places.some((p) => p.cities.some((c) => c.slug === only16City.slug))
  );
  assert.ok(qWithCity, `${only16City.slug}가 나오는 질문이 있어야 함`);

  function runCityApp(site, citySlug, fakeToday) {
    const nextDateLine = { innerHTML: '', textContent: '' };
    const nextMarketsLine = { innerHTML: '', textContent: '' };
    const icsStatus = { textContent: '' };
    const listeners = {};
    const btnIcs = {
      addEventListener: (t, fn) => {
        (listeners[t] = listeners[t] || []).push(fn);
      },
      click: () => {
        for (const fn of listeners.click || []) fn();
      },
    };
    let downloadedIcs = null;
    const ctx = {
      window: {
        matchMedia: () => ({ matches: true }),
        setTimeout: () => 0,
        clearTimeout: () => {},
        addEventListener: () => {},
        __jangnalNet: { ready: () => {}, fail: () => {} },
      },
      document: {
        body: {
          dataset: {
            page: 'city',
            city: citySlug,
            basePath: '',
            startDate: site.startDate,
            endDate: site.endDate,
          },
          appendChild: () => {},
          removeChild: () => {},
        },
        getElementById: (id) =>
          id === 'next-date-line'
            ? nextDateLine
            : id === 'next-markets-line'
              ? nextMarketsLine
              : id === 'btn-ics'
                ? btnIcs
                : id === 'ics-status'
                  ? icsStatus
                  : null,
        createElement: () => ({ href: '', download: '', click() {} }),
      },
      Blob: class MockBlob {
        constructor(parts) {
          this.text = parts.join('');
        }
      },
      URL: {
        createObjectURL: (blob) => {
          downloadedIcs = blob.text;
          return 'blob:mock';
        },
        revokeObjectURL: () => {},
      },
    };
    vm.createContext(ctx);
    vm.runInContext(site.files.get('jangnal.js'), ctx);
    vm.runInContext(site.files.get('data.js'), ctx);
    ctx.window.Jangnal.getTodayKST = () => fakeToday;
    vm.runInContext(site.files.get('app.js'), ctx);
    return { nextDateLine, nextMarketsLine, icsStatus, btnIcs, getIcs: () => downloadedIcs };
  }

  // 2026-12-31과 2027-02-06 고정판(메모리) + 2026-12-27 렌더 검증
  const siteDec31 = generateSiteFiles({
    weekJsonPath: FIXED_WEEK,
    todayStr: '2026-12-31',
    minDate: '2026-12-25',
    basePath: '',
    siteUrl: 'http://localhost:8080',
  });
  const siteFeb06 = generateSiteFiles({
    weekJsonPath: FIXED_WEEK,
    todayStr: '2027-02-06',
    minDate: '2026-12-25',
    basePath: '',
    siteUrl: 'http://localhost:8080',
  });

  for (const [ds, site, expectedNextDate, expectedTag] of [
    ['2026-12-31', siteDec31, '2027년 1월 1일', '오늘은 확인 필요'],
    ['2027-02-06', siteFeb06, '2027년 2월 11일', '오늘은 확인 필요'],
  ]) {
    const cityHtml = site.files.get(`city/${only16City.slug}/index.html`);
    const nextLineMatch = /<p class="next-date-line" id="next-date-line">([\s\S]*?)<\/p>/.exec(cityHtml);
    assert.ok(nextLineMatch, `${ds} 여행지 화면에 next-date-line이 있어야 함`);
    assert.ok(nextLineMatch[1].includes(expectedNextDate), `${ds} 다음 장날 날짜 불일치`);
    assert.ok(
      nextLineMatch[1].includes(`<span class="check-tag">${expectedTag}</span>`),
      `${ds} 여행지 화면 확인 필요 표시 누락: ${nextLineMatch[1]}`
    );

    const qHtml = site.files.get(`q/${qWithCity.slug}/index.html`);
    const qRowRegex = new RegExp(
      `<div class="q-place-city-row">[\\s\\S]*?<a class="q-city-link" href="/city/${only16City.slug}/">[\\s\\S]*?</div>`
    );
    const qRowMatch = qRowRegex.exec(qHtml);
    assert.ok(qRowMatch, `${ds} 질문 화면에 ${only16City.slug} 줄이 있어야 함`);
    assert.ok(qRowMatch[0].includes(expectedNextDate), `${ds} 질문 화면 다음 장날 불일치`);
    assert.ok(
      qRowMatch[0].includes(
        // 질문 화면은 미리 만든 쪽이라 「오늘」 대신 날짜로 적어야 한다
        `<span class="check-tag">${expectedTag.replace('오늘', `${Number(ds.slice(5, 7))}월 ${Number(ds.slice(8))}일`)}</span>`
      ),
      `${ds} 질문 화면 확인 필요 표시 누락: ${qRowMatch[0]}`
    );

    // app.js가 다시 그린 #next-date-line도 서버와 같아야 함
    const appRes = runCityApp(site, only16City.slug, ds);
    assert.equal(appRes.nextDateLine.innerHTML, nextLineMatch[1], `${ds} app.js와 SSR next-date-line 일치`);
  }

  // 2026-12-27 (오늘이 아닌 앞 확인 필요: 12월 31일은 확인 필요)
  const dec27CityHtml = renderCityPage({
    city: only16City,
    cities: fixed.cities,
    todayStr: '2026-12-27',
    modelsCount: fixed.modelsCount,
    weekStart: fixed.weekStart,
    sourceUrl: fixed.sourceUrl,
    dataDate: fixed.dataDate,
    basePath: '',
    siteUrl: 'http://localhost:8080',
    startDate: '2026-12-25',
    endDate: '2027-02-25',
  });
  assert.ok(dec27CityHtml.includes('<span class="check-tag">12월 31일은 확인 필요</span>'));
  const dec27QHtml = renderQuestionPage({
    question: qWithCity,
    todayStr: '2026-12-27',
    modelsCount: fixed.modelsCount,
    weekStart: fixed.weekStart,
    sourceUrl: fixed.sourceUrl,
    dataDate: fixed.dataDate,
    basePath: '',
    siteUrl: 'http://localhost:8080',
    startDate: '2026-12-25',
    endDate: '2027-02-25',
  });
  assert.ok(dec27QHtml.includes('<span class="check-tag">12월 31일은 확인 필요</span>'));

  // 경주(복합 장날) 2027-02-06: 오늘 외 2일은 확인 필요
  const gjHtml = siteFeb06.files.get(`city/${gyeongju.slug}/index.html`);
  assert.ok(gjHtml.includes('<span class="check-tag">오늘 외 2일은 확인 필요</span>'));
  const gjApp = runCityApp(siteFeb06, gyeongju.slug, '2027-02-06');
  assert.ok(gjApp.nextDateLine.innerHTML.includes('<span class="check-tag">오늘 외 2일은 확인 필요</span>'));
});

test('(라) 여행지 30일 달력(.ics) 저장 전·후 확인 필요 제외 안내: 2026-12-31·2027-02-06·정상일', () => {
  const only16City = fixed.cities.find(
    (c) =>
      c.markets.length > 0 &&
      c.markets.every(
        (m) => !m.forceCheck && m.slots.length === 2 && m.slots[0] === 1 && m.slots[1] === 6
      )
  );
  const gyeongju = byRegion.get('경북 경주시');
  assert.ok(only16City && gyeongju);

  const jangnalJs = pinnedSite.files.get('jangnal.js');
  const appJs = pinnedSite.files.get('app.js');
  const fixedDataJs = fs.readFileSync(path.join(fixedDist, 'data.js'), 'utf8');

  function verifyCityIcs(city, ds, expectedPre, expectedPost, excludedYmd, includedYmd) {
    const html = renderCityPage({
      city,
      cities: fixed.cities,
      todayStr: ds,
      modelsCount: fixed.modelsCount,
      weekStart: fixed.weekStart,
      sourceUrl: fixed.sourceUrl,
      dataDate: fixed.dataDate,
      basePath: '',
      siteUrl: 'http://localhost:8080',
      startDate: '2026-12-25',
      endDate: '2027-04-30',
    });
    const hintMatch = /<span class="ics-hint" id="ics-status" aria-live="polite">([^<]*)<\/span>/.exec(html);
    assert.ok(hintMatch, `${ds} ${city.slug}에 ics-status가 있어야 함`);
    assert.equal(hintMatch[1], expectedPre, `${ds} ${city.slug} 저장 전 안내 불일치`);

    const nextDateLine = { innerHTML: '', textContent: '' };
    const nextMarketsLine = { innerHTML: '', textContent: '' };
    const icsStatus = { textContent: hintMatch[1] };
    const listeners = {};
    const btnIcs = {
      addEventListener: (t, fn) => {
        (listeners[t] = listeners[t] || []).push(fn);
      },
      click: () => {
        for (const fn of listeners.click || []) fn();
      },
    };
    let downloadedIcs = null;
    const ctx = {
      window: {
        matchMedia: () => ({ matches: true }),
        setTimeout: () => 0,
        clearTimeout: () => {},
        addEventListener: () => {},
        __jangnalNet: { ready: () => {}, fail: () => {} },
      },
      document: {
        body: {
          dataset: {
            page: 'city',
            city: city.slug,
            basePath: '',
            startDate: '2026-12-25',
            endDate: '2027-04-30',
          },
          appendChild: () => {},
          removeChild: () => {},
        },
        getElementById: (id) =>
          id === 'next-date-line'
            ? nextDateLine
            : id === 'next-markets-line'
              ? nextMarketsLine
              : id === 'btn-ics'
                ? btnIcs
                : id === 'ics-status'
                  ? icsStatus
                  : null,
        createElement: () => ({ href: '', download: '', click() {} }),
      },
      Blob: class MockBlob {
        constructor(parts) {
          this.text = parts.join('');
        }
      },
      URL: {
        createObjectURL: (blob) => {
          downloadedIcs = blob.text;
          return 'blob:mock';
        },
        revokeObjectURL: () => {},
      },
    };
    vm.createContext(ctx);
    vm.runInContext(jangnalJs, ctx);
    vm.runInContext(fixedDataJs, ctx);
    ctx.window.Jangnal.getTodayKST = () => ds;
    vm.runInContext(appJs, ctx);

    assert.equal(icsStatus.textContent, expectedPre, `${ds} app.js 시작 후 저장 전 안내 불일치`);
    btnIcs.click();
    assert.equal(icsStatus.textContent, expectedPost, `${ds} 저장 뒤 안내 불일치`);
    assert.ok(downloadedIcs && downloadedIcs.includes('BEGIN:VCALENDAR'));
    if (excludedYmd) {
      assert.ok(!downloadedIcs.includes(`DTSTART;VALUE=DATE:${excludedYmd}`), `${excludedYmd}는 .ics에서 빠져야 함`);
    }
    if (includedYmd) {
      assert.ok(downloadedIcs.includes(`DTSTART;VALUE=DATE:${includedYmd}`), `${includedYmd}는 .ics에 들어가야 함`);
    }
  }

  verifyCityIcs(
    only16City,
    '2026-12-31',
    '12월 31일은 확인이 필요해 빠집니다.',
    '앞으로 30일 장날(.ics)을 내려받았습니다. 12월 31일은 확인이 필요해 뺐습니다.',
    '20261231',
    '20270101'
  );
  verifyCityIcs(
    only16City,
    '2027-02-06',
    '2월 6일은 확인이 필요해 빠집니다.',
    '앞으로 30일 장날(.ics)을 내려받았습니다. 2월 6일은 확인이 필요해 뺐습니다.',
    '20270206',
    '20270211'
  );
  verifyCityIcs(
    gyeongju,
    '2027-02-06',
    '2월 6일 외 2일은 확인이 필요해 빠집니다.',
    '앞으로 30일 장날(.ics)을 내려받았습니다. 2월 6일 외 2일은 확인이 필요해 뺐습니다.',
    '20270206',
    '20270209'
  );
  verifyCityIcs(
    only16City,
    '2027-02-10',
    '',
    '앞으로 30일 장날(.ics)을 내려받았습니다.',
    null,
    '20270211'
  );
});

test('(마) 네트워크 안내: 정상·지연·실패 뒤 끊김→이어짐에서 앞 안내와 [다시 받기]를 되살린다', () => {
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const inlineScriptMatch = /<script>([\s\S]*?)<\/script>/.exec(indexHtml);
  assert.ok(inlineScriptMatch, '인라인 네트워크 안내 스크립트가 있어야 함');
  const netScript = inlineScriptMatch[1];

  function createNetEnv() {
    const makeClassList = (init = []) => {
      const set = new Set(init);
      return {
        add: (...c) => c.forEach((x) => set.add(x)),
        remove: (...c) => c.forEach((x) => set.delete(x)),
        toggle: (x, f) => (f === undefined ? (set.has(x) ? set.delete(x) : set.add(x)) : f ? set.add(x) : set.delete(x)),
        contains: (x) => set.has(x),
      };
    };
    const makeEl = (id, init = []) => {
      const ls = {};
      return {
        id,
        textContent: '',
        classList: makeClassList(init),
        addEventListener: (t, fn) => (ls[t] = ls[t] || []).push(fn),
        dispatch: (t) => (ls[t] || []).forEach((fn) => fn()),
      };
    };
    const netBox = makeEl('net-status', ['net-status', 'is-hidden']);
    const netTxt = makeEl('net-status-text');
    const netBtn = makeEl('net-retry-btn', ['net-retry-btn', 'is-hidden']);
    const winListeners = {};
    const docListeners = {};
    const timers = new Map();
    let tid = 1;
    let reloaded = false;
    const win = {
      location: { reload: () => { reloaded = true; } },
      navigator: { onLine: true },
      setTimeout: (fn, ms) => {
        const id = tid++;
        timers.set(id, { fn, ms });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
      addEventListener: (t, fn) => (winListeners[t] = winListeners[t] || []).push(fn),
    };
    const ctx = {
      window: win,
      navigator: win.navigator,
      document: {
        getElementById: (id) =>
          id === 'net-status' ? netBox : id === 'net-status-text' ? netTxt : id === 'net-retry-btn' ? netBtn : null,
        addEventListener: (t, fn) => (docListeners[t] = docListeners[t] || []).push(fn),
      },
    };
    vm.createContext(ctx);
    vm.runInContext(netScript, ctx);
    const fire = (map, type) => (map[type] || []).forEach((fn) => fn());
    return { netBox, netTxt, netBtn, win, timers, fireWin: (t) => fire(winListeners, t), fireDoc: (t) => fire(docListeners, t), isReloaded: () => reloaded };
  }

  // 1) 정상 시작 뒤 끊김 → 이어짐: 아무 안내도 남지 않음
  const ok = createNetEnv();
  ok.win.__jangnalNet.ready();
  assert.ok(ok.netBox.classList.contains('is-hidden'));
  ok.fireWin('offline');
  assert.ok(!ok.netBox.classList.contains('is-hidden'));
  assert.ok(ok.netTxt.textContent.includes('인터넷이 끊겼습니다.'));
  assert.ok(ok.netBtn.classList.contains('is-hidden'));
  ok.fireWin('online');
  assert.ok(ok.netBox.classList.contains('is-hidden'), '정상 시작 뒤 이어지면 안내가 없어야 함');
  assert.equal(ok.netTxt.textContent, '');
  assert.ok(ok.netBtn.classList.contains('is-hidden'));

  // 2) 실패 뒤 끊김 → 이어짐: 실패 안내 + is-error + [다시 받기] 되살림
  const failed = createNetEnv();
  failed.win.__jangnalNet.fail();
  assert.ok(failed.netTxt.textContent.includes('장날 자료를 받지 못했습니다.'));
  assert.ok(failed.netBox.classList.contains('is-error'));
  assert.ok(!failed.netBtn.classList.contains('is-hidden'));
  failed.fireWin('offline');
  assert.ok(failed.netTxt.textContent.includes('인터넷이 끊겼습니다.'));
  assert.ok(!failed.netBox.classList.contains('is-error'));
  assert.ok(failed.netBtn.classList.contains('is-hidden'));
  failed.fireWin('online');
  assert.ok(!failed.netBox.classList.contains('is-hidden'), '실패 후 이어지면 실패 안내를 되살려야 함');
  assert.ok(failed.netTxt.textContent.includes('장날 자료를 받지 못했습니다.'));
  assert.ok(failed.netBox.classList.contains('is-error'));
  assert.ok(!failed.netBtn.classList.contains('is-hidden'), '실패 후 이어지면 [다시 받기]를 되살려야 함');
  failed.netBtn.dispatch('click');
  assert.ok(failed.isReloaded());

  // 3) 받는 중(3초 지연) 뒤 끊김 → 이어짐: 받는 중 안내 되살림, 이후 ready() 시 숨김
  const slow = createNetEnv();
  const slowTimer = [...slow.timers.values()].find((t) => t.ms === 3000);
  slowTimer.fn();
  assert.ok(slow.netTxt.textContent.includes('장날 자료를 받는 중입니다.'));
  slow.fireWin('offline');
  assert.ok(slow.netTxt.textContent.includes('인터넷이 끊겼습니다.'));
  slow.fireWin('online');
  assert.ok(!slow.netBox.classList.contains('is-hidden'));
  assert.ok(slow.netTxt.textContent.includes('장날 자료를 받는 중입니다.'), '받는 중 상태에서 이어지면 받는 중 안내를 되살려야 함');
  assert.ok(slow.netBtn.classList.contains('is-hidden'));
  slow.win.__jangnalNet.ready();
  assert.ok(slow.netBox.classList.contains('is-hidden'), '이후 정상 시작하면 안내를 지워야 함');

  // 4) 끊긴 상태에서 DOMContentLoaded 실패 → 이어지면 실패 안내와 [다시 받기] 표시
  const offFail = createNetEnv();
  offFail.fireWin('offline');
  offFail.fireDoc('DOMContentLoaded');
  assert.ok(offFail.netTxt.textContent.includes('인터넷이 끊겼습니다.'));
  offFail.fireWin('online');
  assert.ok(offFail.netTxt.textContent.includes('장날 자료를 받지 못했습니다.'));
  assert.ok(offFail.netBox.classList.contains('is-error'));
  assert.ok(!offFail.netBtn.classList.contains('is-hidden'));
});

test('가까운 장날 여행지 칸도 다음 장날 앞의 확인 필요 날을 날짜로 적는다', () => {
  for (const [ds, label] of [
    ['2026-12-31', '12월 31일'],
    ['2027-02-06', '2월 6일'],
  ]) {
    const site = generateSiteFiles({ todayStr: ds, basePath: '', siteUrl: 'http://localhost:8080' });
    let noted = 0;
    let rows = 0;
    for (const c of site.dataset.cities) {
      const html = site.files.get(`city/${c.slug}/index.html`);
      for (const m of html.matchAll(/<a class="nearby-link" href="\/city\/([^/"]+)\/">[\s\S]*?<\/a>/g)) {
        rows++;
        const near = site.dataset.cities.find((x) => x.slug === m[1]);
        const checkToday = near.markets.some((k) => getMarketStatusOnDate(k, ds).status === 'needs_check');
        const next = /nearby-next">([^<]*)</.exec(m[0])[1];
        if (checkToday) {
          noted++;
          assert.ok(next.includes(`(${label}`) && next.includes('확인 필요)'), `${ds} ${c.slug}→${m[1]}: ${next}`);
        }
        assert.ok(!next.includes('오늘'), next);
      }
    }
    assert.ok(rows >= 20 && noted > 0, `${ds} 검사한 줄 ${rows}, 확인 필요 ${noted}`);
  }
});

console.log(`시험 결과: 통과 ${passed} / 전체 ${passed + failed} (실패 ${failed})`);
if (failed > 0) {
  process.exit(1);
}

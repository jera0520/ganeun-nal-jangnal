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
  formatFindingShort,
  formatKoreanWeek,
  formatMarketTalk,
  getDateTone,
  getDayCitiesSummary,
  getLunarDate,
  getMarketStatusOnDate,
  getNextAreaMarketDay,
  getRegionAreas,
  getStaleDataMessage,
  getTodayKST,
  normalizeBasePath,
  normalizeSiteUrl,
  parseCycle,
  regionToArea,
} from './src/jangnal.mjs';
import { generateSiteFiles, loadDataset } from './build.mjs';
import { escapeHtml, renderDayPage } from './src/templates.mjs';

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

test('dist/index.html 필수 요소, 더 보기, 출처, 발견 링크, 권역 필터(무JS 숨김) 확인', () => {
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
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
  assert.ok(html.includes('/og/home.png'));
  assert.ok(html.includes(`AI ${dataset.modelsCount}곳 중 `));
  assert.ok(html.includes('AI 추천: '));
  assert.ok(html.includes('more-cities-fold'), '10곳 초과 시 더 보기 details가 있어야 함');
  assert.ok(html.includes('href="#market-talk"'), '상단 발견 링크가 #market-talk를 가리켜야 함');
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

    if (city.markets.length === 0) {
      assert.ok(
        html.includes('이 자료에는 장날이 없음'),
        `${city.region} must state 이 자료에는 장날이 없음`
      );
      if (city.center) {
        assert.ok(html.includes('가까운 장날 여행지'), `${city.region} 가까운 장날 여행지 누락`);
        assert.ok(html.includes('시장 위치로 잰 직선 거리'), `${city.region} 직선 거리 안내 누락`);
        const nearbyMatches = html.match(/class="nearby-link"/g) || [];
        assert.equal(nearbyMatches.length, 3, `${city.region} 가까운 장날 여행지는 3곳이어야 함`);
      } else {
        assert.ok(
          !html.includes('가까운 장날 여행지'),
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
  assert.ok(html.includes(expectedShort), '상단 한 줄 발견 문구가 있어야 함');

  if (dataset.weekStart === '2026-12-20') {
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
  assert.ok(sitemap.includes(`<loc>${origin}/city/${dataset.cities[0].slug}/</loc>`));
  const urlCount = (sitemap.match(/<url>/g) || []).length;
  assert.equal(urlCount, 1 + expectedRange.dates.length + dataset.cities.length);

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
  assert.ok(readme.includes('GET /questions/results'));
  assert.ok(readme.includes('GET /runs'));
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

console.log(`시험 결과: 통과 ${passed} / 전체 ${passed + failed} (실패 ${failed})`);
if (failed > 0) {
  process.exit(1);
}

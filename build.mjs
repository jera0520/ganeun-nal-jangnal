import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addDays,
  applyMarketFixes,
  buildDateRange,
  formatFindingShort,
  formatMarketTalk,
  formatRegionDisplayName,
  getTodayKST,
  normalizeBasePath,
  normalizeSiteUrl,
  addressToRegion,
  parseCSV,
  parseMarketsCSV,
  regionToArea,
  slugifyRegion,
} from './src/jangnal.mjs';
import {
  buildInlineCss,
  renderCityPage,
  renderDayPage,
  renderNotFoundPage,
  renderQuestionPage,
  renderQuestionsIndexPage,
  renderRoadPage,
  renderTownPage,
  renderTownsIndexPage,
} from './src/templates.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXPECTED_WOFF2_FONTS = [
  'Hahmlet.woff2',
  'JangnalSans-Regular.woff2',
  'JangnalSans-SemiBold.woff2',
];

export function loadDataset({
  weekJsonPath = path.join(__dirname, 'data/genrank/week.json'),
  placesCsvPath = path.join(__dirname, 'data/places.csv'),
  marketCsvPath = path.join(__dirname, 'data/market/market_cp949.csv'),
  marketFixesCsvPath = path.join(__dirname, 'data/market_fixes.csv'),
  townsCsvPath = path.join(__dirname, 'data/towns.csv'),
  silenceJsonPath = path.join(__dirname, 'data/genrank/silence.json'),
} = {}) {
  const week = JSON.parse(fs.readFileSync(weekJsonPath, 'utf8'));
  const weekStart = week.week_start || '';
  const sourceUrl = 'https://www.genrank.com/ko-kr/';
  const models = Array.isArray(week.models) ? week.models : [];
  const modelsCount = models.length;
  const modelIndexById = new Map(models.map((m, i) => [m.id, i]));
  const questions = Array.isArray(week.questions) ? week.questions : [];
  const questionsBySlug = new Map(questions.map((q) => [q.slug, q]));
  const weekPlacesByName = new Map(
    (Array.isArray(week.places) ? week.places : []).map((p) => [p.name, p])
  );
  const marketTalk = week.market_talk || null;
  const marketTalkText = formatMarketTalk({
    modelsCount,
    questionsCount: questions.length,
    marketTalk,
    weekStart,
  });
  const findingShortText = formatFindingShort({ marketTalk });
  const hasDraftNote = Boolean(week._note && String(week._note).trim());

  // 1) places.csv 파싱 및 week.json 결합 (열쇠: region)
  const placesRows = parseCSV(fs.readFileSync(placesCsvPath, 'utf8'));
  const placesHeader = (placesRows[0] || []).map((h) => h.trim());
  const colPName = placesHeader.indexOf('name');
  const colPRegion = placesHeader.indexOf('region');
  const colPKind = placesHeader.indexOf('kind');
  const colPNote = placesHeader.indexOf('note');
  const colPSource = placesHeader.indexOf('source');
  const colPMarket = placesHeader.indexOf('market'); // AI가 추천한 시장의 원자료 이름

  const regionMap = new Map();
  const placeToRegions = new Map();
  let placesTotalRows = 0;
  let placesSkippedRows = 0;
  let placesUnmatchedRows = 0;

  for (let i = 1; i < placesRows.length; i++) {
    const r = placesRows[i];
    if (r.every((c) => !c || !c.trim())) continue;
    placesTotalRows++;
    if (r.length < 3) {
      placesSkippedRows++;
      continue;
    }
    const name = (r[colPName] || '').trim();
    const region = (r[colPRegion] || '').trim();
    const kind = (r[colPKind] || '').trim();
    const note = colPNote >= 0 ? (r[colPNote] || '').trim() : '';
    const source = colPSource >= 0 ? (r[colPSource] || '').trim() : '';

    const marketName = colPMarket >= 0 ? (r[colPMarket] || '').trim() : '';

    if (!name || !region) {
      placesSkippedRows++;
      continue;
    }

    const wp = weekPlacesByName.get(name);
    if (!wp) {
      placesUnmatchedRows++;
      continue;
    }

    if (!placeToRegions.has(name)) {
      placeToRegions.set(name, new Set());
    }
    placeToRegions.get(name).add(region);

    const placeModels = new Set();
    const placeQuestions = new Set();
    const placeMentions = [];
    let mentionCount = 0;

    for (const m of wp.mentions || []) {
      if (!m || !m.question) continue;
      placeQuestions.add(m.question);
      const modelIndices = [];
      for (const mod of m.models || []) {
        if (!mod) continue;
        placeModels.add(mod);
        mentionCount++;
        modelIndices.push(modelIndexById.has(mod) ? modelIndexById.get(mod) : mod);
      }
      placeMentions.push({ q: m.question, m: modelIndices });
    }

    if (!regionMap.has(region)) {
      regionMap.set(region, {
        placesByName: new Map(),
        regionModels: new Set(),
        regionQuestions: new Map(),
      });
    }
    const agg = regionMap.get(region);

    if (!agg.placesByName.has(name)) {
      agg.placesByName.set(name, {
        name,
        slug: wp.slug || name,
        kind,
        note,
        source,
        modelCount: placeModels.size,
        questionCount: placeQuestions.size,
        mentionCount,
        mentions: placeMentions,
        marketName,
      });
    }

    for (const mod of placeModels) agg.regionModels.add(mod);

    for (const m of wp.mentions || []) {
      if (!m || !m.question) continue;
      const qSlug = m.question;
      const qMeta = questionsBySlug.get(qSlug);
      if (!agg.regionQuestions.has(qSlug)) {
        agg.regionQuestions.set(qSlug, {
          slug: qSlug,
          text: (qMeta && qMeta.text) || qSlug,
          hasPage: Boolean(qMeta),
          models: new Set(),
          placeNames: new Set(),
        });
      }
      const qEntry = agg.regionQuestions.get(qSlug);
      qEntry.placeNames.add(name);
      for (const mod of m.models || []) {
        if (mod) qEntry.models.add(mod);
      }
    }
  }

  // 2) 시장 CSV 파싱 (CP949) 및 바로잡기 표 덮기 + 지역 열쇠(region)로 결합
  const csvBuf = fs.readFileSync(marketCsvPath);
  const csvText = new TextDecoder('euc-kr').decode(csvBuf);
  const parsedCsv = parseMarketsCSV(csvText);
  const fixesCsvText =
    marketFixesCsvPath && fs.existsSync(marketFixesCsvPath)
      ? fs.readFileSync(marketFixesCsvPath, 'utf8')
      : '';
  const { markets, regionCenters, fixStats } = applyMarketFixes(
    parsedCsv.markets,
    parsedCsv.regionCenters,
    fixesCsvText
  );
  const stats = parsedCsv.stats;

  const marketsByRegion = new Map();
  for (const m of markets) {
    if (!marketsByRegion.has(m.region)) marketsByRegion.set(m.region, []);
    marketsByRegion.get(m.region).push(m);
  }

  // AI가 추천한 시장(kind=시장)이 원자료에서 날을 정해 서는 장인지, 날마다 여는 상설시장인지
  const dailyKeys = new Set();
  const rawRows = parseCSV(csvText);
  const rawHeader = (rawRows[0] || []).map((h) => h.trim());
  const [cName, cRoad, cLot, cCycle] = ['시장명', '소재지도로명주소', '소재지지번주소', '시장개설주기'].map((h) =>
    rawHeader.indexOf(h)
  );
  for (const r of rawRows.slice(1)) {
    if ((r[cCycle] || '').trim() !== '매일') continue;
    dailyKeys.add(`${addressToRegion(r[cRoad] || r[cLot] || '')}|${(r[cName] || '').trim()}`);
  }
  for (const [region, agg] of regionMap.entries()) {
    for (const p of agg.placesByName.values()) {
      if (!p.marketName) continue;
      const own = (marketsByRegion.get(region) || []).find((m) => m.name === p.marketName);
      if (own) p.marketKind = own.forceCheck ? 'check' : 'periodic';
      else if (dailyKeys.has(`${region}|${p.marketName}`)) p.marketKind = 'daily';
      else throw new Error(`places.csv의 시장 이름을 원자료에서 찾지 못함: ${region} ${p.marketName}`);
    }
  }

  // 3) 지역 단위 목록 생성, 고유 ASCII slug 보장 및 정렬
  const usedSlugs = new Set();
  const cities = [];

  for (const [region, agg] of regionMap.entries()) {
    let slug = slugifyRegion(region);
    if (usedSlugs.has(slug)) {
      let suffix = 2;
      while (usedSlugs.has(`${slug}-${suffix}`)) suffix++;
      slug = `${slug}-${suffix}`;
    }
    usedSlugs.add(slug);

    const displayName = formatRegionDisplayName(region);
    const regionPlaces = Array.from(agg.placesByName.values()).sort((a, b) => {
      if (b.mentionCount !== a.mentionCount) return b.mentionCount - a.mentionCount;
      if (b.modelCount !== a.modelCount) return b.modelCount - a.modelCount;
      if (b.questionCount !== a.questionCount) return b.questionCount - a.questionCount;
      return a.name.localeCompare(b.name, 'ko');
    });

    const regionQuestions = Array.from(agg.regionQuestions.values())
      .map((q) => ({
        slug: q.slug,
        text: q.text,
        hasPage: q.hasPage,
        modelCount: q.models.size,
        placeCount: q.placeNames.size,
      }))
      .sort((a, b) => {
        if (b.modelCount !== a.modelCount) return b.modelCount - a.modelCount;
        if (b.placeCount !== a.placeCount) return b.placeCount - a.placeCount;
        return a.text.localeCompare(b.text, 'ko');
      });

    const regionMarkets = (marketsByRegion.get(region) || [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'));

    cities.push({
      region,
      area: regionToArea(region),
      name: region,
      displayName,
      slug,
      modelCount: agg.regionModels.size,
      questionCount: regionQuestions.length,
      places: regionPlaces,
      questions: regionQuestions,
      markets: regionMarkets,
      center: regionCenters[region] || null,
    });
  }

  // 정렬: 말한 AI 수 -> 나온 질문 수 -> 이름
  cities.sort((a, b) => {
    if (b.modelCount !== a.modelCount) return b.modelCount - a.modelCount;
    if (b.questionCount !== a.questionCount) return b.questionCount - a.questionCount;
    return a.displayName.localeCompare(b.displayName, 'ko');
  });

  // 4) 질문별 추천 장소 목록 구성 (places.csv에 있는 장소만 포함)
  const citiesByRegion = new Map(cities.map((c) => [c.region, c]));
  const questionPlacesMap = new Map(questions.map((q) => [q.slug, new Map()]));
  let weekPlacesNotInCsv = 0;
  let weekPairsSkippedNoPlace = 0;

  for (const wp of Array.isArray(week.places) ? week.places : []) {
    if (!wp || !wp.name) continue;
    const regionSet = placeToRegions.get(wp.name);
    const mappedCities = regionSet
      ? Array.from(regionSet)
          .map((reg) => citiesByRegion.get(reg))
          .filter(Boolean)
      : [];
    if (mappedCities.length === 0) {
      weekPlacesNotInCsv++;
      weekPairsSkippedNoPlace += (wp.mentions || []).filter(
        (m) => m && m.question && questionPlacesMap.has(m.question)
      ).length;
      continue;
    }

    const placeMeta = mappedCities
      .map((c) => (c.places || []).find((cp) => cp.name === wp.name))
      .find(Boolean);

    for (const m of wp.mentions || []) {
      if (!m || !m.question) continue;
      const qPlaceMap = questionPlacesMap.get(m.question);
      if (!qPlaceMap) continue;
      const modelSet = new Set();
      for (const mod of m.models || []) {
        if (mod) modelSet.add(mod);
      }
      if (!qPlaceMap.has(wp.name)) {
        qPlaceMap.set(wp.name, {
          name: wp.name,
          slug: wp.slug || wp.name,
          kind: (placeMeta && placeMeta.kind) || '',
          marketName: (placeMeta && placeMeta.marketName) || '',
          marketKind: (placeMeta && placeMeta.marketKind) || '',
          models: modelSet,
          cities: mappedCities,
        });
      } else {
        const existing = qPlaceMap.get(wp.name);
        for (const mod of modelSet) existing.models.add(mod);
      }
    }
  }

  const enrichedQuestions = questions.map((q) => {
    const qPlaceMap = questionPlacesMap.get(q.slug) || new Map();
    const places = Array.from(qPlaceMap.values())
      .map((entry) => ({
        name: entry.name,
        slug: entry.slug,
        kind: entry.kind,
        marketName: entry.marketName,
        marketKind: entry.marketKind,
        modelCount: entry.models.size,
        cities: entry.cities,
      }))
      .sort((a, b) => {
        if (b.modelCount !== a.modelCount) return b.modelCount - a.modelCount;
        return a.name.localeCompare(b.name, 'ko');
      });
    return {
      slug: q.slug,
      text: q.text,
      places,
    };
  });

  const questionTexts = Object.fromEntries(enrichedQuestions.map((q) => [q.slug, q.text]));

  // 5) 151개 시·군 표(towns.csv)와 침묵 집계(silence.json) 결합
  const silenceRaw =
    silenceJsonPath && fs.existsSync(silenceJsonPath)
      ? JSON.parse(fs.readFileSync(silenceJsonPath, 'utf8'))
      : {
          weeks: [],
          answers: 0,
          models: modelsCount,
          questions: enrichedQuestions.length,
          found: [],
        };
  const foundEntries = Array.isArray(silenceRaw.found) ? silenceRaw.found : [];
  const foundWeekByRegion = new Map(
    foundEntries
      .filter((f) => f && f.region)
      .map((f) => [String(f.region).trim(), String(f.week || '').trim()])
  );

  const towns = [];
  if (townsCsvPath && fs.existsSync(townsCsvPath)) {
    const townsRows = parseCSV(fs.readFileSync(townsCsvPath, 'utf8'));
    const townsHeader = (townsRows[0] || []).map((h) => h.trim());
    const colTRegion = townsHeader.indexOf('region');
    const colTExample = townsHeader.indexOf('example');
    const colTPatterns = townsHeader.indexOf('name_patterns');
    const colTPlaces = townsHeader.indexOf('places');
    const usedTownSlugs = new Set();

    for (let i = 1; i < townsRows.length; i++) {
      const r = townsRows[i];
      if (!r || r.every((c) => !c || !c.trim())) continue;
      const region = colTRegion >= 0 ? (r[colTRegion] || '').trim() : '';
      if (!region) continue;
      const example = colTExample >= 0 ? (r[colTExample] || '').trim() : '';
      const namePatterns = colTPatterns >= 0 ? (r[colTPatterns] || '').trim() : '';
      const placesRaw = colTPlaces >= 0 ? (r[colTPlaces] || '').trim() : '';
      const foundWeek = foundWeekByRegion.get(region) || null;
      const silent = Boolean(namePatterns) && !foundWeek;

      let slug = slugifyRegion(region);
      if (usedTownSlugs.has(slug)) {
        let suffix = 2;
        while (usedTownSlugs.has(`${slug}-${suffix}`)) suffix++;
        slug = `${slug}-${suffix}`;
      }
      usedTownSlugs.add(slug);

      const displayName = formatRegionDisplayName(region);
      const townMarkets = (marketsByRegion.get(region) || [])
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      const linkedCity = citiesByRegion.get(region) || null;

      towns.push({
        region,
        province: region.split(/\s+/)[0] || '',
        displayName,
        slug,
        silent,
        foundWeek,
        tracked: Boolean(namePatterns),
        example,
        namePatterns,
        places: placesRaw,
        markets: townMarkets,
        citySlug: linkedCity ? linkedCity.slug : null,
      });
    }
  }

  const silentTowns = towns.filter((t) => t.silent);
  const silentWithMarketCount = silentTowns.filter((t) => t.markets.length > 0).length;
  const silence = {
    weeks: Array.isArray(silenceRaw.weeks) ? silenceRaw.weeks.slice() : [],
    answers: Number(silenceRaw.answers) || 0,
    models: Number(silenceRaw.models) || modelsCount,
    questions: Number(silenceRaw.questions) || enrichedQuestions.length,
    found: foundEntries.map((f) => ({ region: f.region, week: f.week })),
    silentCount: silentTowns.length,
    silentWithMarketCount,
    totalTowns: towns.length,
  };

  return {
    sourceUrl,
    weekStart,
    models,
    modelsCount,
    questions: enrichedQuestions,
    questionsCount: enrichedQuestions.length,
    questionTexts,
    marketTalk,
    marketTalkText,
    findingShortText,
    hasDraftNote,
    dataDate: stats.dataDate || '2026-11-09',
    csvStats: stats,
    fixStats,
    placesStats: {
      totalRows: placesTotalRows,
      skippedRows: placesSkippedRows,
      unmatchedRows: placesUnmatchedRows,
      weekPlacesNotInCsv,
      weekPairsSkippedNoPlace,
    },
    cities,
    towns,
    silence,
  };
}

function buildBrowserJangnalBundle(srcPath) {
  const source = fs.readFileSync(srcPath, 'utf8');
  const exportNames = [];
  const stripped = source
    .replace(/^export\s+function\s+(\w+)/gm, (_, fnName) => {
      exportNames.push(fnName);
      return `function ${fnName}`;
    })
    .replace(/^export\s+const\s+(\w+)/gm, (_, constName) => {
      exportNames.push(constName);
      return `const ${constName}`;
    });
  return `// Auto-generated from src/jangnal.mjs by build.mjs
(function (global) {
${stripped}
  global.Jangnal = {
    ${exportNames.join(',\n    ')}
  };
})(typeof window !== 'undefined' ? window : globalThis);
`;
}

function writeFileEnsuringDir(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildSitemapXml({ siteUrl, basePath, dates, cities, questions = [], towns = [] }) {
  const origin = `${siteUrl}${basePath}`;
  const urls = [
    `${origin}/`,
    `${origin}/road/`,
    ...dates.map((d) => `${origin}/d/${d}/`),
    ...cities.map((c) => `${origin}/city/${c.slug}/`),
    `${origin}/q/`,
    ...questions.map((q) => `${origin}/q/${q.slug}/`),
    ...(towns.length > 0
      ? [`${origin}/town/`, ...towns.map((t) => `${origin}/town/${t.slug}/`)]
      : []),
  ];
  const entries = urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

function buildRobotsTxt({ siteUrl, basePath }) {
  return `User-agent: *
Allow: /
Sitemap: ${siteUrl}${basePath}/sitemap.xml
`;
}

export function generateSiteFiles({
  weekJsonPath = path.join(__dirname, 'data/genrank/week.json'),
  placesCsvPath = path.join(__dirname, 'data/places.csv'),
  marketCsvPath = path.join(__dirname, 'data/market/market_cp949.csv'),
  marketFixesCsvPath = path.join(__dirname, 'data/market_fixes.csv'),
  townsCsvPath = path.join(__dirname, 'data/towns.csv'),
  silenceJsonPath = path.join(__dirname, 'data/genrank/silence.json'),
  todayStr = process.env.BUILD_DATE || getTodayKST(),
  pastDays = 30,
  futureDays = 60,
  minDate = '2026-12-25',
  basePath: rawBasePath = process.env.BASE_PATH || '',
  siteUrl: rawSiteUrl = process.env.SITE_URL || 'http://localhost:8080',
  ogDir = path.join(__dirname, 'og'),
} = {}) {
  const basePath = normalizeBasePath(rawBasePath);
  const siteUrl = normalizeSiteUrl(rawSiteUrl);
  const dataset = loadDataset({
    weekJsonPath,
    placesCsvPath,
    marketCsvPath,
    marketFixesCsvPath,
    townsCsvPath,
    silenceJsonPath,
  });

  const { dates, startDate, endDate } = buildDateRange(todayStr, {
    pastDays,
    futureDays,
    minDate,
  });

  const files = new Map();

  // 1) CSS (글꼴 주소에 BASE_PATH 반영) 및 JS 자산
  const cssRaw = fs.readFileSync(path.join(__dirname, 'src/style.css'), 'utf8');
  const cssBuilt = buildInlineCss(cssRaw, basePath);
  files.set('style.css', cssBuilt);

  files.set('favicon.svg', fs.readFileSync(path.join(__dirname, 'src/favicon.svg'), 'utf8'));
  files.set('app.js', fs.readFileSync(path.join(__dirname, 'src/app.js'), 'utf8'));
  files.set(
    'jangnal.js',
    buildBrowserJangnalBundle(path.join(__dirname, 'src/jangnal.mjs'))
  );

  const clientData = {
    sourceUrl: dataset.sourceUrl,
    weekStart: dataset.weekStart,
    modelsCount: dataset.modelsCount,
    dataDate: dataset.dataDate,
    hasDraftNote: dataset.hasDraftNote,
    questionTexts: dataset.questionTexts,
    cities: dataset.cities.map((c) => ({
      region: c.region,
      area: c.area,
      displayName: c.displayName,
      slug: c.slug,
      modelCount: c.modelCount,
      questionCount: c.questionCount,
      places: c.places.map((p) => ({
        name: p.name,
        slug: p.slug,
        kind: p.kind,
        mentions: p.mentions,
      })),
      markets: c.markets.map((m) => {
        const entry = {
          name: m.name,
          cycle: m.cycle,
          slots: m.slots,
          address: m.address,
          parking: m.parking,
        };
        if (Number.isFinite(m.lat) && Number.isFinite(m.lon)) {
          entry.lat = m.lat;
          entry.lon = m.lon;
        }
        if (m.forceCheck) {
          entry.forceCheck = true;
          entry.forceCheckReason = m.forceCheckReason || '다른 안내로 확인 안 됨';
        }
        return entry;
      }),
    })),
    silence: {
      weeks: dataset.silence.weeks,
      answers: dataset.silence.answers,
      models: dataset.silence.models,
      questions: dataset.silence.questions,
      silentCount: dataset.silence.silentCount,
      silentWithMarketCount: dataset.silence.silentWithMarketCount,
      totalTowns: dataset.silence.totalTowns,
    },
    towns: dataset.towns.map((t) => {
      const entry = {
        region: t.region,
        displayName: t.displayName,
        slug: t.slug,
        silent: t.silent,
        example: t.example,
        markets: t.markets.map((m) => {
          const mEntry = {
            name: m.name,
            cycle: m.cycle,
            slots: m.slots,
          };
          if (m.forceCheck) {
            mEntry.forceCheck = true;
            mEntry.forceCheckReason = m.forceCheckReason || '다른 안내로 확인 안 됨';
          }
          return mEntry;
        }),
      };
      if (t.foundWeek) entry.foundWeek = t.foundWeek;
      if (t.citySlug) entry.citySlug = t.citySlug;
      return entry;
    }),
  };
  files.set('data.js', `window.__JANGNAL_DATA__ = ${JSON.stringify(clientData)};\n`);

  // 2) 첫 화면 (오늘 KST)
  files.set(
    'index.html',
    renderDayPage({
      dateStr: todayStr,
      cities: dataset.cities,
      towns: dataset.towns,
      silence: dataset.silence,
      modelsCount: dataset.modelsCount,
      questionsCount: dataset.questionsCount,
      weekStart: dataset.weekStart,
      sourceUrl: dataset.sourceUrl,
      dataDate: dataset.dataDate,
      hasDraftNote: dataset.hasDraftNote,
      basePath,
      siteUrl,
      startDate,
      endDate,
      isHome: true,
      marketTalk: dataset.marketTalk,
      marketTalkText: dataset.marketTalkText,
      findingShortText: dataset.findingShortText,
      questionTexts: dataset.questionTexts,
      inlineCss: cssBuilt,
    })
  );

  // 3) 날짜별 정적 HTML (30일 전~60일 뒤, 2026-12-25 이후)
  for (const dateStr of dates) {
    files.set(
      `d/${dateStr}/index.html`,
      renderDayPage({
        dateStr,
        cities: dataset.cities,
        modelsCount: dataset.modelsCount,
        questionsCount: dataset.questionsCount,
        weekStart: dataset.weekStart,
        sourceUrl: dataset.sourceUrl,
        dataDate: dataset.dataDate,
        hasDraftNote: dataset.hasDraftNote,
        basePath,
        siteUrl,
        startDate,
        endDate,
        isHome: false,
        marketTalk: dataset.marketTalk,
        marketTalkText: dataset.marketTalkText,
        findingShortText: dataset.findingShortText,
        questionTexts: dataset.questionTexts,
        inlineCss: cssBuilt,
      })
    );
  }

  // 3-b) 장돌뱅이 길 (/road/)
  files.set(
    'road/index.html',
    renderRoadPage({
      todayStr,
      cities: dataset.cities,
      weekStart: dataset.weekStart,
      sourceUrl: dataset.sourceUrl,
      dataDate: dataset.dataDate,
      hasDraftNote: dataset.hasDraftNote,
      basePath,
      siteUrl,
      startDate,
      endDate,
      questionTexts: dataset.questionTexts,
      inlineCss: cssBuilt,
    })
  );

  // 4) 지역별 정적 HTML
  for (const city of dataset.cities) {
    const hasCityOgImage =
      fs.existsSync(path.join(ogDir, `${city.slug}.png`)) ||
      fs.existsSync(path.join(__dirname, 'dist', 'og', `${city.slug}.png`));
    files.set(
      `city/${city.slug}/index.html`,
      renderCityPage({
        city,
        cities: dataset.cities,
        todayStr,
        modelsCount: dataset.modelsCount,
        weekStart: dataset.weekStart,
        sourceUrl: dataset.sourceUrl,
        dataDate: dataset.dataDate,
        hasDraftNote: dataset.hasDraftNote,
        basePath,
        siteUrl,
        startDate,
        endDate,
        hasCityOgImage,
        questionTexts: dataset.questionTexts,
        inlineCss: cssBuilt,
      })
    );
  }

  // 5) 질문 목록 (/q/) 및 질문별 정적 HTML (/q/<slug>/)
  files.set(
    'q/index.html',
    renderQuestionsIndexPage({
      questions: dataset.questions,
      modelsCount: dataset.modelsCount,
      weekStart: dataset.weekStart,
      sourceUrl: dataset.sourceUrl,
      dataDate: dataset.dataDate,
      hasDraftNote: dataset.hasDraftNote,
      basePath,
      siteUrl,
    })
  );

  for (const question of dataset.questions) {
    files.set(
      `q/${question.slug}/index.html`,
      renderQuestionPage({
        question,
        todayStr,
        modelsCount: dataset.modelsCount,
        weekStart: dataset.weekStart,
        sourceUrl: dataset.sourceUrl,
        dataDate: dataset.dataDate,
        hasDraftNote: dataset.hasDraftNote,
        basePath,
        siteUrl,
        startDate,
        endDate,
      })
    );
  }

  // 5-b) 고장 목록 (/town/) 및 고장별 정적 HTML (/town/<slug>/)
  if (dataset.towns.length > 0) {
    files.set(
      'town/index.html',
      renderTownsIndexPage({
        towns: dataset.towns,
        silence: dataset.silence,
        weekStart: dataset.weekStart,
        sourceUrl: dataset.sourceUrl,
        dataDate: dataset.dataDate,
        hasDraftNote: dataset.hasDraftNote,
        basePath,
        siteUrl,
        inlineCss: cssBuilt,
      })
    );
    for (const town of dataset.towns) {
      files.set(
        `town/${town.slug}/index.html`,
        renderTownPage({
          town,
          silence: dataset.silence,
          todayStr,
          weekStart: dataset.weekStart,
          sourceUrl: dataset.sourceUrl,
          dataDate: dataset.dataDate,
          hasDraftNote: dataset.hasDraftNote,
          basePath,
          siteUrl,
          startDate,
          endDate,
          inlineCss: cssBuilt,
        })
      );
    }
  }

  // 6) 404.html, sitemap.xml, robots.txt
  files.set(
    '404.html',
    renderNotFoundPage({
      weekStart: dataset.weekStart,
      sourceUrl: dataset.sourceUrl,
      dataDate: dataset.dataDate,
      hasDraftNote: dataset.hasDraftNote,
      basePath,
      siteUrl,
      inlineCss: cssBuilt,
    })
  );
  files.set(
    'sitemap.xml',
    buildSitemapXml({
      siteUrl,
      basePath,
      dates,
      cities: dataset.cities,
      questions: dataset.questions,
      towns: dataset.towns,
    })
  );
  files.set('robots.txt', buildRobotsTxt({ siteUrl, basePath }));

  return {
    files,
    dataset,
    dates,
    startDate,
    endDate,
    basePath,
    siteUrl,
  };
}

export function buildSite({
  outDir = path.join(__dirname, 'dist'),
  weekJsonPath = path.join(__dirname, 'data/genrank/week.json'),
  placesCsvPath = path.join(__dirname, 'data/places.csv'),
  marketCsvPath = path.join(__dirname, 'data/market/market_cp949.csv'),
  marketFixesCsvPath = path.join(__dirname, 'data/market_fixes.csv'),
  townsCsvPath = path.join(__dirname, 'data/towns.csv'),
  silenceJsonPath = path.join(__dirname, 'data/genrank/silence.json'),
  todayStr = process.env.BUILD_DATE || getTodayKST(),
  pastDays = 30,
  futureDays = 60,
  minDate = '2026-12-25',
  basePath = process.env.BASE_PATH || '',
  siteUrl = process.env.SITE_URL || 'http://localhost:8080',
  fontsSrcDir = path.join(__dirname, 'fonts'),
  ogSrcDir = path.join(__dirname, 'og'),
} = {}) {
  const generated = generateSiteFiles({
    weekJsonPath,
    placesCsvPath,
    marketCsvPath,
    marketFixesCsvPath,
    townsCsvPath,
    silenceJsonPath,
    todayStr,
    pastDays,
    futureDays,
    minDate,
    basePath,
    siteUrl,
    ogDir: ogSrcDir,
  });

  // 앞서 만든 dist를 비우고 새로 쓴다 (지난 판의 글꼴·날짜 쪽이 남지 않게)
  if (fs.existsSync(path.join(outDir, 'index.html'))) fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // 1) 정적 HTML·CSS·JS·XML·TXT 출력
  for (const [relPath, content] of generated.files.entries()) {
    writeFileEnsuringDir(path.join(outDir, relPath), content);
  }

  // 2) 글꼴 복사 (fonts/*.woff2 없으면 경고만 찍고 계속)
  const missingFonts = [];
  let copiedFontsCount = 0;
  if (!fs.existsSync(fontsSrcDir)) {
    for (const f of EXPECTED_WOFF2_FONTS) missingFonts.push(f);
    console.warn(
      `[경고] 글꼴 폴더가 없습니다(${fontsSrcDir}). 필요한 파일: ${EXPECTED_WOFF2_FONTS.join(', ')}`
    );
  } else {
    const fontsOutDir = path.join(outDir, 'fonts');
    fs.mkdirSync(fontsOutDir, { recursive: true });
    for (const expected of EXPECTED_WOFF2_FONTS) {
      const srcFile = path.join(fontsSrcDir, expected);
      if (!fs.existsSync(srcFile)) {
        missingFonts.push(expected);
        console.warn(`[경고] 글꼴 파일이 없습니다: ${srcFile}`);
      }
    }
    const fontFiles = fs
      .readdirSync(fontsSrcDir)
      .filter((f) => /\.woff2$/i.test(f));
    for (const f of fontFiles) {
      fs.copyFileSync(path.join(fontsSrcDir, f), path.join(fontsOutDir, f));
      copiedFontsCount++;
    }
  }

  // 3) og 이미지가 있으면 복사
  let copiedOgCount = 0;
  if (fs.existsSync(ogSrcDir)) {
    const ogOutDir = path.join(outDir, 'og');
    fs.mkdirSync(ogOutDir, { recursive: true });
    const ogFiles = fs.readdirSync(ogSrcDir).filter((f) => /\.png$/i.test(f));
    for (const f of ogFiles) {
      fs.copyFileSync(path.join(ogSrcDir, f), path.join(ogOutDir, f));
      copiedOgCount++;
    }
  }

  const withMarketCount = generated.dataset.cities.filter((c) => c.markets.length > 0).length;
  const withoutMarketCount = generated.dataset.cities.length - withMarketCount;
  const htmlPagesCount = Array.from(generated.files.keys()).filter((k) =>
    k.endsWith('.html')
  ).length;

  return {
    todayStr,
    startDate: generated.startDate,
    endDate: generated.endDate,
    basePath: generated.basePath,
    siteUrl: generated.siteUrl,
    daysCount: generated.dates.length,
    citiesCount: generated.dataset.cities.length,
    withMarketCount,
    withoutMarketCount,
    htmlPagesCount,
    fontFilesCount: copiedFontsCount,
    missingFonts,
    copiedOgCount,
    csvStats: generated.dataset.csvStats,
    fixStats: generated.dataset.fixStats,
    placesStats: generated.dataset.placesStats,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const summary = buildSite();
  console.log(
    `빌드 완료: 기준일 ${summary.todayStr} (${summary.startDate} ~ ${summary.endDate}, ${summary.daysCount}일), 지역 ${summary.citiesCount}곳(장날 있음 ${summary.withMarketCount} / 없음 ${summary.withoutMarketCount}), HTML ${summary.htmlPagesCount}쪽, 글꼴 ${summary.fontFilesCount}개`
  );
  console.log(
    `시장 CSV: 전체 ${summary.csvStats.totalRows}줄 / 매일 제외 ${summary.csvStats.dailyCount}줄 / 장날 ${summary.csvStats.periodicCount}곳 / 건너뛴 줄 ${summary.csvStats.skippedRows}줄`
  );
  if (summary.fixStats && summary.fixStats.totalRows > 0) {
    console.log(
      `장날 바로잡기: 전체 ${summary.fixStats.totalRows}줄 (fix ${summary.fixStats.fixCount} / check ${summary.fixStats.checkCount} / add ${summary.fixStats.addCount} / drop ${summary.fixStats.dropCount} / addr ${summary.fixStats.addrCount})`
    );
  }
  if (summary.placesStats.skippedRows > 0 || summary.placesStats.unmatchedRows > 0) {
    console.log(
      `장소 CSV: 전체 ${summary.placesStats.totalRows}줄 / 건너뛴 줄 ${summary.placesStats.skippedRows}줄 / 미매칭 ${summary.placesStats.unmatchedRows}줄`
    );
  }
}

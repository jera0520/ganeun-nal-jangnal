// 순수 JS 장날 계산·지역 열쇠·좌표 거리·음력·ICS 모듈 (Node와 브라우저 공용)

const WEEKDAYS_SHORT = ['일', '월', '화', '수', '목', '금', '토'];
const WEEKDAYS_LONG = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

const SOLAR_HOLIDAYS = {
  '01-01': '신정',
  '03-01': '삼일절',
  '05-05': '어린이날',
  '06-06': '현충일',
  '08-15': '광복절',
  '10-03': '개천절',
  '10-09': '한글날',
  '12-25': '성탄절',
};

// 2026~2027 대체공휴일
const SUBSTITUTE_HOLIDAYS = {
  '2026-03-02': '삼일절 대체공휴일',
  '2026-05-25': '부처님오신날 대체공휴일',
  '2026-08-17': '광복절 대체공휴일',
  '2026-10-05': '개천절 대체공휴일',
  '2027-02-09': '설 대체공휴일',
  '2027-08-16': '광복절 대체공휴일',
  '2027-10-04': '개천절 대체공휴일',
  '2027-10-11': '한글날 대체공휴일',
  '2027-12-27': '성탄절 대체공휴일',
};

const PROVINCE_SHORT = {
  강원특별자치도: '강원',
  강원도: '강원',
  경기도: '경기',
  경상북도: '경북',
  경상남도: '경남',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북',
  전라북도: '전북',
  전라남도: '전남',
  제주특별자치도: '제주',
  제주도: '제주',
};

const METRO_SHORT = {
  서울특별시: '서울',
  부산광역시: '부산',
  대구광역시: '대구',
  인천광역시: '인천',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
};

const METRO_SHORT_SET = new Set(Object.values(METRO_SHORT));
const AMBIGUOUS_SHORT_NAMES = new Set(['고성', '광주']);

const REGION_AREAS = [
  { id: 'all', label: '전국' },
  { id: 'sudogwon', label: '수도권' },
  { id: 'gangwon', label: '강원' },
  { id: 'chungcheong', label: '충청' },
  { id: 'jeolla', label: '전라' },
  { id: 'gyeongsang', label: '경상' },
  { id: 'jeju', label: '제주' },
];

const REGION_AREA_BY_PREFIX = {
  서울: 'sudogwon',
  인천: 'sudogwon',
  경기: 'sudogwon',
  강원: 'gangwon',
  충북: 'chungcheong',
  충남: 'chungcheong',
  대전: 'chungcheong',
  세종: 'chungcheong',
  전북: 'jeolla',
  전남: 'jeolla',
  광주: 'jeolla',
  경북: 'gyeongsang',
  경남: 'gyeongsang',
  대구: 'gyeongsang',
  부산: 'gyeongsang',
  울산: 'gyeongsang',
  제주: 'jeju',
};

const QUESTION_SEASONS = {
  'cultural-best-general-3': {
    id: 'cherry',
    label: '벚꽃철',
    startMonth: 3,
    startDay: 20,
    endMonth: 4,
    endDay: 20,
  },
  'travel-mountains-best-general': {
    id: 'autumn',
    label: '단풍철',
    startMonth: 10,
    startDay: 1,
    endMonth: 11,
    endDay: 20,
  },
  'travel-mountains-best-general-2': {
    id: 'winter',
    label: '겨울철',
    startMonth: 12,
    startDay: 1,
    endMonth: 2,
    endDay: 29,
  },
  'cultural-best-general-5': {
    id: 'winter',
    label: '겨울철',
    startMonth: 12,
    startDay: 1,
    endMonth: 2,
    endDay: 29,
  },
};

const REGION_SLUGS = {
  서울: 'seoul',
  부산: 'busan',
  대구: 'daegu',
  인천: 'incheon',
  광주: 'gwangju',
  대전: 'daejeon',
  울산: 'ulsan',
  세종: 'sejong',
  '울산 울주군': 'ulsan-ulju',
  '인천 강화군': 'incheon-ganghwa',
  '대구 군위군': 'daegu-gunwi',
  '대구 달성군': 'daegu-dalseong',
  '부산 기장군': 'busan-gijang',
  '강원 강릉시': 'gangneung',
  '강원 고성군': 'gangwon-goseong',
  '강원 동해시': 'donghae',
  '강원 삼척시': 'samcheok',
  '강원 속초시': 'sokcho',
  '강원 양양군': 'yangyang',
  '강원 원주시': 'wonju',
  '강원 정선군': 'jeongseon',
  '강원 철원군': 'cheorwon',
  '강원 춘천시': 'chuncheon',
  '강원 태백시': 'taebaek',
  '강원 평창군': 'pyeongchang',
  '강원 화천군': 'hwacheon',
  '강원 횡성군': 'hoengseong',
  '경기 가평군': 'gapyeong',
  '경기 고양시': 'goyang',
  '경기 광주시': 'gyeonggi-gwangju',
  '경기 수원시': 'suwon',
  '경기 안성시': 'anseong',
  '경기 양평군': 'yangpyeong',
  '경기 용인시': 'yongin',
  '경기 파주시': 'paju',
  '경기 포천시': 'pocheon',
  '경기 하남시': 'hanam',
  '경기 화성시': 'hwaseong',
  '경남 고성군': 'gyeongnam-goseong',
  '경남 남해군': 'namhae',
  '경남 밀양시': 'miryang',
  '경남 진주시': 'jinju',
  '경남 창원시': 'changwon',
  '경남 통영시': 'tongyeong',
  '경남 하동군': 'hadong',
  '경남 합천군': 'hapcheon',
  '경북 경주시': 'gyeongju',
  '경북 고령군': 'goryeong',
  '경북 구미시': 'gumi',
  '경북 김천시': 'gimcheon',
  '경북 봉화군': 'bonghwa',
  '경북 안동시': 'andong',
  '경북 영덕군': 'yeongdeok',
  '경북 영주시': 'yeongju',
  '경북 울릉군': 'ulleung',
  '경북 청송군': 'cheongsong',
  '경북 칠곡군': 'chilgok',
  '전남 구례군': 'gurye',
  '전남 나주시': 'naju',
  '전남 담양군': 'damyang',
  '전남 목포시': 'mokpo',
  '전남 보성군': 'boseong',
  '전남 순천시': 'suncheon',
  '전남 신안군': 'sinan',
  '전남 여수시': 'yeosu',
  '전남 완도군': 'wando',
  '전남 장성군': 'jangseong',
  '전남 함평군': 'hampyeong',
  '전북 군산시': 'gunsan',
  '전북 무주군': 'muju',
  '전북 부안군': 'buan',
  '전북 순창군': 'sunchang',
  '전북 전주시': 'jeonju',
  '전북 정읍시': 'jeongeup',
  '제주 서귀포시': 'seogwipo',
  '제주 제주시': 'jeju',
  '충남 공주시': 'gongju',
  '충남 논산시': 'nonsan',
  '충남 보령시': 'boryeong',
  '충남 부여군': 'buyeo',
  '충남 서천군': 'seocheon',
  '충남 아산시': 'asan',
  '충남 천안시': 'cheonan',
  '충남 청양군': 'cheongyang',
  '충남 태안군': 'taean',
  '충북 단양군': 'danyang',
  '충북 영동군': 'yeongdong',
  '충북 제천시': 'jecheon',
  '충북 청주시': 'cheongju',
};

const INITIALS = [
  'g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's',
  'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h',
];
const MEDIALS = [
  'a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa',
  'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i',
];
const FINALS = [
  '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'l',
  'l', 'l', 'l', 'l', 'l', 'l', 'm', 'p', 'p', 't',
  't', 'ng', 't', 't', 'k', 't', 'p', 't',
];

const lunarFormatterCache = (() => {
  try {
    return new Intl.DateTimeFormat('ko-KR-u-ca-dangi', {
      month: 'numeric',
      day: 'numeric',
      timeZone: 'Asia/Seoul',
    });
  } catch {
    return null;
  }
})();

export function normalizeBasePath(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed === '/') return '';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLead.replace(/\/+$/, '');
}

export function normalizeSiteUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'http://localhost:8080';
  return trimmed.replace(/\/+$/, '');
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function parseDateStr(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatDateStr(year, month, day) {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

export function addDays(dateStr, delta) {
  const parsed = parseDateStr(dateStr);
  if (!parsed) throw new Error(`잘못된 날짜: ${dateStr}`);
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + delta));
  return formatDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function diffDays(fromDateStr, toDateStr) {
  const a = parseDateStr(fromDateStr);
  const b = parseDateStr(toDateStr);
  if (!a || !b) return NaN;
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86400000);
}

export function buildDateRange(
  todayStr,
  { pastDays = 30, futureDays = 60, minDate = '2026-12-25' } = {}
) {
  const rawStart = addDays(todayStr, -pastDays);
  const startDate = minDate && rawStart < minDate ? minDate : rawStart;
  const endDate = addDays(todayStr, futureDays);
  const dates = [];
  let cur = startDate;
  while (cur <= endDate) {
    dates.push(cur);
    cur = addDays(cur, 1);
  }
  return { dates, startDate, endDate };
}

export function getStaleDataMessage(weekStart, todayStr) {
  const parsedWeek = parseDateStr(weekStart);
  const age = diffDays(weekStart, todayStr);
  if (!parsedWeek || !Number.isFinite(age) || age <= 15) return '';
  return `새 주 자료를 아직 받지 못했습니다. ${parsedWeek.month}월 ${parsedWeek.day}일 주 답입니다.`;
}

export function getRegionAreas() {
  return REGION_AREAS.slice();
}

export function getAreaLabel(areaId) {
  const found = REGION_AREAS.find((a) => a.id === areaId);
  return found ? found.label : '전국';
}

export function regionToArea(region) {
  const prefix = String(region || '').trim().split(/\s+/)[0] || '';
  return REGION_AREA_BY_PREFIX[prefix] || '';
}

export function getQuestionSeason(questionSlug) {
  if (!questionSlug) return null;
  if (Object.prototype.hasOwnProperty.call(QUESTION_SEASONS, questionSlug)) {
    return QUESTION_SEASONS[questionSlug];
  }
  return null;
}

export function isDateInSeason(season, dateStr) {
  if (!season) return true;
  const parsed = parseDateStr(dateStr);
  if (!parsed) return true;
  const md = parsed.month * 100 + parsed.day;
  const start = season.startMonth * 100 + season.startDay;
  const end = season.endMonth * 100 + season.endDay;
  if (start <= end) {
    return md >= start && md <= end;
  }
  return md >= start || md <= end;
}

export function getPlaceSeasonInfo(place, dateStr) {
  const mentions = Array.isArray(place && place.mentions) ? place.mentions : [];
  const qSlugs = [];
  for (const m of mentions) {
    const q = m && (m.q || m.question);
    if (q) qSlugs.push(q);
  }
  if (qSlugs.length === 0 && Array.isArray(place && place.questions)) {
    for (const q of place.questions) {
      if (q) qSlugs.push(q);
    }
  }
  if (qSlugs.length === 0) {
    return { inSeason: true, seasonLabels: [] };
  }
  const seasons = [];
  for (const q of qSlugs) {
    const s = getQuestionSeason(q);
    if (!s) {
      return { inSeason: true, seasonLabels: [] };
    }
    seasons.push(s);
  }
  const inSeason = dateStr
    ? seasons.some((s) => isDateInSeason(s, dateStr))
    : true;
  const seen = new Set();
  const seasonLabels = [];
  for (const s of seasons) {
    if (!seen.has(s.label)) {
      seen.add(s.label);
      seasonLabels.push(s.label);
    }
  }
  return { inSeason, seasonLabels };
}

export function pickPlaceTopQuestion(place, dateStr = null, questionTexts = null) {
  const mentions = Array.isArray(place && place.mentions) ? place.mentions : [];
  if (mentions.length === 0) return null;
  const getText = (slug) => {
    if (!questionTexts) return '';
    if (typeof questionTexts.get === 'function') return questionTexts.get(slug) || '';
    return Object.prototype.hasOwnProperty.call(questionTexts, slug) ? questionTexts[slug] || '' : '';
  };
  const hasCatalog = Boolean(
    questionTexts &&
      (typeof questionTexts.size === 'number'
        ? questionTexts.size > 0
        : Object.keys(questionTexts).length > 0)
  );
  const counts = new Map();
  for (const m of mentions) {
    const slug = m && (m.q || m.question);
    if (!slug) continue;
    if (hasCatalog && !getText(slug)) continue;
    let set = counts.get(slug);
    if (!set) {
      set = new Set();
      counts.set(slug, set);
    }
    const mods = (m && (m.m || m.models)) || [];
    for (const mod of mods) {
      if (mod !== null && mod !== undefined && mod !== '') set.add(mod);
    }
  }
  if (counts.size === 0) return null;
  const entries = Array.from(counts.entries()).map(([slug, set]) => ({
    slug,
    text: getText(slug) || slug,
    modelCount: set.size,
  }));
  const inSeason = dateStr
    ? entries.filter((e) => isDateInSeason(getQuestionSeason(e.slug), dateStr))
    : entries;
  const pool = inSeason.length > 0 ? inSeason : entries;
  pool.sort((a, b) => {
    if (b.modelCount !== a.modelCount) return b.modelCount - a.modelCount;
    return a.slug.localeCompare(b.slug);
  });
  return pool[0] || null;
}

export const SAVED_CITIES_KEY = 'jangnal_saved_cities';
export const SAVED_CITIES_MAX = 5;

export function checkStorageAvailable(storage) {
  if (!storage) return false;
  try {
    const probeKey = '__jangnal_storage_probe__';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

export function sanitizeSavedSlugs(raw, validSlugs = null, maxCount = SAVED_CITIES_MAX) {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  let validSet = null;
  if (validSlugs instanceof Set || validSlugs instanceof Map) {
    validSet = validSlugs;
  } else if (Array.isArray(validSlugs)) {
    validSet = new Set(validSlugs);
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string' || !item) continue;
    if (validSet && !validSet.has(item)) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function readSavedCities(storage, validSlugs = null) {
  if (!checkStorageAvailable(storage)) {
    return { ok: false, blocked: true, slugs: [] };
  }
  try {
    const raw = storage.getItem(SAVED_CITIES_KEY);
    return {
      ok: true,
      blocked: false,
      slugs: sanitizeSavedSlugs(raw, validSlugs, SAVED_CITIES_MAX),
    };
  } catch {
    return { ok: false, blocked: true, slugs: [] };
  }
}

export function toggleSavedCity(storage, slug, validSlugs = null) {
  const current = readSavedCities(storage, validSlugs);
  if (!current.ok) {
    return {
      ok: false,
      blocked: true,
      limitReached: false,
      saved: false,
      slugs: [],
      message: '이 브라우저에는 저장할 수 없습니다.',
    };
  }
  const idx = current.slugs.indexOf(slug);
  if (idx >= 0) {
    const next = current.slugs.filter((s) => s !== slug);
    try {
      storage.setItem(SAVED_CITIES_KEY, JSON.stringify(next));
      return {
        ok: true,
        blocked: false,
        limitReached: false,
        saved: false,
        slugs: next,
        message: '내 여행지에서 뺐습니다. 최대 5곳, 이 휴대폰에만 남습니다.',
      };
    } catch {
      return {
        ok: false,
        blocked: true,
        limitReached: false,
        saved: true,
        slugs: current.slugs,
        message: '이 브라우저에는 저장할 수 없습니다.',
      };
    }
  }
  if (current.slugs.length >= SAVED_CITIES_MAX) {
    return {
      ok: false,
      blocked: false,
      limitReached: true,
      saved: false,
      slugs: current.slugs,
      message: '내 여행지는 5곳까지 둘 수 있습니다. 다른 곳을 먼저 빼 주세요.',
    };
  }
  const next = [...current.slugs, slug];
  try {
    storage.setItem(SAVED_CITIES_KEY, JSON.stringify(next));
    return {
      ok: true,
      blocked: false,
      limitReached: false,
      saved: true,
      slugs: next,
      message: '내 여행지로 두었습니다. 최대 5곳, 이 휴대폰에만 남습니다.',
    };
  } catch {
    return {
      ok: false,
      blocked: true,
      limitReached: false,
      saved: false,
      slugs: current.slugs,
      message: '이 브라우저에는 저장할 수 없습니다.',
    };
  }
}

export function getSavedCitiesSummary(cities, savedSlugs, fromDateStr) {
  if (!Array.isArray(cities) || cities.length === 0) return [];
  const cityBySlug = new Map(cities.map((c) => [c.slug, c]));
  const slugs = sanitizeSavedSlugs(savedSlugs, cityBySlug, SAVED_CITIES_MAX);
  const items = slugs.map((slug) => {
    const city = cityBySlug.get(slug);
    const markets = Array.isArray(city.markets) ? city.markets : [];
    const next = markets.length > 0 ? getNextMarketDay(markets, fromDateStr) : null;
    const checkDaysBefore =
      next && next.status === 'open'
        ? getCheckDaysBefore(markets, fromDateStr, next.dateStr)
        : [];
    const checkNote = formatCheckDaysNote(checkDaysBefore, fromDateStr);
    let whenText = '이 자료에는 장날이 없음';
    if (next) {
      const p = parseDateStr(next.dateStr);
      const md = p ? `${p.month}월 ${p.day}일` : next.dateStr;
      if (next.status === 'needs_check') {
        if (next.offsetDays === 0) whenText = '오늘(확인 필요)';
        else if (next.offsetDays === 1) whenText = `내일(${md} · 확인 필요)`;
        else whenText = `${next.offsetDays}일 뒤(${md} · 확인 필요)`;
      } else if (next.offsetDays === 0) {
        whenText = '오늘 장날';
      } else if (next.offsetDays === 1) {
        whenText = checkNote ? `내일(${md} · ${checkNote})` : `내일(${md})`;
      } else {
        whenText = checkNote
          ? `${next.offsetDays}일 뒤(${md} · ${checkNote})`
          : `${next.offsetDays}일 뒤(${md})`;
      }
    }
    return {
      city,
      slug,
      next,
      offsetDays: next ? next.offsetDays : Infinity,
      status: next ? next.status : 'none',
      checkNote,
      whenText,
    };
  });
  const rankStatus = (s) => (s === 'open' ? 0 : s === 'needs_check' ? 1 : 2);
  items.sort((a, b) => {
    if (a.offsetDays !== b.offsetDays) return a.offsetDays - b.offsetDays;
    if (rankStatus(a.status) !== rankStatus(b.status)) {
      return rankStatus(a.status) - rankStatus(b.status);
    }
    return (a.city.displayName || a.city.region).localeCompare(
      b.city.displayName || b.city.region,
      'ko'
    );
  });
  return items;
}

export function getTodayKST(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

export function getWeekdayInfo(dateStr) {
  const parsed = parseDateStr(dateStr);
  if (!parsed) throw new Error(`잘못된 날짜: ${dateStr}`);
  const idx = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
  return {
    index: idx,
    short: WEEKDAYS_SHORT[idx],
    long: WEEKDAYS_LONG[idx],
  };
}

export function getLunarDate(dateStr) {
  const parsed = parseDateStr(dateStr);
  if (!parsed || !lunarFormatterCache) {
    return { month: null, day: null, isLeap: false, label: '' };
  }
  const dt = new Date(`${dateStr}T12:00:00+09:00`);
  const parts = lunarFormatterCache.formatToParts(dt);
  let monthRaw = '';
  let dayRaw = '';
  for (const p of parts) {
    if (p.type === 'month') monthRaw = p.value;
    if (p.type === 'day') dayRaw = p.value;
  }
  const isLeap = monthRaw.includes('윤') || monthRaw.includes('bis');
  const monthNum = parseInt(monthRaw.replace(/[^\d]/g, ''), 10);
  const dayNum = parseInt(dayRaw.replace(/[^\d]/g, ''), 10);
  if (!Number.isFinite(monthNum) || !Number.isFinite(dayNum)) {
    return { month: null, day: null, isLeap: false, label: '' };
  }
  const leapPrefix = isLeap ? '윤' : '';
  return {
    month: monthNum,
    day: dayNum,
    isLeap,
    label: `음력 ${leapPrefix}${monthNum}월 ${dayNum}일`,
  };
}

export function getHolidayInfo(dateStr) {
  const parsed = parseDateStr(dateStr);
  if (!parsed) {
    return {
      isHoliday: false,
      name: null,
      isMajorHolidayNeedCheck: false,
      needCheckReason: null,
    };
  }

  const mmdd = `${pad2(parsed.month)}-${pad2(parsed.day)}`;
  let name = SOLAR_HOLIDAYS[mmdd] || SUBSTITUTE_HOLIDAYS[dateStr] || null;
  let isMajorHolidayNeedCheck = false;
  let needCheckReason = null;

  // 설날(음력 1월 1일)과 앞뒤 하루, 추석(음력 8월 15일)과 앞뒤 하루 판별
  const lunar = getLunarDate(dateStr);
  const nextLunar = getLunarDate(addDays(dateStr, 1));
  const prevLunar = getLunarDate(addDays(dateStr, -1));

  if (!lunar.isLeap && lunar.month === 1 && lunar.day === 1) {
    name = '설날';
    isMajorHolidayNeedCheck = true;
    needCheckReason = '설 연휴';
  } else if (!nextLunar.isLeap && nextLunar.month === 1 && nextLunar.day === 1) {
    name = name || '설 연휴';
    isMajorHolidayNeedCheck = true;
    needCheckReason = '설 연휴';
  } else if (!prevLunar.isLeap && prevLunar.month === 1 && prevLunar.day === 1) {
    name = name || '설 연휴';
    isMajorHolidayNeedCheck = true;
    needCheckReason = '설 연휴';
  } else if (!lunar.isLeap && lunar.month === 8 && lunar.day === 15) {
    name = '추석';
    isMajorHolidayNeedCheck = true;
    needCheckReason = '추석 연휴';
  } else if (!lunar.isLeap && lunar.month === 8 && (lunar.day === 14 || lunar.day === 16)) {
    name = name || '추석 연휴';
    isMajorHolidayNeedCheck = true;
    needCheckReason = '추석 연휴';
  } else if (!lunar.isLeap && lunar.month === 4 && lunar.day === 8) {
    name = name || '부처님오신날';
  }

  return {
    isHoliday: Boolean(name),
    name,
    isMajorHolidayNeedCheck,
    needCheckReason,
  };
}

export function getDateTone(dateStr) {
  const wd = getWeekdayInfo(dateStr);
  const holiday = getHolidayInfo(dateStr);
  if (wd.index === 0 || holiday.isHoliday) return 'holiday';
  if (wd.index === 6) return 'saturday';
  return 'weekday';
}

/**
 * 주기 문자열 파싱
 * - '매일' 또는 빈 값 -> null (장날 목록에서 제외)
 * - '2일+7일' -> [2, 7]
 * - '5일+10일' -> [5, 10]
 * - '4일' -> [4]
 * - '2일+4일+7일+9일' -> [2, 4, 7, 9]
 */
export function parseCycle(cycleStr) {
  if (typeof cycleStr !== 'string') return null;
  const trimmed = cycleStr.trim();
  if (!trimmed || trimmed === '매일') return null;
  const parts = trimmed.split('+').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const slots = new Set();
  for (const p of parts) {
    const m = /^(\d+)일$/.exec(p);
    if (!m) return null;
    const num = Number(m[1]);
    if (!Number.isInteger(num) || num < 1 || num > 10) return null;
    slots.add(num);
  }
  return Array.from(slots).sort((a, b) => a - b);
}

/**
 * 특정 날짜에 시장 개장 상태 반환
 * 반환값: { status: 'open' | 'needs_check' | 'closed' | 'excluded', reason: string | null }
 */
export function getMarketStatusOnDate(cycleOrSlotsOrMarket, dateStr) {
  const isMarketObj =
    cycleOrSlotsOrMarket &&
    typeof cycleOrSlotsOrMarket === 'object' &&
    !Array.isArray(cycleOrSlotsOrMarket);
  const slots = Array.isArray(cycleOrSlotsOrMarket)
    ? cycleOrSlotsOrMarket
    : isMarketObj
      ? cycleOrSlotsOrMarket.slots || parseCycle(cycleOrSlotsOrMarket.cycle)
      : parseCycle(cycleOrSlotsOrMarket);

  if (!slots || slots.length === 0) {
    return { status: 'excluded', reason: null };
  }
  const parsed = parseDateStr(dateStr);
  if (!parsed) throw new Error(`잘못된 날짜: ${dateStr}`);

  const { day } = parsed;
  const daySlot = day % 10 === 0 ? 10 : day % 10;
  if (!slots.includes(daySlot)) {
    return { status: 'closed', reason: null };
  }

  if (isMarketObj && cycleOrSlotsOrMarket.forceCheck) {
    return {
      status: 'needs_check',
      reason: cycleOrSlotsOrMarket.forceCheckReason || '다른 안내로 확인 안 됨',
    };
  }

  const holiday = getHolidayInfo(dateStr);
  if (holiday.isMajorHolidayNeedCheck) {
    return { status: 'needs_check', reason: holiday.needCheckReason };
  }
  if (day === 31) {
    return { status: 'needs_check', reason: '31일' };
  }
  return { status: 'open', reason: null };
}

export function parseCSV(text) {
  const cleanText = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"' && cleanText[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cur);
        cur = '';
      } else if (ch === '\r' && cleanText[i + 1] === '\n') {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = '';
        i++;
      } else if (ch === '\n') {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

/**
 * 시장 주소에서 지역 열쇠(region) 추출
 * - 전남광주통합특별시 ○○구 -> 광주
 * - 전남광주통합특별시 ○○시/군 -> 전남 ○○시/군
 * - 강원특별자치도 ○○ -> 강원 ○○ (경북·경남·충북·충남·전북·전남·경기·제주 동일)
 * - 특별시·광역시·특별자치시 -> 두 글자(대구, 서울, 부산 등), 단 광역시의 군은 '울산 울주군', '인천 강화군', '대구 군위군'처럼 따로
 */
export function addressToRegion(address) {
  const addr = String(address || '').trim();
  if (!addr) return '';
  const parts = addr.split(/\s+/);
  const sido = parts[0] || '';
  const sigungu = parts[1] || '';
  if (!sido) return '';

  if (sido === '전남광주통합특별시') {
    if (sigungu.endsWith('구')) return '광주';
    if (sigungu.endsWith('시') || sigungu.endsWith('군')) return `전남 ${sigungu}`;
    return '';
  }

  if (Object.prototype.hasOwnProperty.call(METRO_SHORT, sido)) {
    const short = METRO_SHORT[sido];
    if (sigungu.endsWith('군')) return `${short} ${sigungu}`;
    return short;
  }

  if (Object.prototype.hasOwnProperty.call(PROVINCE_SHORT, sido)) {
    const short = PROVINCE_SHORT[sido];
    if (sigungu) return `${short} ${sigungu}`;
    return short;
  }

  return '';
}

export function median(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function haversineKm(a, b) {
  if (!a || !b) return Infinity;
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function parseMarketsCSV(csvText) {
  const rows = parseCSV(csvText);
  if (rows.length < 2) {
    return {
      markets: [],
      regionCenters: {},
      stats: {
        totalRows: 0,
        dailyCount: 0,
        periodicCount: 0,
        skippedRows: 0,
        dataDate: '',
      },
    };
  }
  const header = rows[0].map((h) => h.trim());
  const idx = (name) => header.indexOf(name);
  const colName = idx('시장명');
  const colType = idx('시장유형');
  const colRoad = idx('소재지도로명주소');
  const colJibun = idx('소재지지번주소');
  const colCycle = idx('시장개설주기');
  const colLat = idx('위도');
  const colLon = idx('경도');
  const colParking = idx('주차장보유여부');
  const colDataDate = idx('데이터기준일자');

  const markets = [];
  const coordsByRegion = new Map();
  let totalRows = 0;
  let dailyCount = 0;
  let skippedRows = 0;
  let dataDate = '';

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !c || !c.trim())) continue;
    totalRows++;
    if (r.length !== header.length) {
      skippedRows++;
      continue;
    }
    const name = (r[colName] || '').trim();
    const roadAddress = (r[colRoad] || '').trim();
    const jibunAddress = (r[colJibun] || '').trim();
    const cycle = (r[colCycle] || '').trim();
    const rowDate = (r[colDataDate] || '').trim();
    if (!dataDate && rowDate) dataDate = rowDate;

    if (!name || (!roadAddress && !jibunAddress)) {
      skippedRows++;
      continue;
    }

    const region = addressToRegion(roadAddress) || addressToRegion(jibunAddress);
    if (!region) {
      skippedRows++;
      continue;
    }

    const lat = colLat >= 0 ? parseFloat((r[colLat] || '').trim()) : NaN;
    const lon = colLon >= 0 ? parseFloat((r[colLon] || '').trim()) : NaN;
    const hasCoord =
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= 32 &&
      lat <= 39.5 &&
      lon >= 124 &&
      lon <= 132;

    if (hasCoord) {
      if (!coordsByRegion.has(region)) coordsByRegion.set(region, { lats: [], lons: [] });
      const bucket = coordsByRegion.get(region);
      bucket.lats.push(lat);
      bucket.lons.push(lon);
    }

    if (cycle === '매일') {
      dailyCount++;
      continue;
    }
    const slots = parseCycle(cycle);
    if (!slots) {
      skippedRows++;
      continue;
    }

    const parkingRaw = (r[colParking] || '').trim().toUpperCase();
    markets.push({
      name,
      region,
      type: (r[colType] || '').trim(),
      roadAddress,
      jibunAddress,
      address: roadAddress || jibunAddress,
      cycle,
      slots,
      lat: hasCoord ? lat : null,
      lon: hasCoord ? lon : null,
      parking: parkingRaw === 'Y' ? 'Y' : parkingRaw === 'N' ? 'N' : '',
      dataDate: rowDate,
    });
  }

  const regionCenters = {};
  for (const [region, bucket] of coordsByRegion.entries()) {
    const medLat = median(bucket.lats);
    const medLon = median(bucket.lons);
    if (medLat !== null && medLon !== null) {
      regionCenters[region] = {
        lat: medLat,
        lon: medLon,
        count: bucket.lats.length,
      };
    }
  }

  return {
    markets,
    regionCenters,
    stats: {
      totalRows,
      dailyCount,
      periodicCount: markets.length,
      skippedRows,
      dataDate,
    },
  };
}

export function applyMarketFixes(markets, regionCenters, fixesCsvText) {
  const outMarkets = markets.map((m) => ({ ...m }));
  const outCenters = { ...(regionCenters || {}) };
  const fixStats = { totalRows: 0, fixCount: 0, checkCount: 0, addCount: 0, dropCount: 0, addrCount: 0 };

  if (!fixesCsvText || !String(fixesCsvText).trim()) {
    return { markets: outMarkets, regionCenters: outCenters, fixStats };
  }

  const rows = parseCSV(fixesCsvText);
  if (rows.length < 2) {
    return { markets: outMarkets, regionCenters: outCenters, fixStats };
  }

  const header = rows[0].map((h) => h.trim());
  const idx = (name) => header.indexOf(name);
  const colRegion = idx('region');
  const colMarket = idx('market');
  const colAction = idx('action');
  const colCycle = idx('cycle');
  const colAddress = idx('address');
  const colLat = idx('lat');
  const colLon = idx('lon');
  const colSource = idx('source');
  const colNote = idx('note');

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !c || !c.trim())) continue;
    fixStats.totalRows++;

    const region = (r[colRegion] || '').trim();
    const market = (r[colMarket] || '').trim();
    const action = (r[colAction] || '').trim().toLowerCase();
    const cycle = colCycle >= 0 ? (r[colCycle] || '').trim() : '';
    const address = colAddress >= 0 ? (r[colAddress] || '').trim() : '';
    const latRaw = colLat >= 0 ? (r[colLat] || '').trim() : '';
    const lonRaw = colLon >= 0 ? (r[colLon] || '').trim() : '';
    const source = colSource >= 0 ? (r[colSource] || '').trim() : '';
    const note = colNote >= 0 ? (r[colNote] || '').trim() : '';

    if (action === 'fix' || action === 'check' || action === 'drop' || action === 'addr') {
      const matched = outMarkets.filter(
        (m) => m.region === region && m.name === market
      );
      if (matched.length === 0) {
        throw new Error(
          `market_fixes.csv ${action} 대상이 원본 시장 자료에 없습니다: ${region} / ${market}`
        );
      }

      if (action === 'drop') {
        for (const m of matched) outMarkets.splice(outMarkets.indexOf(m), 1);
        fixStats.dropCount++;
      } else if (action === 'addr') {
        if (!address) throw new Error(`market_fixes.csv addr 주소가 비었습니다: ${region} / ${market}`);
        for (const m of matched) {
          m.address = address;
          m.roadAddress = address;
        }
        fixStats.addrCount++;
      } else if (action === 'fix') {
        const slots = parseCycle(cycle);
        if (!slots) {
          throw new Error(
            `market_fixes.csv fix 주기 값이 올바르지 않습니다: ${region} / ${market} (${cycle})`
          );
        }
        for (const m of matched) {
          m.cycle = cycle;
          m.slots = slots;
          if (address) {
            m.address = address;
            m.roadAddress = address;
          }
          m.fixAction = 'fix';
          m.fixSource = source;
          m.fixNote = note;
        }
        fixStats.fixCount++;
      } else {
        let slots = null;
        if (cycle) {
          slots = parseCycle(cycle);
          if (!slots) {
            throw new Error(
              `market_fixes.csv check 주기 값이 올바르지 않습니다: ${region} / ${market} (${cycle})`
            );
          }
        }
        for (const m of matched) {
          if (slots) {
            m.cycle = cycle;
            m.slots = slots;
          }
          m.forceCheck = true;
          m.forceCheckReason = note.includes('상설시장으로만')
            ? '다른 안내에는 상설시장'
            : '다른 안내로 확인 안 됨';
          m.fixAction = 'check';
          m.fixSource = source;
          m.fixNote = note;
        }
        fixStats.checkCount++;
      }
    } else if (action === 'add') {
      const slots = parseCycle(cycle);
      if (!region || !market || !slots) {
        throw new Error(
          `market_fixes.csv add 항목이 올바르지 않습니다: ${region} / ${market} (${cycle})`
        );
      }
      const lat = latRaw ? parseFloat(latRaw) : NaN;
      const lon = lonRaw ? parseFloat(lonRaw) : NaN;
      const hasCoord =
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        lat >= 32 &&
        lat <= 39.5 &&
        lon >= 124 &&
        lon <= 132;

      outMarkets.push({
        name: market,
        region,
        type: '',
        roadAddress: address,
        jibunAddress: '',
        address,
        cycle,
        slots,
        lat: hasCoord ? lat : null,
        lon: hasCoord ? lon : null,
        parking: '',
        dataDate: '',
        forceCheck: false,
        forceCheckReason: null,
        fixAction: 'add',
        fixSource: source,
        fixNote: note,
      });

      if (hasCoord && !outCenters[region]) {
        outCenters[region] = { lat, lon, count: 1 };
      }
      fixStats.addCount++;
    } else {
      throw new Error(
        `market_fixes.csv 알 수 없는 action: ${action} (${region} / ${market})`
      );
    }
  }

  return { markets: outMarkets, regionCenters: outCenters, fixStats };
}

export function formatRegionDisplayName(region) {
  const trimmed = String(region || '').trim();
  if (!trimmed) return '';
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) {
    if (trimmed === '광주') return '광주 (광역시)';
    return trimmed;
  }
  const sido = parts[0];
  const sigungu = parts[1];
  if (sido === '제주' && sigungu === '제주시') return '제주시';
  const base = sigungu.replace(/[시군]$/, '');
  if (AMBIGUOUS_SHORT_NAMES.has(base) || METRO_SHORT_SET.has(sido)) {
    return `${base} (${sido})`;
  }
  return base;
}

export function romanizeKorean(str) {
  let out = '';
  for (const ch of String(str || '')) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const cho = Math.floor(idx / 588);
      const jung = Math.floor((idx % 588) / 28);
      const jong = idx % 28;
      out += INITIALS[cho] + MEDIALS[jung] + FINALS[jong];
    } else if (/[a-zA-Z0-9]/.test(ch)) {
      out += ch.toLowerCase();
    } else if (/[\s_-]/.test(ch)) {
      out += '-';
    }
  }
  return out.replace(/-+/g, '-').replace(/^-|-$/g, '');
}

export function slugifyRegion(region) {
  const key = String(region || '').trim();
  if (REGION_SLUGS[key]) return REGION_SLUGS[key];
  const rom = romanizeKorean(key);
  if (rom && /^[a-z0-9-]+$/.test(rom)) return rom;
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return `r-${hash.toString(36)}`;
}

// 앞에 보일 이름 세 개를 고른다. 「광안리」와 「광안리 해수욕장」처럼 한쪽이 다른 쪽을 품으면 하나만 쓴다.
export function pickTopPlaces(list, limit = 3) {
  const key = (p) => String(p.name || '').replace(/\s+/g, '');
  const picked = [];
  for (const p of list) {
    if (picked.length >= limit) break;
    const k = key(p);
    if (picked.some((q) => key(q).includes(k) || k.includes(key(q)))) continue;
    picked.push(p);
  }
  return picked;
}

const UNVERIFIED_NOTICE = '「확인 필요」 장은 가기 전에 현지에 확인하세요.';

// 평소에도 보이는 안내라 상자 없이 한 줄로 둔다. 31일·명절 안내는 상자로 띄운다.
export function isQuietNotice(notice) {
  return notice === UNVERIFIED_NOTICE;
}

// 날짜 화면 위에 띄우는 안내. 서버 렌더(templates.mjs)와 화면(app.js)이 같이 쓴다.
export function getDayNotice(dateStr, summary) {
  const parsed = parseDateStr(dateStr);
  const holiday = getHolidayInfo(dateStr);
  if (holiday.isMajorHolidayNeedCheck && summary.checkCities.length > 0) {
    return `${holiday.needCheckReason} 앞뒤는 휴장하거나 날을 옮길 수 있어 현지 확인이 필요합니다.`;
  }
  if (parsed && parsed.day === 31 && summary.checkCities.length > 0) {
    return '31일은 1·6일장 개장 여부가 장마다 달라 현지 확인이 필요합니다.';
  }
  const hasUnverified = [...summary.openCities, ...summary.checkCities].some((item) =>
    (item.checkMarkets || []).some((m) => m.forceCheck)
  );
  return hasUnverified
    ? UNVERIFIED_NOTICE
    : '';
}

export function formatDayPlacesSummary(places, dateStr = null) {
  if (!Array.isArray(places) || places.length === 0) {
    return {
      text: '',
      isFestivalOnly: false,
      isOffSeason: false,
      seasonLabel: null,
      firstPlace: null,
      activePlaces: [],
    };
  }

  const collectSeasonLabels = (list) => {
    const seen = new Set();
    const labels = [];
    for (const p of list) {
      const info = getPlaceSeasonInfo(p, dateStr);
      for (const lbl of info.seasonLabels) {
        if (!seen.has(lbl)) {
          seen.add(lbl);
          labels.push(lbl);
        }
      }
    }
    return labels;
  };

  const nonFestival = places.filter((p) => p.kind !== '축제');
  if (nonFestival.length > 0) {
    const inSeasonList = dateStr
      ? nonFestival.filter((p) => getPlaceSeasonInfo(p, dateStr).inSeason)
      : nonFestival;

    if (inSeasonList.length > 0) {
      const specific = inSeasonList.filter((p) => p.kind !== '도시');
      const sourceList = specific.length > 0 ? specific : inSeasonList;
      const topPlaces = pickTopPlaces(sourceList);
      const topNames = topPlaces.map((p) => p.name);
      const extra = pickTopPlaces(sourceList, Infinity).length - topNames.length;
      const suffix = extra > 0 ? ` 외 ${extra}곳` : '';
      return {
        text: `AI 추천: ${topNames.join(', ')}${suffix}`,
        isFestivalOnly: false,
        isOffSeason: false,
        seasonLabel: null,
        firstPlace: topPlaces[0] || null,
        activePlaces: inSeasonList,
      };
    }

    const specific = nonFestival.filter((p) => p.kind !== '도시');
    const sourceList = specific.length > 0 ? specific : nonFestival;
    const topPlaces = pickTopPlaces(sourceList);
    const topNames = topPlaces.map((p) => p.name);
    const extra = pickTopPlaces(sourceList, Infinity).length - topNames.length;
    const suffix = extra > 0 ? ` 외 ${extra}곳` : '';
    const labels = collectSeasonLabels(topPlaces.length > 0 ? topPlaces : sourceList);
    const seasonLabel = labels.length > 0 ? labels.join('·') : null;
    const seasonSuffix = seasonLabel ? ` (${seasonLabel})` : '';
    return {
      text: `AI 추천: ${topNames.join(', ')}${suffix}${seasonSuffix}`,
      isFestivalOnly: false,
      isOffSeason: true,
      seasonLabel,
      firstPlace: topPlaces[0] || null,
      activePlaces: [],
    };
  }

  const inSeasonFest = dateStr
    ? places.filter((p) => getPlaceSeasonInfo(p, dateStr).inSeason)
    : places;

  if (inSeasonFest.length > 0) {
    const topPlaces = pickTopPlaces(inSeasonFest);
    const topNames = topPlaces.map((p) => p.name);
    const extra = pickTopPlaces(inSeasonFest, Infinity).length - topNames.length;
    const suffix = extra > 0 ? ` 외 ${extra}곳` : '';
    return {
      text: `AI 추천: ${topNames.join(', ')}${suffix} (축제 기간 확인)`,
      isFestivalOnly: true,
      isOffSeason: false,
      seasonLabel: null,
      firstPlace: topPlaces[0] || null,
      activePlaces: inSeasonFest,
    };
  }

  const topPlaces = pickTopPlaces(places);
  const topNames = topPlaces.map((p) => p.name);
  const extra = pickTopPlaces(places, Infinity).length - topNames.length;
  const suffix = extra > 0 ? ` 외 ${extra}곳` : '';
  const labels = collectSeasonLabels(topPlaces.length > 0 ? topPlaces : places);
  const seasonLabel = labels.length > 0 ? labels.join('·') : null;
  const seasonSuffix = seasonLabel ? ` (${seasonLabel})` : '';
  return {
    text: `AI 추천: ${topNames.join(', ')}${suffix}${seasonSuffix} (축제 기간 확인)`,
    isFestivalOnly: true,
    isOffSeason: true,
    seasonLabel,
    firstPlace: topPlaces[0] || null,
    activePlaces: [],
  };
}

export function formatFindingShort({ marketTalk }) {
  if (!marketTalk) return '';
  const marketAnswers = Number(marketTalk.market_answers) || 0;
  const otherAnswers = Number(marketTalk.other_answers) || 0;
  const marketSays = Number(marketTalk.market_says) || 0;
  const otherSays = Number(marketTalk.other_says) || 0;
  const totalAnswers = marketAnswers + otherAnswers;
  const totalSays = marketSays + otherSays;
  if (totalSays === 0) {
    return `AI 답 ${totalAnswers}개 중 장날을 알려 준 답은 0개였습니다.`;
  }
  return `AI 답 ${totalAnswers}개 중 장날을 알려 준 답은 ${totalSays}개뿐이었습니다.`;
}

export function formatMarketTalk({ modelsCount, questionsCount, marketTalk, weekStart }) {
  if (!marketTalk) return '';
  const marketAnswers = Number(marketTalk.market_answers) || 0;
  const otherAnswers = Number(marketTalk.other_answers) || 0;
  const marketSays = Number(marketTalk.market_says) || 0;
  const otherSays = Number(marketTalk.other_says) || 0;
  const totalAnswers = marketAnswers + otherAnswers;
  const totalSays = marketSays + otherSays;
  const weekLabel = formatKoreanWeek(weekStart);
  const prefix = `AI ${modelsCount}곳에 국내 여행 질문 ${questionsCount}개를 물은 답 ${totalAnswers}개 가운데`;

  if (totalSays === 0) {
    return `${prefix} 장날을 알려 준 답은 0개였습니다. (${weekLabel})`;
  }
  if (otherSays === 0) {
    if (marketSays === 1) {
      return `${prefix} 장날을 알려 준 답은 1개, 전통시장을 물었을 때였습니다. (${weekLabel})`;
    }
    if (marketSays === 2) {
      return `${prefix} 장날을 알려 준 답은 2개, 둘 다 전통시장을 물었을 때였습니다. (${weekLabel})`;
    }
    return `${prefix} 장날을 알려 준 답은 ${marketSays}개, 모두 전통시장을 물었을 때였습니다. (${weekLabel})`;
  }
  if (marketSays === 0) {
    return `${prefix} 장날을 알려 준 답은 ${otherSays}개, 모두 다른 여행 질문에서 나왔습니다. (${weekLabel})`;
  }
  return `${prefix} 장날을 알려 준 답은 ${totalSays}개(전통시장 질문 ${marketSays}개, 다른 질문 ${otherSays}개)였습니다. (${weekLabel})`;
}

function computePlacesCounts(places) {
  const modelSet = new Set();
  const questionSet = new Set();
  for (const p of places || []) {
    for (const m of p.mentions || []) {
      const q = m && (m.q || m.question);
      if (q) questionSet.add(q);
      const mods = (m && (m.m || m.models)) || [];
      for (const mod of mods) {
        if (mod !== null && mod !== undefined && mod !== '') {
          modelSet.add(mod);
        }
      }
    }
  }
  return { modelCount: modelSet.size, questionCount: questionSet.size };
}

function compareDayCityItems(a, b) {
  if (a.isOffSeason !== b.isOffSeason) return a.isOffSeason ? 1 : -1;
  if (b.inSeasonModelCount !== a.inSeasonModelCount) {
    return b.inSeasonModelCount - a.inSeasonModelCount;
  }
  if (b.inSeasonQuestionCount !== a.inSeasonQuestionCount) {
    return b.inSeasonQuestionCount - a.inSeasonQuestionCount;
  }
  return (a.city.displayName || a.city.region).localeCompare(
    b.city.displayName || b.city.region,
    'ko'
  );
}

export function getDayCitiesSummary(cities, dateStr, areaId = 'all') {
  const openCities = [];
  const checkCities = [];
  const filterArea = areaId && areaId !== 'all' ? areaId : null;

  for (const city of cities) {
    if (filterArea) {
      const cityArea = city.area || regionToArea(city.region);
      if (cityArea !== filterArea) continue;
    }

    const openMarkets = [];
    const checkMarkets = [];
    let checkReason = null;

    for (const m of city.markets || []) {
      const res = getMarketStatusOnDate(m, dateStr);
      if (res.status === 'open') {
        openMarkets.push(m);
      } else if (res.status === 'needs_check') {
        checkMarkets.push(m);
        if (!checkReason && res.reason) checkReason = res.reason;
      }
    }

    if (openMarkets.length === 0 && checkMarkets.length === 0) continue;

    const placesSummary = formatDayPlacesSummary(city.places || [], dateStr);
    const activeCounts = computePlacesCounts(placesSummary.activePlaces);
    const hasMentionsData = (city.places || []).some(
      (p) => Array.isArray(p.mentions) && p.mentions.length > 0
    );
    const inSeasonModelCount = placesSummary.isOffSeason
      ? 0
      : hasMentionsData
        ? activeCounts.modelCount
        : city.modelCount || 0;
    const inSeasonQuestionCount = placesSummary.isOffSeason
      ? 0
      : hasMentionsData
        ? activeCounts.questionCount
        : city.questionCount || 0;
    const displayModelCount =
      inSeasonModelCount > 0 ? inSeasonModelCount : city.modelCount || 0;
    const firstPlace =
      placesSummary.firstPlace ||
      (Array.isArray(city.places) && city.places.length > 0 ? city.places[0] : null);

    if (openMarkets.length > 0) {
      openCities.push({
        city,
        markets: openMarkets,
        checkMarkets,
        status: 'open',
        reason: null,
        placesSummary,
        inSeasonModelCount,
        inSeasonQuestionCount,
        displayModelCount,
        isOffSeason: placesSummary.isOffSeason,
        firstPlace,
      });
    } else {
      checkCities.push({
        city,
        markets: checkMarkets,
        checkMarkets,
        status: 'needs_check',
        reason: checkReason,
        placesSummary,
        inSeasonModelCount,
        inSeasonQuestionCount,
        displayModelCount,
        isOffSeason: placesSummary.isOffSeason,
        firstPlace,
      });
    }
  }

  openCities.sort(compareDayCityItems);
  checkCities.sort(compareDayCityItems);

  return { openCities, checkCities };
}

export function getNextAreaMarketDay(cities, areaId, fromDateStr, maxLookahead = 40) {
  if (!cities || cities.length === 0) return null;
  let fallbackCheck = null;
  for (let offset = 1; offset <= maxLookahead; offset++) {
    const dateStr = addDays(fromDateStr, offset);
    const summary = getDayCitiesSummary(cities, dateStr, areaId);
    if (summary.openCities.length > 0) {
      return {
        dateStr,
        offsetDays: offset,
        cities: summary.openCities.map((item) => item.city),
        status: 'open',
      };
    }
    if (!fallbackCheck && summary.checkCities.length > 0) {
      fallbackCheck = {
        dateStr,
        offsetDays: offset,
        cities: summary.checkCities.map((item) => item.city),
        status: 'needs_check',
      };
    }
  }
  return fallbackCheck;
}

export function getNextMarketDay(markets, fromDateStr, maxLookahead = 40) {
  if (!markets || markets.length === 0) return null;
  let fallbackCheck = null;
  for (let offset = 0; offset <= maxLookahead; offset++) {
    const dateStr = addDays(fromDateStr, offset);
    const openMarkets = [];
    const checkMarkets = [];
    for (const m of markets) {
      const st = getMarketStatusOnDate(m, dateStr).status;
      if (st === 'open') openMarkets.push(m);
      else if (st === 'needs_check') checkMarkets.push(m);
    }
    if (openMarkets.length > 0) {
      return { dateStr, offsetDays: offset, markets: openMarkets, status: 'open' };
    }
    if (!fallbackCheck && checkMarkets.length > 0) {
      fallbackCheck = {
        dateStr,
        offsetDays: offset,
        markets: checkMarkets,
        status: 'needs_check',
      };
    }
  }
  return fallbackCheck;
}

/**
 * fromDateStr부터 확정된 다음 장날(beforeDateStr) 앞까지 needs_check인 날 목록 반환.
 * beforeDateStr을 생략하면 getNextMarketDay로 다음 장날을 구해 그 앞을 본다.
 */
export function getCheckDaysBefore(markets, fromDateStr, beforeDateStr = null, maxLookahead = 40) {
  if (!markets || markets.length === 0 || !parseDateStr(fromDateStr)) return [];
  let limitDate = beforeDateStr;
  if (!limitDate) {
    const next = getNextMarketDay(markets, fromDateStr, maxLookahead);
    if (!next || next.status !== 'open') return [];
    limitDate = next.dateStr;
  }
  const days = diffDays(fromDateStr, limitDate);
  if (!Number.isFinite(days) || days <= 0) return [];
  const cap = Math.min(days, maxLookahead + 1);
  const out = [];
  for (let offset = 0; offset < cap; offset++) {
    const dateStr = addDays(fromDateStr, offset);
    if (dateStr >= limitDate) break;
    const checkMarkets = [];
    const reasons = [];
    for (const m of markets) {
      const res = getMarketStatusOnDate(m, dateStr);
      if (res.status === 'needs_check') {
        checkMarkets.push(m);
        if (res.reason && !reasons.includes(res.reason)) reasons.push(res.reason);
      }
    }
    if (checkMarkets.length > 0) {
      out.push({ dateStr, offsetDays: offset, markets: checkMarkets, reasons });
    }
  }
  return out;
}

export function formatCheckDaysNote(checkDays, fromDateStr = '') {
  if (!Array.isArray(checkDays) || checkDays.length === 0) return '';
  const first = checkDays[0];
  const firstDateStr = typeof first === 'string' ? first : first && first.dateStr;
  if (!firstDateStr) return '';
  const isToday = Boolean(fromDateStr && firstDateStr === fromDateStr);
  const p = parseDateStr(firstDateStr);
  const firstLabel = isToday ? '오늘' : p ? `${p.month}월 ${p.day}일` : firstDateStr;
  const rest = checkDays.length - 1;
  return rest > 0 ? `${firstLabel} 외 ${rest}일은 확인 필요` : `${firstLabel}은 확인 필요`;
}

export function getAllAiDayStats(cities, modelsCount, dateStr) {
  const count = Number(modelsCount) || 0;
  if (!Array.isArray(cities) || count <= 0) {
    return { modelsCount: count, totalCount: 0, openCount: 0, checkCount: 0 };
  }
  const allAiCities = cities.filter((c) => Number(c && c.modelCount) === count);
  const summary = getDayCitiesSummary(allAiCities, dateStr, 'all');
  return {
    modelsCount: count,
    totalCount: allAiCities.length,
    openCount: summary.openCities.length,
    checkCount: summary.checkCities.length,
  };
}

export function formatAllAiDayLine(cities, modelsCount, dateStr) {
  const stats = getAllAiDayStats(cities, modelsCount, dateStr);
  if (stats.modelsCount <= 0 || stats.totalCount <= 0) return '';
  const checkPart =
    stats.checkCount > 0 ? `, 확인 필요 ${stats.checkCount}곳` : '';
  return `AI ${stats.modelsCount}곳이 모두 추천한 여행지 ${stats.totalCount}곳 가운데 이날 장날인 곳 ${stats.openCount}곳${checkPart}`;
}

export function formatFindings({
  cities = [],
  modelsCount = 0,
  questionsCount = 0,
  marketTalk = null,
  marketTalkText = '',
  weekStart = '',
  todayStr = '',
  dataDate = '',
  silence = null,
} = {}) {
  const count = Number(modelsCount) || 0;
  const qCount = Number(questionsCount) || 0;
  const weekLabel = formatKoreanWeek(weekStart);
  const items = [];

  // 0) AI가 한 번도 말하지 않은 시·군 사실과 세는 법
  if (silence && Number(silence.silentCount) > 0 && Number(silence.totalTowns) > 0) {
    const weeksCount = Array.isArray(silence.weeks) ? silence.weeks.length : 0;
    const weeksPart =
      weeksCount === 1
        ? '한 주 동안 '
        : weeksCount === 2
          ? '두 주 동안 '
          : weeksCount > 2
            ? `${weeksCount}주 동안 `
            : '';
    const sModels = Number(silence.models) || count;
    const sQuestions = Number(silence.questions) || qCount;
    const sAnswers = Number(silence.answers) || 0;
    const sTotal = Number(silence.totalTowns) || 0;
    const sSilent = Number(silence.silentCount) || 0;
    const sWithMarket = Number(silence.silentWithMarketCount) || 0;
    items.push({
      id: 'silence-finding',
      text: `AI ${sModels}곳에 국내 여행 질문 ${sQuestions}개를 ${weeksPart}물은 답 ${sAnswers}개에, 경기·강원·충청·전라·경상의 시·군 ${sTotal}곳 가운데 ${sSilent}곳은 이름도 명소도 한 번도 나오지 않았습니다. 그 가운데 ${sWithMarket}곳에는 오일장이 섭니다.`,
      method: formatSilenceMethod(silence),
    });
  }

  // 1) AI 답 가운데 장날을 알려 준 답 수
  const baseMarketTalk =
    marketTalkText ||
    formatMarketTalk({
      modelsCount: count,
      questionsCount: qCount,
      marketTalk,
      weekStart,
    });
  if (baseMarketTalk) {
    const extraDetail =
      weekStart === '2026-12-20'
        ? ' 가평 잣고을시장과 단양구경시장의 장날이었습니다.'
        : '';
    const totalAnswers = marketTalk
      ? (Number(marketTalk.market_answers) || 0) +
        (Number(marketTalk.other_answers) || 0)
      : count * qCount;
    const qSlug = marketTalk && marketTalk.market_question;
    items.push({
      id: 'market-talk',
      text: `${baseMarketTalk}${extraDetail}`,
      method: `셈: GenRank.com(${weekLabel}) AI ${count}곳에 질문 ${qCount}개를 물은 답 ${totalAnswers}개에서 장날·오일장 안내가 들어간 답을 셈.`,
      linkUrl: qSlug
        ? `https://www.genrank.com/ko-kr/q/${encodeURIComponent(qSlug)}`
        : '',
      linkLabel: qSlug ? '전통시장 질문 보기' : '',
    });
  }

  // 2) AI가 추천한 시장(kind=시장) 가운데 오일장·상설시장·확인 필요 수
  const marketPlacesByName = new Map();
  for (const c of Array.isArray(cities) ? cities : []) {
    for (const p of c.places || []) {
      if (!p || p.kind !== '시장') continue;
      if (!marketPlacesByName.has(p.name)) marketPlacesByName.set(p.name, p);
    }
  }
  const dataDateLabel = dataDate ? `(${dataDate})` : '';
  if (marketPlacesByName.size > 0) {
    const periodicPlaces = [];
    const dailyPlaces = [];
    const checkPlaces = [];
    for (const p of marketPlacesByName.values()) {
      if (p.marketKind === 'periodic') periodicPlaces.push(p);
      else if (p.marketKind === 'daily') dailyPlaces.push(p);
      else checkPlaces.push(p);
    }
    const totalMarkets = periodicPlaces.length + dailyPlaces.length + checkPlaces.length;
    const periodicNames = periodicPlaces
      .map((p) => p.name)
      .sort((a, b) => a.localeCompare(b, 'ko'));
    const firstPart =
      periodicPlaces.length > 0
        ? `AI가 추천한 시장 ${totalMarkets}곳 가운데 날을 정해 서는 장은 ${periodicPlaces.length}곳뿐입니다.`
        : `AI가 추천한 시장 ${totalMarkets}곳 가운데 날을 정해 서는 장은 0곳입니다.`;
    const secondPart =
      checkPlaces.length > 0
        ? `${dailyPlaces.length}곳은 상설시장이고 ${checkPlaces.length}곳은 확인이 필요합니다.`
        : `${dailyPlaces.length}곳은 상설시장입니다.`;
    const namesPart =
      periodicNames.length > 0
        ? ` 날을 정해 서는 장은 ${periodicNames.join(', ')}입니다.`
        : '';
    items.push({
      id: 'recommended-markets',
      text: `${firstPart} ${secondPart}${namesPart}`,
      method: `셈: AI가 추천한 장소 가운데 시장 ${totalMarkets}곳을 전국전통시장표준데이터${dataDateLabel}와 바로잡기 표에 대조해 오일장·상설시장·확인 필요로 나눔.`,
    });
  }

  // 3) AI가 모두 추천한 여행지 중 장날이 있는 곳 + 52번 토요일 장날 비율
  const allAiCities = (Array.isArray(cities) ? cities : []).filter(
    (c) => Number(c && c.modelCount) === count && count > 0
  );
  const withMarket = allAiCities.filter(
    (c) => Array.isArray(c.markets) && c.markets.length > 0
  );

  if (todayStr && parseDateStr(todayStr) && allAiCities.length > 0) {
    let firstSat = addDays(todayStr, 1);
    while (getWeekdayInfo(firstSat).index !== 6) {
      firstSat = addDays(firstSat, 1);
    }
    const weeks = 52;
    let totalOpen = 0;
    let checkSats = 0;
    let known = 0; // 장날인지 아닌지 말할 수 있는 (여행지, 토요일) 수
    let road3PlusSats = 0;
    let firstRoadExample = '';

    for (let i = 0; i < weeks; i++) {
      const satDate = addDays(firstSat, i * 7);
      const summary = getDayCitiesSummary(withMarket, satDate, 'all');
      const openCount = summary.openCities.length;
      const checkCount = summary.checkCities.length;
      totalOpen += openCount;
      known += withMarket.length - checkCount;
      if (checkCount > 0) {
        checkSats++;
      }
      const longest = findLongestRoad(allAiCities, satDate, { limit: 1 });
      if (longest && longest.days >= 3) {
        road3PlusSats++;
        if (!firstRoadExample) {
          const p = parseDateStr(satDate);
          const names = longest.roads[0].stops
            .map((s) => s.city.displayName || s.city.region)
            .join(' → ');
          firstRoadExample = `${p.month}월 ${p.day}일 ${names}`;
        }
      }
    }

    const per100 = known > 0 ? Math.round((totalOpen / known) * 100) : 0;
    items.push({
      id: 'saturday-markets',
      text: `AI ${count}곳이 모두 추천한 여행지 ${allAiCities.length}곳 가운데 이 자료에 장날이 있는 곳은 ${withMarket.length}곳이고, 아무 토요일에나 가면 장날을 만나는 것은 100번에 ${per100}번쯤입니다.`,
      method: `셈: ${formatKoreanDate(firstSat)}부터 토요일 ${weeks}번, 전국전통시장표준데이터${dataDateLabel}와 바로잡기 표 기준. 31일과 설·추석 앞뒤처럼 확인이 필요한 때(토요일 ${checkSats}번)는 그 여행지를 빼고 셈. 상설시장은 넣지 않음.`,
    });

    // 4) AI가 모두 추천한 곳만 이어서 사흘 이상 날마다 장날인 길
    if (road3PlusSats > 0) {
      items.push({
        id: 'all-ai-road',
        text: `그래도 AI ${count}곳이 모두 추천한 곳만 이어서, 토요일 ${weeks}번 가운데 ${road3PlusSats}번은 사흘 내내 장날인 길이 있습니다. 예: ${firstRoadExample}.`,
        method: `셈: ${formatKoreanDate(firstSat)}부터 토요일 ${weeks}번에 AI ${count}곳이 모두 추천한 여행지(${withMarket.length}곳)만 놓고 하루 직선거리 ${ROAD_MAX_KM}km 안에서 3일 이상 날마다 장날이 이어지는 날을 셈. 확인 필요 날은 뺌.`,
      });
    }
  }

  return items;
}

// ==================== 장돌뱅이 길: 날마다 장이 서는 곳만 잇기 ====================
export const ROAD_MAX_KM = 60;
export const ROAD_DAYS = [2, 3, 5];
const ROAD_BEAM = 4000;

/** 그날 장이 서는(open) 장 가운데 좌표가 있는 것. 날짜 화면 목록에 나오는 여행지와 같은 기준이다. */
function getRoadStopsOnDate(cities, dateStr) {
  const out = [];
  for (const city of cities) {
    for (const market of city.markets || []) {
      const lat = Number(market.lat);
      const lon = Number(market.lon);
      if (!lat || !lon) continue;
      if (getMarketStatusOnDate(market, dateStr).status !== 'open') continue;
      out.push({ city, market, dateStr, lat, lon });
    }
  }
  return out;
}

/**
 * startDate부터 days일 동안 날마다 다른 여행지의 장날만 잇는 길을 짧은 것부터 찾는다.
 * area는 첫날 떠나는 권역. 하루 이동은 시장 사이 직선거리 maxKm 이하. 떠나는 여행지가 겹치지 않게 limit개.
 */
export function findMarketRoads(
  cities,
  startDate,
  days,
  { area = 'all', maxKm = ROAD_MAX_KM, limit = 3 } = {}
) {
  if (!Array.isArray(cities) || !parseDateStr(startDate) || !(days >= 2)) return [];
  let beam = getRoadStopsOnDate(cities, startDate)
    .filter((s) => !area || area === 'all' || (s.city.area || regionToArea(s.city.region)) === area)
    .map((s) => ({ stops: [{ ...s, km: 0 }], totalKm: 0 }));
  for (let i = 1; i < days && beam.length > 0; i++) {
    const today = getRoadStopsOnDate(cities, addDays(startDate, i));
    const next = [];
    for (const road of beam) {
      const last = road.stops[road.stops.length - 1];
      for (const s of today) {
        if (road.stops.some((x) => x.city.slug === s.city.slug)) continue;
        const km = haversineKm(last, s);
        if (km > maxKm) continue;
        next.push({ stops: [...road.stops, { ...s, km }], totalKm: road.totalKm + km });
      }
    }
    next.sort((a, b) => a.totalKm - b.totalKm);
    beam = next.slice(0, ROAD_BEAM);
  }
  const out = [];
  const starts = new Set();
  for (const road of beam) {
    if (road.stops.length !== days) continue;
    const key = road.stops[0].city.slug;
    if (starts.has(key)) continue;
    starts.add(key);
    out.push(road);
    if (out.length >= limit) break;
  }
  return out;
}

/** 그날 떠날 수 있는 가장 긴 길(닷새 → 사흘 → 이틀). 없으면 null */
export function findLongestRoad(cities, startDate, opts = {}) {
  for (const days of [...ROAD_DAYS].reverse()) {
    const roads = findMarketRoads(cities, startDate, days, opts);
    if (roads.length > 0) return { days, roads };
  }
  return null;
}

export function stripParenName(name) {
  return String(name || '')
    .replace(/\s*\([^)]*\)\s*/g, '')
    .trim();
}

export function getNextSaturday(dateStr) {
  const wd = getWeekdayInfo(dateStr);
  const delta = (6 - wd.weekday + 7) % 7 || 7;
  return addDays(dateStr, delta);
}

export function formatRoadDaysLabel(days) {
  if (days === 2) return '이틀';
  if (days === 3) return '사흘';
  if (days === 5) return '닷새';
  return `${days}일`;
}

export function formatRoadChain(road) {
  if (!road || !Array.isArray(road.stops)) return '';
  return road.stops
    .map((s) => stripParenName(s.city.displayName || s.city.region))
    .join(' → ');
}

/** 그날 떠나는 길이 없을 때 첫 화면·날짜 화면 칸에 적는 말 */
export const DAY_ROAD_EMPTY = {
  headline: '다른 날 떠나 보기',
  routeText: '이날 떠나는 길은 찾지 못했습니다. 길이 있는 날을 찾아 드립니다.',
};

export function getDayRoadBanner(cities, dateStr) {
  const longest = findLongestRoad(cities, dateStr, { area: 'all', limit: 1 });
  if (!longest || !longest.roads || longest.roads.length === 0) return null;
  const road = longest.roads[0];
  const daysLabel = formatRoadDaysLabel(longest.days);
  const totalKm = Math.round(road.totalKm);
  return {
    days: longest.days,
    daysLabel,
    headline: `${daysLabel} 내내 장날`,
    routeText: `${formatRoadChain(road)}, ${totalKm}km`,
    totalKm,
    road,
  };
}

export function buildKakaoDirectionUrl(fromStop, toStop) {
  const cleanName = (m) =>
    String((m && m.name) || '')
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/,/g, ' ')
      .trim() || String((m && m.name) || '');
  const fromName = encodeURIComponent(cleanName(fromStop.market));
  const toName = encodeURIComponent(cleanName(toStop.market));
  return `https://map.kakao.com/link/from/${fromName},${fromStop.lat},${fromStop.lon}/to/${toName},${toStop.lat},${toStop.lon}`;
}

export function getRoadWindowCheckNote(startDate, days) {
  if (!parseDateStr(startDate) || !(days >= 1)) return '';
  const checkDays = [];
  for (let offset = 0; offset < days; offset++) {
    const d = addDays(startDate, offset);
    const p = parseDateStr(d);
    if (!p) continue;
    const holiday = getHolidayInfo(d);
    if (holiday.isMajorHolidayNeedCheck) {
      checkDays.push({
        dateStr: d,
        label: `${p.month}월 ${p.day}일`,
        reason: holiday.needCheckReason,
      });
    } else if (p.day === 31) {
      checkDays.push({
        dateStr: d,
        label: `${p.month}월 ${p.day}일`,
        reason: '31일',
      });
    }
  }
  if (checkDays.length === 0) return '';
  if (checkDays.length === 1) {
    const c = checkDays[0];
    return `${c.label}(${c.reason})은 개장 확인이 필요한 날이라 길에 넣지 않았습니다.`;
  }
  const reasons = [];
  for (const c of checkDays) {
    if (!reasons.includes(c.reason)) reasons.push(c.reason);
  }
  const first = checkDays[0];
  const last = checkDays[checkDays.length - 1];
  return `${first.label}~${last.label}(${reasons.join('·')})처럼 개장 확인이 필요한 날이 끼어 길에 넣지 않았습니다.`;
}

export function findRoadFallback(
  cities,
  startDate,
  days,
  { area = 'all', maxLookahead = 14 } = {}
) {
  const checkNote = getRoadWindowCheckNote(startDate, days);
  let sameDayShorter = null;
  const shorterDays = [...ROAD_DAYS].filter((d) => d < days).sort((a, b) => b - a);
  for (const d of shorterDays) {
    const roads = findMarketRoads(cities, startDate, d, { area, limit: 1 });
    if (roads.length > 0) {
      sameDayShorter = { dateStr: startDate, days: d, area, road: roads[0] };
      break;
    }
  }

  let nextAvailable = null;
  if (!sameDayShorter) {
    for (let offset = 1; offset <= maxLookahead; offset++) {
      const candidate = addDays(startDate, offset);
      const roads = findMarketRoads(cities, candidate, days, { area, limit: 1 });
      if (roads.length > 0) {
        nextAvailable = { dateStr: candidate, days, area, road: roads[0] };
        break;
      }
    }
    if (!nextAvailable) {
      for (let offset = 1; offset <= maxLookahead; offset++) {
        const candidate = addDays(startDate, offset);
        const longest = findLongestRoad(cities, candidate, { area, limit: 1 });
        if (longest && longest.roads.length > 0) {
          nextAvailable = {
            dateStr: candidate,
            days: longest.days,
            area,
            road: longest.roads[0],
          };
          break;
        }
      }
    }
  }

  return { checkNote, sameDayShorter, nextAvailable };
}

export function resolveRoadState(
  cities,
  rawParams = {},
  { defaultFrom = '', defaultDays = null } = {}
) {
  const validAreas = new Set(REGION_AREAS.map((a) => a.id));
  const isReasonableDate = (s) => {
    const p = parseDateStr(s);
    return Boolean(p && p.year >= 2000 && p.year <= 2100);
  };

  const fallbackFrom = isReasonableDate(defaultFrom)
    ? defaultFrom
    : getNextSaturday(getTodayKST());
  const from = isReasonableDate(rawParams.from) ? rawParams.from : fallbackFrom;
  const area =
    typeof rawParams.area === 'string' && validAreas.has(rawParams.area)
      ? rawParams.area
      : 'all';

  const parsedDays =
    rawParams.days !== undefined && rawParams.days !== null && String(rawParams.days).trim() !== ''
      ? Number(rawParams.days)
      : NaN;
  let days;
  if (ROAD_DAYS.includes(parsedDays)) {
    days = parsedDays;
  } else if (from === fallbackFrom && area === 'all' && ROAD_DAYS.includes(defaultDays)) {
    days = defaultDays;
  } else {
    const longest = findLongestRoad(cities, from, { area, limit: 1 });
    days = longest ? longest.days : ROAD_DAYS[ROAD_DAYS.length - 1];
  }

  const roads = findMarketRoads(cities, from, days, { area, limit: 3 });
  const rawIdx =
    rawParams.i !== undefined && rawParams.i !== null ? String(rawParams.i).trim() : '';
  let activeIndex = /^\d+$/.test(rawIdx) ? Number(rawIdx) : 0;
  if (activeIndex < 0 || activeIndex >= roads.length) activeIndex = 0;

  const road = roads.length > 0 ? roads[activeIndex] : null;
  const altRoads = roads
    .map((r, idx) => ({ index: idx, road: r }))
    .filter((entry) => entry.index !== activeIndex)
    .slice(0, 2);
  const fallback = road ? null : findRoadFallback(cities, from, days, { area });

  return {
    from,
    days,
    area,
    i: activeIndex,
    roads,
    road,
    altRoads,
    fallback,
  };
}

export function buildRoadICS(road, { area = 'all' } = {}) {
  if (!road || !Array.isArray(road.stops) || road.stops.length === 0) return '';
  const firstStop = road.stops[0];
  const parsedStart = parseDateStr(firstStop.dateStr);
  const startLabel = parsedStart
    ? `${parsedStart.month}월 ${parsedStart.day}일`
    : firstStop.dateStr;
  const daysLabel = formatRoadDaysLabel(road.stops.length);
  const areaLabel = getAreaLabel(area);
  const calName = `${daysLabel} 장돌뱅이 길 (${startLabel}, ${areaLabel})`;
  const stamp = `${firstStop.dateStr.replace(/-/g, '')}T000000Z`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GaneunNariJangnal//KR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeICS(calName)}`,
  ];

  for (const stop of road.stops) {
    const dtStart = stop.dateStr.replace(/-/g, '');
    const dtEnd = addDays(stop.dateStr, 1).replace(/-/g, '');
    const cityLabel = stripParenName(
      stop.city.displayName || stop.city.name || stop.city.region
    );
    const marketName = stop.market.name;
    const summary = `${cityLabel} 장날 · ${marketName}`;
    const location = stop.market.address
      ? `${marketName}(${stop.market.address})`
      : marketName;
    const places = formatDayPlacesSummary(stop.city.places || [], stop.dateStr);
    const descParts = [`${daysLabel} 장돌뱅이 길(${formatRoadChain(road)}).`];
    if (places.text) descParts.push(`${places.text}.`);
    descParts.push('자료: 전국전통시장표준데이터, 시·군 안내.');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:jangnal-road-${dtStart}-${stop.city.slug}@ganeunnari`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    lines.push(`SUMMARY:${escapeICS(summary)}`);
    lines.push(`LOCATION:${escapeICS(location)}`);
    lines.push(`DESCRIPTION:${escapeICS(descParts.join(' '))}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function getNearestMarketRegions(regionObj, allRegions, limit = 3) {
  if (!regionObj || !regionObj.center || !Array.isArray(allRegions)) return [];
  const candidates = [];
  for (const r of allRegions) {
    if (!r || r.region === regionObj.region) continue;
    if (!r.markets || r.markets.length === 0) continue;
    if (!r.center) continue;
    const distanceKm = haversineKm(regionObj.center, r.center);
    if (Number.isFinite(distanceKm)) {
      candidates.push({ region: r, distanceKm });
    }
  }
  candidates.sort((a, b) => {
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return (a.region.displayName || a.region.region).localeCompare(
      b.region.displayName || b.region.region,
      'ko'
    );
  });
  return candidates.slice(0, limit);
}

export function getTenDayStrip(markets) {
  const strip = [];
  for (let slot = 1; slot <= 10; slot++) {
    const matched = (markets || []).filter((m) => {
      const slots = m.slots || parseCycle(m.cycle) || [];
      return slots.includes(slot);
    });
    const daysText =
      slot === 1
        ? '1·11·21일'
        : slot === 10
          ? '10·20·30일'
          : `${slot}·${slot + 10}·${slot + 20}일`;
    strip.push({
      slot,
      daysText,
      note: slot === 1 ? '31일 확인 필요' : null,
      markets: matched,
    });
  }
  return strip;
}

export function formatKoreanWeek(weekStartStr) {
  const p = parseDateStr(weekStartStr);
  if (!p) return weekStartStr || '';
  return `${p.year}년 ${p.month}월 ${p.day}일 주`;
}

export function formatKoreanDate(dateStr) {
  const p = parseDateStr(dateStr);
  if (!p) return dateStr || '';
  const wd = getWeekdayInfo(dateStr);
  return `${p.year}년 ${p.month}월 ${p.day}일 (${wd.short})`;
}

// ==================== 151개 시·군 침묵 집계·찾기·문장 도우미 ====================
export function hasBatchim(word) {
  const s = String(word || '').trim();
  if (!s) return false;
  const last = s[s.length - 1];
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 !== 0;
  }
  if (/[013678]/.test(last)) return true;
  return false;
}

export function withEunNeun(word) {
  const s = String(word || '').trim();
  if (!s) return '';
  return `${s}${hasBatchim(s) ? '은' : '는'}`;
}

export function getTownSubjectName(town) {
  const region = String((town && town.region) || '').trim();
  if (!region) return '';
  const parts = region.split(/\s+/);
  if (parts.length < 2) return region;
  const sigungu = parts[1];
  const base = sigungu.replace(/[시군]$/, '');
  if (AMBIGUOUS_SHORT_NAMES.has(base)) {
    return region;
  }
  return sigungu;
}

export function formatTownResultSentence(town, silence) {
  const subject = withEunNeun(getTownSubjectName(town));
  if (!subject) return '';
  const answers = Number(silence && silence.answers) || 0;
  if (town && town.silent) {
    return `${subject} AI 답 ${answers}개에 한 번도 나오지 않았습니다.`;
  }
  if (town && town.example) {
    return `${subject} AI 답에 나왔습니다. 예: ${town.example}`;
  }
  if (town && town.foundWeek) {
    return `${subject} AI 답에 나왔습니다. (${formatKoreanWeek(town.foundWeek)})`;
  }
  return `${subject} AI 답에 나왔습니다.`;
}

export function formatTownNextMarketLine(markets, fromDateStr) {
  if (!Array.isArray(markets) || markets.length === 0) {
    return '전국전통시장표준데이터에는 날을 정해 서는 장이 없습니다.';
  }
  const next = getNextMarketDay(markets, fromDateStr);
  if (!next) {
    return '전국전통시장표준데이터에는 날을 정해 서는 장이 없습니다.';
  }
  const p = parseDateStr(next.dateStr);
  const wd = getWeekdayInfo(next.dateStr);
  const md = p ? `${p.month}월 ${p.day}일(${wd.short})` : next.dateStr;
  const names = next.markets.map((m) => m.name).join(' · ');
  const checkSuffix = next.status === 'needs_check' ? ' (확인 필요)' : '';
  return `다음 장날 ${md} ${names}${checkSuffix}`;
}

export function formatSilenceWeeks(weeks) {
  const list = Array.isArray(weeks) ? weeks.filter(Boolean) : [];
  if (list.length === 0) return '';
  if (list.length === 1) return formatKoreanWeek(list[0]);
  const parts = list.map((w) => ({ raw: w, p: parseDateStr(w) }));
  if (list.length === 2) {
    const a = parts[0];
    const b = parts[1];
    if (a.p && b.p) {
      const first = `${a.p.year}년 ${a.p.month}월 ${a.p.day}일 주`;
      if (a.p.year === b.p.year && a.p.month === b.p.month) {
        return `${first}와 ${b.p.day}일 주`;
      }
      if (a.p.year === b.p.year) {
        return `${first}와 ${b.p.month}월 ${b.p.day}일 주`;
      }
      return `${first}와 ${b.p.year}년 ${b.p.month}월 ${b.p.day}일 주`;
    }
    return `${formatKoreanWeek(list[0])}와 ${formatKoreanWeek(list[1])}`;
  }
  const labels = [];
  let prev = null;
  for (const item of parts) {
    if (!item.p) {
      labels.push(item.raw);
      prev = null;
      continue;
    }
    if (prev && prev.year === item.p.year && prev.month === item.p.month) {
      labels.push(`${item.p.day}일 주`);
    } else if (prev && prev.year === item.p.year) {
      labels.push(`${item.p.month}월 ${item.p.day}일 주`);
    } else {
      labels.push(`${item.p.year}년 ${item.p.month}월 ${item.p.day}일 주`);
    }
    prev = item.p;
  }
  return labels.join(', ');
}

export function formatSilenceMethod(silence) {
  const weeksLabel = formatSilenceWeeks(silence && silence.weeks);
  const models = Number(silence && silence.models) || 0;
  const questions = Number(silence && silence.questions) || 0;
  const answers = Number(silence && silence.answers) || 0;
  const lead = weeksLabel
    ? `셈: GenRank.com의 ${weeksLabel}, AI ${models}곳에 질문 ${questions}개를 물은 답 ${answers}개.`
    : `셈: GenRank.com의 AI ${models}곳에 질문 ${questions}개를 물은 답 ${answers}개.`;
  return `${lead} 시·군 이름이나 그 안의 산·절·바다·축제·시장이 나오면 나온 것으로 쳤습니다. 여러 고장에 걸친 산과 세계유산은 걸친 고장 모두 나온 것으로 쳤고, 강이나 남해안처럼 넓은 이름만 나온 것은 뺐습니다. 특별시·광역시·세종·제주는 세지 않았습니다.`;
}

function normalizeTownQuery(raw) {
  let q = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!q) return '';
  // 시장 주소에 적힌 시·도 이름으로도 찾는다
  if (/^전남광주통합특별시/.test(q)) {
    q = (/[시군]$/.test(q) ? '전남 ' : '광주 ') + q.replace(/^전남광주통합특별시\s*/, '');
  }
  for (const [full, short] of Object.entries(PROVINCE_SHORT)) {
    if (q.startsWith(full)) {
      q = short + q.slice(full.length);
      break;
    }
  }
  return q.trim();
}

export function searchTowns(query, towns = [], cities = []) {
  const q = normalizeTownQuery(query);
  if (!q) return { kind: 'empty', towns: [], cities: [] };
  const qCompact = q.replace(/\s+/g, '');

  const townRegionSet = new Set();
  const matchedTowns = [];
  for (const t of Array.isArray(towns) ? towns : []) {
    if (!t || !t.region) continue;
    townRegionSet.add(t.region);
    const parts = t.region.split(/\s+/);
    const sido = parts[0] || '';
    const sigungu = parts[1] || sido;
    const base = sigungu.replace(/[시군]$/, '');
    const display = t.displayName || formatRegionDisplayName(t.region);
    const keys = new Set([
      t.region,
      `${sido} ${base}`,
      `${sido}${sigungu}`,
      `${sido}${base}`,
      display,
      display.replace(/\s+/g, ''),
      sigungu,
      base,
    ]);
    if (keys.has(q) || keys.has(qCompact)) {
      matchedTowns.push(t);
    }
  }

  const matchedCities = [];
  for (const c of Array.isArray(cities) ? cities : []) {
    if (!c || !c.region || townRegionSet.has(c.region)) continue;
    const parts = c.region.split(/\s+/);
    const display = c.displayName || formatRegionDisplayName(c.region);
    const keys = new Set([c.region, display, display.replace(/\s+/g, '')]);
    if (parts.length === 1) {
      const metro = parts[0];
      if (metro === '서울') {
        keys.add('서울특별시');
        keys.add('서울시');
      } else if (metro === '세종') {
        keys.add('세종특별자치시');
        keys.add('세종시');
      } else {
        keys.add(`${metro}광역시`);
        if (metro !== '광주') {
          keys.add(`${metro}시`);
        }
      }
    } else {
      const sido = parts[0];
      const sigungu = parts[1];
      const base = sigungu.replace(/[시군]$/, '');
      keys.add(`${sido} ${base}`);
      keys.add(`${sido}${sigungu}`);
      keys.add(`${sido}${base}`);
      keys.add(sigungu);
      keys.add(base);
      if (sido === '제주') {
        keys.add('제주');
        keys.add('제주도');
        keys.add('제주특별자치도');
      }
    }
    if (keys.has(q) || keys.has(qCompact)) {
      matchedCities.push(c);
    }
  }

  if (matchedTowns.length === 1 && matchedCities.length === 0) {
    return { kind: 'town', town: matchedTowns[0], towns: matchedTowns, cities: [] };
  }
  if (matchedTowns.length === 0 && matchedCities.length > 0) {
    return { kind: 'metro', towns: [], cities: matchedCities };
  }
  if (matchedTowns.length + matchedCities.length >= 2) {
    return { kind: 'ambiguous', towns: matchedTowns, cities: matchedCities };
  }
  return { kind: 'none', towns: [], cities: [] };
}

// 좌표가 있으면 카카오맵 핀 링크(이름으로 검색되지 않는 장도 자리가 바로 나온다), 없으면 카카오맵 주소 검색
export function buildMapUrl(regionName, market) {
  // 「영주공설시장(영주장)」처럼 괄호가 붙은 이름은 지도에서 검색되지 않아 괄호를 뺀다. 쉼표는 링크 구분자라 뺀다
  const name =
    market.name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/,/g, ' ').trim() || market.name;
  if (Number.isFinite(market.lat) && Number.isFinite(market.lon)) {
    return `https://map.kakao.com/link/map/${encodeURIComponent(name)},${market.lat},${market.lon}`;
  }
  const q = market.address || `${regionName} ${name}`;
  return `https://map.kakao.com/link/search/${encodeURIComponent(q)}`;
}

function escapeICS(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function buildCityICS(city, fromDateStr, horizonDays = 30) {
  const label = city.displayName || city.name || city.region;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GaneunNariJangnal//KR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeICS(`${label} 오일장 달력`)}`,
  ];

  const stamp = `${fromDateStr.replace(/-/g, '')}T000000Z`;
  for (let offset = 0; offset < horizonDays; offset++) {
    const dateStr = addDays(fromDateStr, offset);
    const openMarkets = (city.markets || []).filter(
      (m) => getMarketStatusOnDate(m, dateStr).status === 'open'
    );
    if (openMarkets.length === 0) continue;

    const dtStart = dateStr.replace(/-/g, '');
    const dtEnd = addDays(dateStr, 1).replace(/-/g, '');
    const names = openMarkets.map((m) => m.name).join(', ');
    const locations = openMarkets.map((m) => `${m.name}(${m.address})`).join(' / ');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:jangnal-${city.slug}-${dtStart}@ganeunnari`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    lines.push(`SUMMARY:${escapeICS(`${label} 장날: ${names}`)}`);
    lines.push(`LOCATION:${escapeICS(locations)}`);
    lines.push(
      `DESCRIPTION:${escapeICS(`${label} 오일장(${names}). 자료: 전국전통시장표준데이터, 시·군 안내. 31일 및 명절 연휴는 현지 개장 여부 확인 필요.`)}`
    );
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * buildCityICS(city, fromDateStr, horizonDays)에서
 * 확정 장날이 없고 확인 필요(needs_check) 장만 있어 달력에서 빠지는 날 목록 반환
 */
export function getCityICSExcludedCheckDays(cityOrMarkets, fromDateStr, horizonDays = 30) {
  const markets = Array.isArray(cityOrMarkets)
    ? cityOrMarkets
    : (cityOrMarkets && cityOrMarkets.markets) || [];
  if (markets.length === 0 || !parseDateStr(fromDateStr)) return [];
  const out = [];
  for (let offset = 0; offset < horizonDays; offset++) {
    const dateStr = addDays(fromDateStr, offset);
    let hasOpen = false;
    const checkMarkets = [];
    const reasons = [];
    for (const m of markets) {
      const res = getMarketStatusOnDate(m, dateStr);
      if (res.status === 'open') {
        hasOpen = true;
        break;
      }
      if (res.status === 'needs_check') {
        checkMarkets.push(m);
        if (res.reason && !reasons.includes(res.reason)) reasons.push(res.reason);
      }
    }
    if (!hasOpen && checkMarkets.length > 0) {
      out.push({ dateStr, offsetDays: offset, markets: checkMarkets, reasons });
    }
  }
  return out;
}

export function formatCityICSExcludedNote(excludedDays, mode = 'pre') {
  if (!Array.isArray(excludedDays) || excludedDays.length === 0) return '';
  const first = excludedDays[0];
  const firstDateStr = typeof first === 'string' ? first : first && first.dateStr;
  if (!firstDateStr) return '';
  const p = parseDateStr(firstDateStr);
  const firstLabel = p ? `${p.month}월 ${p.day}일` : firstDateStr;
  const rest = excludedDays.length - 1;
  const target = rest > 0 ? `${firstLabel} 외 ${rest}일` : firstLabel;
  return mode === 'post'
    ? `${target}은 확인이 필요해 뺐습니다.`
    : `${target}은 확인이 필요해 빠집니다.`;
}

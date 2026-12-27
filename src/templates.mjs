import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DAY_ROAD_EMPTY,
  ROAD_DAYS,
  addDays,
  buildKakaoDirectionUrl,
  buildMapUrl,
  findLongestRoad,
  formatAllAiDayLine,
  formatCheckDaysNote,
  formatCityICSExcludedNote,
  formatDayPlacesSummary,
  formatFindings,
  formatKoreanDate,
  formatKoreanWeek,
  formatRoadChain,
  formatRoadDaysLabel,
  formatSilenceMethod,
  formatSilenceWeeks,
  formatTownNextMarketLine,
  formatTownResultSentence,
  getAreaLabel,
  getCheckDaysBefore,
  getCityICSExcludedCheckDays,
  getDateTone,
  getDayCitiesSummary,
  getDayNotice,
  getDayRoadBanner,
  isQuietNotice,
  getHolidayInfo,
  getLunarDate,
  getNearestMarketRegions,
  getNextMarketDay,
  getNextSaturday,
  getRegionAreas,
  getTenDayStrip,
  getWeekdayInfo,
  parseDateStr,
  resolveRoadState,
  pickPlaceTopQuestion,
} from './jangnal.mjs';

const __templatesDir = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STYLE_CSS = fs.readFileSync(path.join(__templatesDir, 'style.css'), 'utf8');

export function buildInlineCss(cssRaw, basePath = '') {
  const raw = typeof cssRaw === 'string' ? cssRaw : DEFAULT_STYLE_CSS;
  return raw.replace(/url\((['"]?)\/fonts\//g, `url($1${basePath}/fonts/`);
}

export function escapeStyleContent(cssText) {
  return String(cssText || '').replace(/<\/style/gi, '<\\/style');
}

function renderNetStatusBox() {
  return '<div class="net-status is-hidden" id="net-status" role="status" aria-live="polite"><span class="net-status-text" id="net-status-text"></span><button type="button" class="net-retry-btn is-hidden" id="net-retry-btn">다시 받기</button></div>';
}

function renderNetStatusScript(dateStr) {
  const parsed = parseDateStr(dateStr);
  const md = parsed ? `${parsed.month}월 ${parsed.day}일` : String(dateStr || '');
  const slowMsg = `장날 자료를 받는 중입니다. 아래 목록은 ${md} 것입니다.`;
  const failMsg = `장날 자료를 받지 못했습니다. 아래 목록은 ${md} 것입니다.`;
  const offlineMsg = '인터넷이 끊겼습니다. 받아 둔 장날은 계속 볼 수 있습니다.';
  const jsonStr = (s) => JSON.stringify(s).replace(/</g, '\\u003c');
  return `<script>(function(){var box=document.getElementById('net-status'),txt=document.getElementById('net-status-text'),btn=document.getElementById('net-retry-btn');if(!box||!txt)return;var started=false,failed=false,slow=false,offline=false,slowMsg=${jsonStr(slowMsg)},failMsg=${jsonStr(failMsg)},offlineMsg=${jsonStr(offlineMsg)};function show(m,err,retry){txt.textContent=m;box.classList.remove('is-hidden');box.classList.toggle('is-error',!!err);if(btn)btn.classList.toggle('is-hidden',!retry);}function hide(){txt.textContent='';box.classList.add('is-hidden');box.classList.remove('is-error');if(btn)btn.classList.add('is-hidden');}function render(){if(offline){show(offlineMsg,false,false);}else if(started){hide();}else if(failed){show(failMsg,true,true);}else if(slow){show(slowMsg,false,false);}else{hide();}}if(btn)btn.addEventListener('click',function(){window.location.reload();});var timer=window.setTimeout(function(){if(!started&&!failed){slow=true;render();}},3000);function fail(){if(started)return;failed=true;slow=false;window.clearTimeout(timer);render();}function ready(){started=true;failed=false;slow=false;window.clearTimeout(timer);offline=(navigator.onLine===false);render();}window.__jangnalNet={ready:ready,fail:fail};window.addEventListener('offline',function(){offline=true;render();});window.addEventListener('online',function(){offline=false;render();});document.addEventListener('DOMContentLoaded',function(){if(!started)fail();});})();</script>`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function withBase(basePath, relPath) {
  const prefix = basePath || '';
  const clean = relPath.startsWith('/') ? relPath : `/${relPath}`;
  return `${prefix}${clean}`;
}

function absUrl(siteUrl, basePath, relPath) {
  return `${siteUrl}${withBase(basePath, relPath)}`;
}

function renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote, weeks = null }) {
  const weekLabel = (weeks && formatSilenceWeeks(weeks)) || formatKoreanWeek(weekStart);
  return `<footer class="sheet-footer">
  <div class="imprint-top">
    <a class="imprint-source" href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">출처: GenRank.com</a>
    <span class="imprint-week">${escapeHtml(weekLabel)}에 물은 답</span>
  </div>
  <p class="imprint-market">장날: 전국전통시장표준데이터(${escapeHtml(dataDate)})</p>${
    hasDraftNote
      ? '\n  <p class="draft-note">시안. 추천 자료는 공개 화면 한 쪽을 옮긴 값</p>'
      : ''
  }
</footer>`;
}

function renderHead({ title, description, canonicalUrl, ogImageUrl, basePath, inlineCss }) {
  const cssText = escapeStyleContent(
    typeof inlineCss === 'string' ? inlineCss : buildInlineCss(DEFAULT_STYLE_CSS, basePath)
  );
  return `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(withBase(basePath, '/favicon.svg'))}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}">
  <style>
${cssText}
  </style>
</head>`;
}

export function renderDayPage({
  dateStr,
  cities,
  towns = [],
  silence = null,
  modelsCount,
  questionsCount = 0,
  weekStart,
  sourceUrl = 'https://www.genrank.com/ko-kr/',
  dataDate,
  hasDraftNote = false,
  basePath = '',
  siteUrl = 'http://localhost:8080',
  startDate,
  endDate,
  isHome = false,
  marketTalk = null,
  marketTalkText = '',
  findingShortText = '',
  questionTexts = null,
  inlineCss,
}) {
  const effectiveQuestionTexts =
    questionTexts ||
    (() => {
      const map = {};
      for (const c of cities || []) {
        for (const q of c.questions || []) {
          if (q && q.slug && q.text && !map[q.slug]) map[q.slug] = q.text;
        }
      }
      return map;
    })();
  const parsed = parseDateStr(dateStr);
  const wd = getWeekdayInfo(dateStr);
  const lunar = getLunarDate(dateStr);
  const holiday = getHolidayInfo(dateStr);
  const tone = getDateTone(dateStr);
  const summary = getDayCitiesSummary(cities, dateStr);
  const notice = getDayNotice(dateStr, summary);
  const dayRoad = getDayRoadBanner(cities, dateStr);
  const dayRoadHref = dayRoad
    ? withBase(basePath, `/road/?from=${dateStr}&days=${dayRoad.days}`)
    : withBase(basePath, '/road/');

  const prevDate = addDays(dateStr, -1);
  const nextDate = addDays(dateStr, 1);
  const hasPrevStatic = prevDate >= startDate && prevDate <= endDate;
  const hasNextStatic = nextDate >= startDate && nextDate <= endDate;

  const prevHref = hasPrevStatic ? withBase(basePath, `/d/${prevDate}/`) : '#prev';
  const nextHref = hasNextStatic ? withBase(basePath, `/d/${nextDate}/`) : '#next';

  const openNames = summary.openCities.map((c) => c.city.displayName);
  const checkNames = summary.checkCities.map((c) => c.city.displayName);
  const dateKr = formatKoreanDate(dateStr);

  const title = isHome
    ? `가는 날이 장날 — ${dateKr} 오일장 일력`
    : `${dateKr} 장날 — 가는 날이 장날`;
  let description;
  if (openNames.length > 0) {
    const preview = openNames.slice(0, 8).join(', ');
    const more = openNames.length > 8 ? ` 외 ${openNames.length - 8}곳` : '';
    description = `${dateKr}에 오일장이 서는 AI 추천 여행지 ${openNames.length}곳: ${preview}${more}. 일력을 넘겨 여행지별 장날을 확인하세요.`;
  } else if (checkNames.length > 0) {
    const preview = checkNames.slice(0, 8).join(', ');
    const more = checkNames.length > 8 ? ` 외 ${checkNames.length - 8}곳` : '';
    description = `${dateKr} 개장 확인이 필요한 AI 추천 여행지 ${checkNames.length}곳: ${preview}${more}. (${notice})`;
  } else {
    description = `${dateKr} 오일장 일력 — 가는 날이 장날.`;
  }

  const canonicalPath = isHome ? '/' : `/d/${dateStr}/`;
  const canonicalUrl = absUrl(siteUrl, basePath, canonicalPath);
  const ogImageUrl = absUrl(
    siteUrl,
    basePath,
    isHome && silence && Number(silence.silentCount) > 0 ? '/og/silence.png' : '/og/home.png'
  );

  const lunarHtml = holiday.name
    ? `<span class="holiday-name">${escapeHtml(holiday.name)}</span><span class="meta-dot" aria-hidden="true">·</span><span>${escapeHtml(lunar.label)}</span>`
    : `<span>${escapeHtml(lunar.label)}</span>`;

  const renderCityItem = (item) => {
    const marketParts = item.markets.map((m) => m.name);
    if (item.status === 'open' && Array.isArray(item.checkMarkets)) {
      for (const cm of item.checkMarkets) {
        marketParts.push(`${cm.name} (확인\u00a0필요)`);
      }
    }
    const marketNames = marketParts.join(' · ');
    const placesSummary =
      item.placesSummary || formatDayPlacesSummary(item.city.places, dateStr);
    const statCount =
      typeof item.displayModelCount === 'number' && item.displayModelCount > 0
        ? item.displayModelCount
        : item.city.modelCount;
    const statText =
      statCount > 0 && modelsCount > 0
        ? `AI ${modelsCount}곳 중 ${statCount}곳`
        : '';
    const firstPlace =
      item.firstPlace ||
      placesSummary.firstPlace ||
      (Array.isArray(item.city.places) && item.city.places.length > 0
        ? item.city.places[0]
        : null);
    const statHref = firstPlace
      ? `https://www.genrank.com/ko-kr/e/${encodeURIComponent(firstPlace.slug || firstPlace.name)}`
      : '';
    const checkBadge =
      item.status === 'needs_check'
        ? ' <span class="check-tag">확인 필요</span>'
        : '';
    const rowClass = item.status === 'needs_check' ? 'city-row is-check' : 'city-row';
    const cityHref = withBase(basePath, `/city/${item.city.slug}/`);
    const statHtml = statText
      ? statHref
        ? `\n          <a class="city-row-stat" href="${escapeHtml(statHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(statText)}</a>`
        : `\n          <span class="city-row-stat">${escapeHtml(statText)}</span>`
      : '';
    const primaryMarket =
      Array.isArray(item.markets) && item.markets.length > 0 ? item.markets[0] : null;
    const mapUrl = primaryMarket ? buildMapUrl(item.city.region, primaryMarket) : '';
    const actionLinks = [];
    if (item.status !== 'needs_check') {
      actionLinks.push(
        `<a class="city-action-link city-ics-link" href="${escapeHtml(cityHref)}" data-ics-city="${escapeHtml(item.city.slug)}" data-ics-date="${escapeHtml(dateStr)}">달력에 넣기</a>`
      );
    }
    if (mapUrl) {
      actionLinks.push(
        `<a class="city-action-link city-map-link" href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer">지도</a>`
      );
    }
    const topQuestion = firstPlace
      ? pickPlaceTopQuestion(firstPlace, dateStr, effectiveQuestionTexts)
      : null;
    if (topQuestion) {
      const qHref = `https://www.genrank.com/ko-kr/q/${encodeURIComponent(topQuestion.slug)}`;
      const qLabel = topQuestion.text || topQuestion.slug;
      actionLinks.push(
        `<a class="city-action-link city-question-link" href="${escapeHtml(qHref)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(qLabel)}" title="${escapeHtml(qLabel)}">AI에 물은 질문</a>`
      );
    }
    const actionsHtml =
      actionLinks.length > 0
        ? `\n        <div class="city-row-actions">\n          ${actionLinks.join('\n          ')}\n        </div>`
        : '';

    return `      <li class="city-item">
        <div class="${rowClass}">
          <a class="city-row-main" href="${escapeHtml(cityHref)}">
            <span class="city-name">${escapeHtml(item.city.displayName)}${checkBadge}</span>
            <span class="city-markets">${escapeHtml(marketNames)}</span>${
              placesSummary.text
                ? `\n            <span class="city-places">${escapeHtml(placesSummary.text)}</span>`
                : ''
            }
          </a>${statHtml}
        </div>${actionsHtml}
      </li>`;
  };

  const allItems = [...summary.openCities, ...summary.checkCities];
  const visibleItems = allItems.slice(0, 10);
  const hiddenItems = allItems.slice(10);

  let listItemsHtml = '';
  if (visibleItems.length > 0) {
    listItemsHtml = visibleItems.map(renderCityItem).join('\n');
  } else {
    listItemsHtml =
      '      <li class="empty-row">이날 자료에 장날이 잡힌 여행지가 없습니다.</li>';
  }

  const moreCitiesHtml =
    hiddenItems.length > 0
      ? `<details class="more-cities-fold">
              <summary class="more-cities-summary">더 보기 (나머지 ${hiddenItems.length}곳)</summary>
              <ul class="city-list city-list-more">
${hiddenItems.map(renderCityItem).join('\n')}
              </ul>
            </details>`
      : '';

  const allCitiesItems = cities
    .map((c) => {
      const countLabel =
        c.markets.length > 0 ? `장 ${c.markets.length}곳` : '이 자료에는 장날이 없음';
      const cityHref = withBase(basePath, `/city/${c.slug}/`);
      return `          <li><a class="all-city-link" href="${escapeHtml(cityHref)}"><span>${escapeHtml(c.displayName)}</span><span class="all-city-count">${escapeHtml(countLabel)}</span></a></li>`;
    })
    .join('\n');

  const sectionHeading =
    summary.openCities.length === 0 && summary.checkCities.length > 0
      ? '이날 장날 확인이 필요한 여행지'
      : `이날 장이 서는 여행지 ${summary.openCities.length}곳`;

  const weekLabel = formatKoreanWeek(weekStart);

  const areaButtonsHtml = getRegionAreas()
    .map(
      (area) =>
        `              <button type="button" class="area-btn" data-area="${escapeHtml(area.id)}" aria-pressed="${area.id === 'all' ? 'true' : 'false'}">${escapeHtml(area.label)}</button>`
    )
    .join('\n');

  const allAiLine = formatAllAiDayLine(cities, modelsCount, dateStr);
  const allAiLineHtml = allAiLine
    ? `\n            <p class="all-ai-line" id="all-ai-line">${escapeHtml(allAiLine)}</p>`
    : '';

  const questionsEntryHtml =
    isHome && questionsCount > 0
      ? `\n          <a class="questions-entry-link" href="${escapeHtml(withBase(basePath, '/q/'))}"><span>질문으로 고르기 (${questionsCount}개)</span><span class="questions-entry-arrow" aria-hidden="true">보기</span></a>`
      : '';

  const showSilence = Boolean(isHome && silence && Number(silence.silentCount) > 0);

  const findingHtml =
    !showSilence && findingShortText && marketTalkText
      ? `\n            <p class="sheet-finding"><a class="finding-link" href="#market-talk">${escapeHtml(findingShortText)}</a></p>`
      : '';

  let silenceSectionHtml = '';
  if (showSilence) {
    const silentTowns = (Array.isArray(towns) ? towns : []).filter((t, i, all) => t && t.silent);
    const silentLinksHtml = silentTowns
      .map(
        (t, i, all) =>
          `<span class="silence-town"><a class="silence-town-link" href="${escapeHtml(withBase(basePath, `/town/${t.slug}/`))}">${escapeHtml(t.displayName)}</a>${i < all.length - 1 ? '<span class="silence-dot" aria-hidden="true">·</span>' : ''}</span>`
      )
      .join('\n              ');
    const datalistOptionsHtml = (Array.isArray(towns) ? towns : [])
      .map((t) => `                <option value="${escapeHtml(t.region)}"></option>`)
      .join('\n');
    silenceSectionHtml = `\n          <section class="silence" id="silence" aria-labelledby="silence-heading">
            <p class="silence-kicker">AI ${Number(silence.models) || modelsCount}곳에 국내 여행을 ${Number(silence.answers) || 0}번 물었습니다</p>
            <h2 class="silence-heading" id="silence-heading">AI가 한 번도 말하지 않은 고장</h2>
            <p class="silence-stat"><span class="silence-num">${Number(silence.silentCount) || 0}</span><span class="silence-unit">곳</span></p>
            <p class="silence-towns">${silentLinksHtml}</p>
            <p class="silence-market-line">이 가운데 ${Number(silence.silentWithMarketCount) || 0}곳에는 오일장이 섭니다.</p>
            <p class="silence-links">
              <a class="silence-meta-link" href="#silence-finding">세는 법</a>
              <span class="meta-dot" aria-hidden="true">·</span>
              <a class="silence-meta-link" href="${escapeHtml(withBase(basePath, '/town/'))}">${Number(silence.totalTowns) || towns.length}곳 모두 보기</a>
            </p>
            <form class="town-search-form" id="town-search-form" novalidate>
              <label class="town-search-label" for="town-input">우리 고장은 나왔을까?</label>
              <div class="town-search-row">
                <input class="town-input" id="town-input" name="town" type="text" list="town-datalist" placeholder="예: 진도" autocomplete="off">
                <button type="submit" class="town-search-btn" id="town-search-btn">찾기</button>
              </div>
              <datalist id="town-datalist">
${datalistOptionsHtml}
              </datalist>
            </form>
            <div class="town-result" id="town-result" aria-live="polite"></div>
          </section>`;
  }

  let bottomFindingsHtml = '';
  if (isHome) {
    const findings = formatFindings({
      cities,
      modelsCount,
      questionsCount,
      marketTalk,
      marketTalkText,
      weekStart,
      todayStr: dateStr,
      dataDate,
      silence: showSilence ? silence : null,
    });
    if (findings.length > 0) {
      const findingItemsHtml = findings
        .map((f) => {
          const linkHtml =
            f.linkUrl && f.linkLabel
              ? ` <a class="market-talk-link" href="${escapeHtml(f.linkUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.linkLabel)}</a>`
              : '';
          const textTag =
            f.id === 'market-talk'
              ? `<p class="market-talk-note" id="market-talk">${escapeHtml(f.text)}${linkHtml}</p>`
              : f.id === 'silence-finding'
                ? `<p class="finding-text" id="silence-finding">${escapeHtml(f.text)}${linkHtml}</p>`
                : `<p class="finding-text">${escapeHtml(f.text)}${linkHtml}</p>`;
          const methodTag = f.method
            ? `\n                <p class="finding-method">${escapeHtml(f.method)}</p>`
            : '';
          return `              <li class="finding-item">
                ${textTag}${methodTag}
              </li>`;
        })
        .join('\n');
      bottomFindingsHtml = `\n          <section class="findings-section" id="findings" aria-labelledby="findings-heading">
            <h2 class="sub-heading" id="findings-heading">자료에서 찾은 것</h2>
            <ol class="findings-list">
${findingItemsHtml}
            </ol>
          </section>`;
    }
  } else if (marketTalkText) {
    const extraDetail =
      weekStart === '2026-12-20'
        ? ' 가평 잣고을시장과 단양구경시장의 장날이었습니다.'
        : '';
    const qSlug = marketTalk && marketTalk.market_question;
    const qLinkHtml = qSlug
      ? ` <a class="market-talk-link" href="${escapeHtml(`https://www.genrank.com/ko-kr/q/${encodeURIComponent(qSlug)}`)}" target="_blank" rel="noopener noreferrer">전통시장 질문 보기</a>`
      : '';
    bottomFindingsHtml = `\n          <p class="market-talk-note" id="market-talk">${escapeHtml(marketTalkText + extraDetail)}${qLinkHtml}</p>`;
  }

  const savedCitiesHtml = isHome
    ? `\n          <section class="saved-cities-box" id="saved-cities-box" aria-label="내 여행지">
            <p class="saved-cities-empty">여행지 화면에서 「내 여행지로 두기」를 누르면, 다음 장날까지 며칠 남았는지 여기서 세어 드립니다.</p>
          </section>`
    : '';

  return `<!doctype html>
<html lang="ko">
${renderHead({ title, description, canonicalUrl, ogImageUrl, basePath, inlineCss })}
<body class="page-day" data-page="day" data-date="${escapeHtml(dateStr)}" data-base-path="${escapeHtml(basePath)}" data-is-home="${isHome ? '1' : '0'}" data-start-date="${escapeHtml(startDate)}" data-end-date="${escapeHtml(endDate)}">
  <main class="wall">
    <div class="calendar-pad" id="calendar-pad">
      <div class="calendar-metal" aria-hidden="true">
        <span class="metal-hole"></span>
        <span class="metal-hole"></span>
      </div>
      <div class="sheet-stack">
        <article class="calendar-sheet tone-${tone}" id="calendar-sheet">
          <div class="sheet-top-meta">
            <p class="sheet-brand">가는 날이 장날</p>
            <p class="sheet-what">AI가 추천한 여행지, 장 서는 날에 가세요.</p>${findingHtml}
          </div>${silenceSectionHtml}
          <header class="date-stage" id="date-stage">
            <div class="date-core">
              <span class="side-label" id="sheet-month">${parsed.month}월</span>
              <span class="big-day" id="sheet-day">${parsed.day}</span>
              <span class="side-label side-weekday" id="sheet-weekday">${escapeHtml(wd.long)}</span>
            </div>
            <p class="lunar-line" id="sheet-lunar">${lunarHtml}</p>
          </header>

          <nav class="day-controls" aria-label="날짜 이동">
            <a class="ctrl-btn${hasPrevStatic ? '' : ' is-edge'}" id="btn-prev" data-nav="prev" href="${escapeHtml(prevHref)}"${hasPrevStatic ? '' : ' aria-disabled="true"'}>전날</a>
            <label class="date-picker-wrap">
              <span class="sr-only">날짜 선택</span>
              <input class="date-input" id="date-input" type="date" value="${escapeHtml(dateStr)}" aria-label="날짜 선택">
            </label>
            <a class="ctrl-btn${hasNextStatic ? '' : ' is-edge'}" id="btn-next" data-nav="next" href="${escapeHtml(nextHref)}"${hasNextStatic ? '' : ' aria-disabled="true"'}>다음 날</a>
          </nav>${savedCitiesHtml}

          <a class="day-road-box" id="day-road-box" href="${escapeHtml(dayRoadHref)}">
            <span class="day-road-kicker">이날 떠나는 장돌뱅이 길</span>
            <span class="day-road-title" id="day-road-title">${escapeHtml((dayRoad || DAY_ROAD_EMPTY).headline)}</span>
            <span class="day-road-route" id="day-road-route">${escapeHtml((dayRoad || DAY_ROAD_EMPTY).routeText)}</span>
          </a>

          <details class="all-cities-fold">
            <summary class="all-cities-summary">여행지부터 고르기 (${cities.length}곳)</summary>
            <ul class="all-cities-list">
${allCitiesItems}
            </ul>
          </details>

          <section class="market-section" aria-labelledby="section-title">
            <h1 class="section-title" id="section-title">${escapeHtml(sectionHeading)}</h1>
            <p class="section-source">AI 추천: <a class="section-source-link" href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">GenRank.com, ${escapeHtml(weekLabel)}</a></p>${allAiLineHtml}
            <div class="area-filter is-hidden" id="area-filter" role="group" aria-label="권역 선택">
${areaButtonsHtml}
            </div>
            ${renderNetStatusBox()}
            <p class="stale-notice is-hidden" id="stale-notice"></p>
            <p class="check-notice${notice ? '' : ' is-hidden'}${isQuietNotice(notice) ? ' is-quiet' : ''}" id="day-notice">${escapeHtml(notice)}</p>
            <p class="ics-live" id="day-ics-status" aria-live="polite"></p>
            <ul class="city-list" id="city-list">
${listItemsHtml}
            </ul>
            <div id="more-cities-wrap">${moreCitiesHtml}</div>${questionsEntryHtml}
          </section>${bottomFindingsHtml}

          ${renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote })}
        </article>
        <div class="paper-edge paper-edge-1" aria-hidden="true"></div>
        <div class="paper-edge paper-edge-2" aria-hidden="true"></div>
      </div>
    </div>
  </main>
  ${renderNetStatusScript(dateStr)}
  <script defer src="${escapeHtml(withBase(basePath, '/jangnal.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
  <script defer src="${escapeHtml(withBase(basePath, '/data.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
  <script defer src="${escapeHtml(withBase(basePath, '/app.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
</body>
</html>
`;
}

function renderPlaceItem(p, { dateStr = null, questionTexts = null } = {}) {
  const entityUrl = `https://www.genrank.com/ko-kr/e/${encodeURIComponent(p.slug)}`;
  const statLabel = `질문 ${p.questionCount}개 · AI ${p.modelCount}곳`;
  const noteHtml = p.note ? `\n                <p class="place-note">${escapeHtml(p.note)}</p>` : '';
  const topQuestion = pickPlaceTopQuestion(p, dateStr, questionTexts);
  const qLinkHtml = topQuestion
    ? `\n                <div class="place-actions"><a class="place-question-link" href="${escapeHtml(`https://www.genrank.com/ko-kr/q/${encodeURIComponent(topQuestion.slug)}`)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(topQuestion.text || topQuestion.slug)}" title="${escapeHtml(topQuestion.text || topQuestion.slug)}">AI에 물은 질문</a></div>`
    : '';
  return `              <li class="place-item">
                <a class="place-link" href="${escapeHtml(entityUrl)}" target="_blank" rel="noopener noreferrer">
                  <span class="place-name">${escapeHtml(p.name)}</span>
                  <span class="place-stat">${escapeHtml(statLabel)}</span>
                </a>${noteHtml}${qLinkHtml}
              </li>`;
}

export function renderCityPage({
  city,
  cities,
  todayStr,
  modelsCount,
  weekStart,
  sourceUrl = 'https://www.genrank.com/ko-kr/',
  dataDate,
  hasDraftNote = false,
  basePath = '',
  siteUrl = 'http://localhost:8080',
  startDate,
  endDate,
  hasCityOgImage = false,
  questionTexts = null,
  inlineCss,
}) {
  const effectiveQuestionTexts =
    questionTexts ||
    (() => {
      const map = {};
      for (const q of city.questions || []) {
        if (q && q.slug && q.text) map[q.slug] = q.text;
      }
      return map;
    })();
  const weekLabel = formatKoreanWeek(weekStart);
  const next = getNextMarketDay(city.markets, todayStr);
  const strip = getTenDayStrip(city.markets);
  const nearest =
    city.markets.length === 0 ? getNearestMarketRegions(city, cities, 3) : [];

  const title =
    city.markets.length > 0
      ? `${city.displayName} 오일장 장날 (${city.markets.length}곳) — 가는 날이 장날`
      : `${city.displayName} 장날 안내 — 가는 날이 장날`;
  const description =
    city.markets.length > 0
      ? `${city.displayName}(${city.region}) 오일장 ${city.markets.length}곳의 장날 주기, 다음 장날(${next ? formatKoreanDate(next.dateStr) : ''}), AI 추천 장소, 주소, 주차장, 지도에서 보기.`
      : nearest.length > 0
        ? `${city.displayName}(${city.region}): 전국전통시장표준데이터(${dataDate}) 기준 이 자료에는 장날이 없음. AI 추천 장소와 가까운 장날 여행지 안내.`
        : `${city.displayName}(${city.region}): 전국전통시장표준데이터(${dataDate}) 기준 이 자료에는 장날이 없음. AI 추천 장소 안내.`;

  const canonicalUrl = absUrl(siteUrl, basePath, `/city/${city.slug}/`);
  const ogImagePath = hasCityOgImage ? `/og/${city.slug}.png` : '/og/home.png';
  const ogImageUrl = absUrl(siteUrl, basePath, ogImagePath);

  let marketContentHtml = '';
  if (city.markets.length === 0) {
    let nearbyHtml = '';
    if (nearest.length > 0) {
      const nearbyItems = nearest
        .map((n) => {
          const nearNext = getNextMarketDay(n.region.markets, todayStr);
          const distLabel = `${Math.max(1, Math.round(n.distanceKm))}km`;
          const nearCheckNote =
            nearNext && nearNext.status === 'open'
              ? formatCheckDaysNote(getCheckDaysBefore(n.region.markets, todayStr, nearNext.dateStr))
              : '';
          const nearTail =
            nearNext && nearNext.status === 'needs_check'
              ? ' (확인 필요)'
              : nearCheckNote
                ? ` (${nearCheckNote})`
                : '';
          const nextLabel = nearNext
            ? `다음 장날 ${formatKoreanDate(nearNext.dateStr)}${nearTail}`
            : '';
          const nearHref = withBase(basePath, `/city/${n.region.slug}/`);
          return `              <li class="nearby-item">
                <a class="nearby-link" href="${escapeHtml(nearHref)}">
                  <span class="nearby-main">
                    <span class="nearby-name">${escapeHtml(n.region.displayName)}</span>
                    ${nextLabel ? `<span class="nearby-next">${escapeHtml(nextLabel)}</span>` : ''}
                  </span>
                  <span class="nearby-dist">${escapeHtml(distLabel)}</span>
                </a>
              </li>`;
        })
        .join('\n');

      nearbyHtml = `\n
          <section class="nearby-section">
            <h2 class="sub-heading">가까운 장날 여행지</h2>
            <p class="nearby-note">시장 위치로 잰 직선 거리</p>
            <ul class="nearby-list">
${nearbyItems}
            </ul>
          </section>`;
    }

    marketContentHtml = `          <section class="city-empty-section">
            <h2 class="sub-heading">이 자료에는 장날이 없음</h2>
            <p class="empty-desc">전국전통시장표준데이터(${escapeHtml(dataDate)})에 날을 정해 서는 장날이 적혀 있지 않습니다. 상설장만 등록되어 있거나 장날 정보가 빠져 있을 수 있습니다.</p>
            <div class="save-city-row">
              <button type="button" class="save-city-btn" id="btn-save-city" data-city="${escapeHtml(city.slug)}" aria-pressed="false">내 여행지로 두기</button>
              <p class="save-city-note" id="save-city-status" aria-live="polite">최대 5곳, 이 휴대폰에만 남습니다.</p>
            </div>
          </section>${nearbyHtml}`;
  } else {
    const nextInRange = next && next.dateStr >= startDate && next.dateStr <= endDate;
    const offsetLabel =
      next && next.offsetDays === 0
        ? '오늘'
        : next && next.offsetDays === 1
          ? '내일'
          : next
            ? `${next.offsetDays}일 뒤`
            : '';
    const nextDateLabel = next ? formatKoreanDate(next.dateStr) : '';
    const nextMarketNames = next ? next.markets.map((m) => m.name).join(' · ') : '';
    const checkDaysBefore =
      next && next.status === 'open'
        ? getCheckDaysBefore(city.markets, todayStr, next.dateStr)
        : [];
    const checkBeforeNote = formatCheckDaysNote(checkDaysBefore, todayStr);
    const nextCheckTagHtml =
      next && next.status === 'needs_check'
        ? ' <span class="check-tag">확인 필요</span>'
        : checkBeforeNote
          ? ` <span class="check-tag">${escapeHtml(checkBeforeNote)}</span>`
          : '';
    const icsExcludedDays = getCityICSExcludedCheckDays(city, todayStr, 30);
    const icsPreHint = formatCityICSExcludedNote(icsExcludedDays, 'pre');

    const nextDateHtml = next
      ? nextInRange
        ? `<a class="next-date-link" href="${escapeHtml(withBase(basePath, `/d/${next.dateStr}/`))}">${escapeHtml(nextDateLabel)}</a> <span class="next-offset">${escapeHtml(offsetLabel)}</span>${nextCheckTagHtml}`
        : `<span class="next-date-text">${escapeHtml(nextDateLabel)}</span> <span class="next-offset">${escapeHtml(offsetLabel)}</span>${nextCheckTagHtml}`
      : '확인 가능한 장날이 없습니다.';

    const stripItemsHtml = strip
      .map((cell) => {
        const hasMarkets = cell.markets.length > 0;
        const namesHtml = hasMarkets
          ? cell.markets
              .map(
                (m) =>
                  `<span class="strip-mkt">${escapeHtml(m.forceCheck ? `${m.name} (확인\u00a0필요)` : m.name)}</span>`
              )
              .join('')
          : '<span class="strip-none">—</span>';
        const noteHtml =
          hasMarkets && cell.note
            ? `<span class="strip-note">${escapeHtml(cell.note)}</span>`
            : '';
        return `              <li class="strip-cell${hasMarkets ? ' has-market' : ''}">
                <div class="strip-head">
                  <span class="strip-slot">${cell.slot}</span>
                  <span class="strip-days">${escapeHtml(cell.daysText)}</span>
                </div>
                <div class="strip-body">${namesHtml}${noteHtml}</div>
              </li>`;
      })
      .join('\n');

    const marketItemsHtml = city.markets
      .map((m) => {
        const parkingLabel =
          m.parking === 'Y' ? '주차장 있음' : m.parking === 'N' ? '주차장 없음' : '';
        const has31 = (m.slots || []).includes(1);
        const cycleSuffix = m.forceCheck
          ? ' (확인 필요)'
          : has31
            ? ' (31일 확인 필요)'
            : '';
        const mapUrl = buildMapUrl(city.region, m);
        const fixLinkHtml = m.fixSource
          ? ` · <a class="mkt-fix-link" href="${escapeHtml(m.fixSource)}" target="_blank" rel="noopener noreferrer">근거</a>`
          : '';
        let fixNoteHtml = '';
        if (m.fixAction === 'add') {
          fixNoteHtml = `\n                <p class="mkt-fix-note">공공데이터에 상설장으로만 있어 장날을 더함${fixLinkHtml}</p>`;
        } else if (m.fixAction === 'fix') {
          fixNoteHtml = `\n                <p class="mkt-fix-note">공공데이터와 달라 바로잡음${fixLinkHtml}</p>`;
        } else if (m.fixAction === 'check') {
          fixNoteHtml = `\n                <p class="mkt-fix-note mkt-check-note">확인 필요 · ${escapeHtml(m.forceCheckReason || '다른 안내로 확인 안 됨')}${fixLinkHtml}</p>`;
        }
        return `              <li class="market-detail-item">
                <div class="mkt-head">
                  <strong class="mkt-name">${escapeHtml(m.name)}</strong>
                  <span class="mkt-cycle">${escapeHtml(m.cycle)}${escapeHtml(cycleSuffix)}</span>
                </div>
                <p class="mkt-addr">${escapeHtml(m.address)}</p>${fixNoteHtml}
                <div class="mkt-meta-row">
                  <span class="mkt-parking">${escapeHtml(parkingLabel)}</span>
                  <a class="map-link" href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer">지도에서 보기</a>
                </div>
              </li>`;
      })
      .join('\n');

    marketContentHtml = `          <section class="next-market-section" id="next-market-section">
            <h2 class="sub-heading">다음 장날</h2>
            <p class="next-date-line" id="next-date-line">${nextDateHtml}</p>
            <p class="next-markets-line" id="next-markets-line">${escapeHtml(nextMarketNames)}</p>
            <div class="ics-row">
              <button type="button" class="action-btn" id="btn-ics" data-city="${escapeHtml(city.slug)}">장날을 달력에 넣기</button>
              <button type="button" class="save-city-btn" id="btn-save-city" data-city="${escapeHtml(city.slug)}" aria-pressed="false">내 여행지로 두기</button>
              <span class="ics-hint" id="ics-status" aria-live="polite">${escapeHtml(icsPreHint)}</span>
            </div>
            <p class="save-city-note" id="save-city-status" aria-live="polite">최대 5곳, 이 휴대폰에만 남습니다.</p>
          </section>

          <section class="strip-section">
            <h2 class="sub-heading">날짜 끝자리로 보는 장날</h2>
            <ol class="ten-strip">
${stripItemsHtml}
            </ol>
          </section>

          <section class="market-detail-section">
            <h2 class="sub-heading">장 목록 (${city.markets.length}곳)</h2>
            <ul class="market-detail-list">
${marketItemsHtml}
            </ul>
          </section>`;
  }

  const nonFestivalPlaces = (city.places || []).filter((p) => p.kind !== '축제');
  const festivalPlaces = (city.places || []).filter((p) => p.kind === '축제');

  const placesSectionHtml =
    nonFestivalPlaces.length > 0
      ? `\n          <section class="places-section">
            <h2 class="sub-heading">AI가 여기서 추천한 곳</h2>
            <ul class="place-list">
${nonFestivalPlaces.map((p) => renderPlaceItem(p, { dateStr: todayStr, questionTexts: effectiveQuestionTexts })).join('\n')}
            </ul>
          </section>`
      : '';

  const festivalsSectionHtml =
    festivalPlaces.length > 0
      ? `\n          <section class="festivals-section">
            <h2 class="sub-heading">축제</h2>
            <p class="festival-note">기간은 공식 안내에서 확인하세요</p>
            <ul class="place-list">
${festivalPlaces.map((p) => renderPlaceItem(p, { dateStr: todayStr, questionTexts: effectiveQuestionTexts })).join('\n')}
            </ul>
          </section>`
      : '';

  const topQuestions = (city.questions || []).slice(0, 5);
  const questionsSectionHtml =
    topQuestions.length > 0
      ? `\n          <section class="questions-section">
            <h2 class="sub-heading">어떤 질문에서 나왔나</h2>
            <ul class="question-list">
${topQuestions
  .map((q) => {
    const qUrl = `https://www.genrank.com/ko-kr/q/${encodeURIComponent(q.slug)}`;
    const localLinkHtml =
      q.hasPage === false
        ? ''
        : `\n                  <a class="question-local-link" href="${escapeHtml(withBase(basePath, `/q/${q.slug}/`))}">장날 목록</a>`;
    return `              <li class="question-item">
                <div class="question-row">
                  <a class="question-link" href="${escapeHtml(qUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(q.text)}</a>${localLinkHtml}
                </div>
              </li>`;
  })
  .join('\n')}
            </ul>
          </section>`
      : '';

  const mentionHtml =
    city.modelCount > 0 && modelsCount > 0
      ? `<p class="city-mention">AI ${modelsCount}곳 중 ${city.modelCount}곳</p>`
      : '';
  const regionSubHtml =
    city.region !== city.displayName
      ? `<span class="city-region-full">${escapeHtml(city.region)}</span><span class="meta-dot" aria-hidden="true">·</span>`
      : '';

  return `<!doctype html>
<html lang="ko">
${renderHead({ title, description, canonicalUrl, ogImageUrl, basePath, inlineCss })}
<body class="page-city" data-page="city" data-city="${escapeHtml(city.slug)}" data-base-path="${escapeHtml(basePath)}" data-start-date="${escapeHtml(startDate)}" data-end-date="${escapeHtml(endDate)}">
  <main class="wall">
    <div class="calendar-pad">
      <div class="calendar-metal" aria-hidden="true">
        <span class="metal-hole"></span>
        <span class="metal-hole"></span>
      </div>
      <div class="sheet-stack">
        <article class="calendar-sheet">
          <div class="city-topbar">
            <a class="back-link" href="${escapeHtml(withBase(basePath, '/'))}">← 일력으로 돌아가기</a>
          </div>

          <header class="city-header">
            <div class="city-title-row">
              <h1 class="city-title">${escapeHtml(city.displayName)}</h1>
              ${mentionHtml}
            </div>
            <p class="genrank-line">
              ${regionSubHtml}<span class="genrank-week">${escapeHtml(weekLabel)} 측정</span>
            </p>
          </header>

          ${renderNetStatusBox()}

${marketContentHtml}${placesSectionHtml}${festivalsSectionHtml}${questionsSectionHtml}

          ${renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote })}
        </article>
        <div class="paper-edge paper-edge-1" aria-hidden="true"></div>
        <div class="paper-edge paper-edge-2" aria-hidden="true"></div>
      </div>
    </div>
  </main>
  ${renderNetStatusScript(todayStr)}
  <script defer src="${escapeHtml(withBase(basePath, '/jangnal.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
  <script defer src="${escapeHtml(withBase(basePath, '/data.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
  <script defer src="${escapeHtml(withBase(basePath, '/app.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
</body>
</html>
`;
}

export function renderQuestionsIndexPage({
  questions = [],
  modelsCount = 0,
  weekStart = '',
  sourceUrl = 'https://www.genrank.com/ko-kr/',
  dataDate = '',
  hasDraftNote = false,
  basePath = '',
  siteUrl = 'http://localhost:8080',
}) {
  const weekLabel = formatKoreanWeek(weekStart);
  const title = `질문으로 고르기 (${questions.length}개) — 가는 날이 장날`;
  const description = `AI ${modelsCount}곳에 물은 국내 여행 질문 ${questions.length}개와 질문별 추천 장소·오일장 장날 목록. (${weekLabel}, GenRank.com)`;
  const canonicalUrl = absUrl(siteUrl, basePath, '/q/');
  const ogImageUrl = absUrl(siteUrl, basePath, '/og/home.png');

  const itemsHtml = questions
    .map((q) => {
      const qHref = withBase(basePath, `/q/${q.slug}/`);
      const placeCount = Array.isArray(q.places) ? q.places.length : 0;
      return `              <li class="q-index-item">
                <a class="q-index-link" href="${escapeHtml(qHref)}">
                  <span class="q-index-text">${escapeHtml(q.text)}</span>
                  <span class="q-index-count">추천 ${placeCount}곳</span>
                </a>
              </li>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ko">
${renderHead({ title, description, canonicalUrl, ogImageUrl, basePath })}
<body class="page-questions" data-page="questions" data-base-path="${escapeHtml(basePath)}">
  <main class="wall">
    <div class="calendar-pad">
      <div class="calendar-metal" aria-hidden="true">
        <span class="metal-hole"></span>
        <span class="metal-hole"></span>
      </div>
      <div class="sheet-stack">
        <article class="calendar-sheet">
          <div class="city-topbar">
            <a class="back-link" href="${escapeHtml(withBase(basePath, '/'))}">← 일력으로 돌아가기</a>
          </div>

          <header class="q-header">
            <h1 class="q-title">질문으로 고르기 (${questions.length}개)</h1>
            <p class="q-meta-line">${escapeHtml(weekLabel)} 측정 · AI ${modelsCount}곳에 물은 국내 여행 질문</p>
          </header>

          <section class="q-index-section" aria-label="질문 목록">
            <ul class="q-index-list">
${itemsHtml}
            </ul>
          </section>

          ${renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote })}
        </article>
        <div class="paper-edge paper-edge-1" aria-hidden="true"></div>
        <div class="paper-edge paper-edge-2" aria-hidden="true"></div>
      </div>
    </div>
  </main>
</body>
</html>
`;
}

export function renderQuestionPage({
  question,
  todayStr,
  modelsCount = 0,
  weekStart = '',
  sourceUrl = 'https://www.genrank.com/ko-kr/',
  dataDate = '',
  hasDraftNote = false,
  basePath = '',
  siteUrl = 'http://localhost:8080',
  startDate = '',
  endDate = '',
}) {
  const weekLabel = formatKoreanWeek(weekStart);
  const places = Array.isArray(question.places) ? question.places : [];
  const genrankQuestionUrl = `https://www.genrank.com/ko-kr/q/${encodeURIComponent(question.slug)}`;

  const title = `${question.text} — 가는 날이 장날`;
  const previewNames = places.slice(0, 5).map((p) => p.name).join(', ');
  const moreText = places.length > 5 ? ` 외 ${places.length - 5}곳` : '';
  const description =
    places.length > 0
      ? `「${question.text}」 AI ${modelsCount}곳 추천 장소 ${places.length}곳(${previewNames}${moreText})과 여행지별 다음 오일장 장날.`
      : `「${question.text}」 AI 추천 장소와 여행지별 다음 오일장 장날.`;
  const canonicalUrl = absUrl(siteUrl, basePath, `/q/${question.slug}/`);
  const ogImageUrl = absUrl(siteUrl, basePath, '/og/home.png');

  const formatNextDatePart = (nextObj, targetMarkets) => {
    const dateLabel = formatKoreanDate(nextObj.dateStr);
    const inRange =
      startDate &&
      endDate &&
      nextObj.dateStr >= startDate &&
      nextObj.dateStr <= endDate;
    const dateHtml = inRange
      ? `<a class="q-city-market-link" href="${escapeHtml(withBase(basePath, `/d/${nextObj.dateStr}/`))}">${escapeHtml(dateLabel)}</a>`
      : escapeHtml(dateLabel);
    const checkDaysBefore =
      nextObj.status === 'open'
        ? getCheckDaysBefore(targetMarkets, todayStr, nextObj.dateStr)
        : [];
    const checkBeforeNote = formatCheckDaysNote(checkDaysBefore); /* 미리 만든 쪽이라 「오늘」 대신 날짜로 적는다 */
    const checkTag =
      nextObj.status === 'needs_check'
        ? ' <span class="check-tag">확인 필요</span>'
        : checkBeforeNote
          ? ` <span class="check-tag">${escapeHtml(checkBeforeNote)}</span>`
          : '';
    return `${dateHtml}${checkTag}`;
  };

  const placeItemsHtml = places
    .map((p) => {
      const entityUrl = `https://www.genrank.com/ko-kr/e/${encodeURIComponent(p.slug || p.name)}`;
      const statLabel = `AI ${modelsCount}곳 중 ${p.modelCount}곳`;
      const cityRowsHtml = (p.cities || [])
        .map((c) => {
          const cityHref = withBase(basePath, `/city/${c.slug}/`);
          const cityPlace = (c.places || []).find((cp) => cp.name === p.name) || null;
          const placeKind = (cityPlace && cityPlace.kind) || p.kind || '';
          const placeMarketName = (cityPlace && cityPlace.marketName) || p.marketName || '';
          const placeMarketKind = (cityPlace && cityPlace.marketKind) || p.marketKind || '';
          const isMarketPlace = placeKind === '시장' || Boolean(placeMarketKind);

          let marketHtml = '';
          let otherRowHtml = '';

          if (isMarketPlace) {
            const markets = Array.isArray(c.markets) ? c.markets : [];
            const ownMarket = placeMarketName
              ? markets.find((m) => m.name === placeMarketName) || null
              : null;
            const otherMarkets = placeMarketName
              ? markets.filter((m) => m.name !== placeMarketName)
              : markets;

            if (placeMarketKind === 'periodic') {
              const nextOwn = ownMarket ? getNextMarketDay([ownMarket], todayStr) : null;
              if (nextOwn) {
                marketHtml = `<span class="q-city-market">이 시장의 다음 장날 ${formatNextDatePart(nextOwn, [ownMarket])}</span>`;
              } else {
                marketHtml = '<span class="q-city-market">이 시장의 장날은 확인 필요</span>';
              }
            } else if (placeMarketKind === 'daily') {
              marketHtml = '<span class="q-city-market">상설시장 (쉬는 날은 시장마다 다름)</span>';
            } else {
              marketHtml = '<span class="q-city-market">이 시장의 장날은 확인 필요</span>';
            }

            if (otherMarkets.length > 0) {
              const nextOther = getNextMarketDay(otherMarkets, todayStr);
              if (nextOther) {
                const otherNames = nextOther.markets.map((m) => m.name).join(' · ');
                otherRowHtml = `\n                  <div class="q-place-other-row">${escapeHtml(c.displayName)}의 다른 장: ${formatNextDatePart(nextOther, otherMarkets)} ${escapeHtml(otherNames)}</div>`;
              }
            }
          } else if (!c.markets || c.markets.length === 0) {
            marketHtml = '<span class="q-city-market">이 자료에는 장날이 없음</span>';
          } else {
            const next = getNextMarketDay(c.markets, todayStr);
            if (next) {
              const marketNames = next.markets.map((m) => m.name).join(' · ');
              marketHtml = `<span class="q-city-market">${escapeHtml(c.displayName)}의 다음 장날 ${formatNextDatePart(next, c.markets)} · ${escapeHtml(marketNames)}</span>`;
            } else {
              marketHtml = '<span class="q-city-market">확인 필요</span>';
            }
          }

          return `                  <div class="q-place-city-row">
                    <a class="q-city-link" href="${escapeHtml(cityHref)}">${escapeHtml(c.displayName)}</a>
                    ${marketHtml}
                  </div>${otherRowHtml}`;
        })
        .join('\n');

      return `              <li class="q-place-item">
                <div class="q-place-head">
                  <a class="q-place-link" href="${escapeHtml(entityUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.name)}</a>
                  <span class="q-place-stat">${escapeHtml(statLabel)}</span>
                </div>
                <div class="q-place-cities">
${cityRowsHtml}
                </div>
              </li>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ko">
${renderHead({ title, description, canonicalUrl, ogImageUrl, basePath })}
<body class="page-question" data-page="question" data-question="${escapeHtml(question.slug)}" data-base-path="${escapeHtml(basePath)}">
  <main class="wall">
    <div class="calendar-pad">
      <div class="calendar-metal" aria-hidden="true">
        <span class="metal-hole"></span>
        <span class="metal-hole"></span>
      </div>
      <div class="sheet-stack">
        <article class="calendar-sheet">
          <div class="city-topbar q-topbar">
            <a class="back-link" href="${escapeHtml(withBase(basePath, '/'))}">← 일력으로 돌아가기</a>
            <a class="back-link q-list-link" href="${escapeHtml(withBase(basePath, '/q/'))}">질문 목록</a>
          </div>

          <header class="q-header">
            <h1 class="q-title">${escapeHtml(question.text)}</h1>
            <p class="q-meta-line">
              <a class="q-genrank-link" href="${escapeHtml(genrankQuestionUrl)}" target="_blank" rel="noopener noreferrer">GenRank.com에서 이 질문의 답 보기</a>
              <span class="genrank-week">${escapeHtml(weekLabel)} 측정</span>
            </p>
          </header>

          <section class="q-places-section">
            <h2 class="sub-heading">AI가 추천한 장소 (${places.length}곳)</h2>
            <ul class="q-place-list">
${placeItemsHtml}
            </ul>
          </section>

          ${renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote })}
        </article>
        <div class="paper-edge paper-edge-1" aria-hidden="true"></div>
        <div class="paper-edge paper-edge-2" aria-hidden="true"></div>
      </div>
    </div>
  </main>
</body>
</html>
`;
}

export function renderNotFoundPage({
  weekStart,
  sourceUrl = 'https://www.genrank.com/ko-kr/',
  dataDate,
  hasDraftNote = false,
  basePath = '',
  siteUrl = 'http://localhost:8080',
  inlineCss,
}) {
  const title = '쪽을 찾을 수 없습니다 — 가는 날이 장날';
  const description = '요청하신 날짜나 여행지 쪽을 찾을 수 없습니다. 오늘 오일장 일력으로 이동하세요.';
  const canonicalUrl = absUrl(siteUrl, basePath, '/404.html');
  const ogImageUrl = absUrl(siteUrl, basePath, '/og/home.png');

  return `<!doctype html>
<html lang="ko">
${renderHead({ title, description, canonicalUrl, ogImageUrl, basePath, inlineCss })}
<body class="page-404" data-page="404" data-base-path="${escapeHtml(basePath)}">
  <main class="wall">
    <div class="calendar-pad">
      <div class="calendar-metal" aria-hidden="true">
        <span class="metal-hole"></span>
        <span class="metal-hole"></span>
      </div>
      <div class="sheet-stack">
        <article class="calendar-sheet">
          <div class="sheet-top-meta">
            <p class="sheet-brand">가는 날이 장날</p>
            <p class="sheet-what">AI가 추천한 여행지, 장 서는 날에 가세요.</p>
          </div>
          <section class="not-found-section">
            <p class="not-found-code" aria-hidden="true">404</p>
            <h1 class="not-found-title">찾으시는 쪽이 없습니다</h1>
            <p class="not-found-desc">주소가 바뀌었거나 없는 날짜·여행지입니다. 오늘 일력에서 다시 찾아보세요.</p>
            <a class="action-btn not-found-btn" href="${escapeHtml(withBase(basePath, '/'))}">오늘 장날 보러 가기</a>
          </section>
          ${renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote })}
        </article>
        <div class="paper-edge paper-edge-1" aria-hidden="true"></div>
        <div class="paper-edge paper-edge-2" aria-hidden="true"></div>
      </div>
    </div>
  </main>
</body>
</html>
`;
}

export function renderRoadPage({
  todayStr,
  cities,
  weekStart = '',
  sourceUrl = 'https://www.genrank.com/ko-kr/',
  dataDate = '',
  hasDraftNote = false,
  basePath = '',
  siteUrl = 'http://localhost:8080',
  startDate = '',
  endDate = '',
  questionTexts = null,
  inlineCss,
}) {
  const defaultFrom = getNextSaturday(todayStr);
  const state = resolveRoadState(cities, {}, { defaultFrom });
  const fromParsed = parseDateStr(state.from);
  const fromMd = fromParsed ? `${fromParsed.month}월 ${fromParsed.day}일` : state.from;
  const daysLabel = formatRoadDaysLabel(state.days);
  const areaLabel = getAreaLabel(state.area);
  const weekLabel = formatKoreanWeek(weekStart);

  const title = '장돌뱅이 길 — 가는 날이 장날';
  const description = state.road
    ? `${fromMd}부터 ${daysLabel} 동안 날마다 오일장이 서는 AI 추천 여행지 길: ${formatRoadChain(state.road)}, 직선거리 모두 ${Math.round(state.road.totalKm)}km.`
    : '이틀·사흘·닷새 동안 날마다 오일장이 서는 AI 추천 여행지만 이어 가는 장돌뱅이 길.';
  const canonicalUrl = absUrl(siteUrl, basePath, '/road/');
  const ogImageUrl = absUrl(siteUrl, basePath, '/og/home.png');

  const leadText = state.road
    ? `${fromMd}부터, ${areaLabel}에서 떠나는 장돌뱅이 길. 시장 사이 직선거리로 모두 ${Math.round(state.road.totalKm)}km.`
    : `${fromMd}부터, ${areaLabel}에서 떠나는 ${daysLabel} 길.`;

  const daysButtonsHtml = ROAD_DAYS.map(
    (d) =>
      `              <button type="button" class="road-days-btn" data-days="${d}" aria-pressed="${d === state.days ? 'true' : 'false'}">${escapeHtml(formatRoadDaysLabel(d))}</button>`
  ).join('\n');

  const areaOptionsHtml = getRegionAreas()
    .map(
      (a) =>
        `                <option value="${escapeHtml(a.id)}"${a.id === state.area ? ' selected' : ''}>${escapeHtml(a.label)}에서 떠나는</option>`
    )
    .join('\n');

  let roadBodyHtml = '';
  if (state.road) {
    const itemsHtml = [];
    for (let idx = 0; idx < state.road.stops.length; idx++) {
      const stop = state.road.stops[idx];
      if (idx > 0) {
        const prevStop = state.road.stops[idx - 1];
        const dirUrl = buildKakaoDirectionUrl(prevStop, stop);
        itemsHtml.push(`            <li class="road-leg">
              <span class="road-leg-dist">↓ ${Math.round(stop.km)}km</span>
              <a class="city-action-link road-leg-dir" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">길 찾기</a>
            </li>`);
      }
      const p = parseDateStr(stop.dateStr);
      const prevP = idx > 0 ? parseDateStr(state.road.stops[idx - 1].dateStr) : null;
      const wd = getWeekdayInfo(stop.dateStr);
      const tone = getDateTone(stop.dateStr);
      const cityHref = withBase(basePath, `/city/${stop.city.slug}/`);
      const mapUrl = buildMapUrl(stop.city.region, stop.market);
      const placesSummary = formatDayPlacesSummary(stop.city.places || [], stop.dateStr);
      const showMonth = idx > 0 && prevP && p && p.month !== prevP.month;
      const firstPlace = placesSummary.firstPlace || null;
      const topQuestion = firstPlace ? pickPlaceTopQuestion(firstPlace, stop.dateStr, questionTexts) : null;
      const questionHtml = topQuestion
        ? `\n                  <a class="city-action-link road-question-link" href="${escapeHtml(`https://www.genrank.com/ko-kr/q/${encodeURIComponent(topQuestion.slug)}`)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(topQuestion.text || topQuestion.slug)}" title="${escapeHtml(topQuestion.text || topQuestion.slug)}">AI에 물은 질문</a>`
        : '';

      itemsHtml.push(`            <li class="road-stop">
              <div class="road-stop-date tone-${tone}">${
                showMonth ? `\n                <span class="road-day-month">${p.month}월</span>` : ''
              }
                <span class="road-day-num">${p ? p.day : ''}</span>
                <span class="road-day-wd">${escapeHtml(wd.long)}</span>
              </div>
              <div class="road-stop-body">
                <a class="road-city-link" href="${escapeHtml(cityHref)}">${escapeHtml(stop.city.displayName)}</a>
                <p class="road-market-name">${escapeHtml(stop.market.name)}</p>${
                  placesSummary.text
                    ? `\n                <p class="road-places">${escapeHtml(placesSummary.text)}</p>`
                    : ''
                }
                <div class="road-stop-actions">
                  <a class="city-action-link road-map-link" href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer">지도</a>${questionHtml}
                </div>
              </div>
            </li>`);
    }

    const altSectionHtml =
      state.altRoads.length > 0
        ? `\n          <section class="road-alt-section" aria-labelledby="road-alt-heading">
            <h2 class="sub-heading" id="road-alt-heading">다른 길</h2>
            <ul class="road-alt-list">
${state.altRoads
  .map((entry) => {
    const altHref = withBase(
      basePath,
      `/road/?from=${state.from}&days=${state.days}&area=${state.area}&i=${entry.index}`
    );
    return `              <li class="road-alt-item">
                <a class="road-alt-link" href="${escapeHtml(altHref)}" data-road-from="${escapeHtml(state.from)}" data-road-days="${state.days}" data-road-area="${escapeHtml(state.area)}" data-road-i="${entry.index}">
                  <span class="road-alt-chain">${escapeHtml(formatRoadChain(entry.road))}</span>
                  <span class="road-alt-km">${Math.round(entry.road.totalKm)}km</span>
                </a>
              </li>`;
  })
  .join('\n')}
            </ul>
          </section>`
        : '';

    roadBodyHtml = `          <ol class="road-stops" id="road-stops">
${itemsHtml.join('\n')}
          </ol>
          <div class="road-actions">
            <button type="button" class="action-btn road-primary-btn" id="btn-road-ics">이 길을 달력에 넣기</button>
            <button type="button" class="road-secondary-btn" id="btn-road-share">이 길 보내기</button>
            <p class="ics-live" id="road-action-status" aria-live="polite"></p>
          </div>${altSectionHtml}`;
  } else {
    const fb = state.fallback || {};
    const reasonHtml = fb.checkNote
      ? `\n            <p class="road-empty-reason">${escapeHtml(fb.checkNote)}</p>`
      : '';
    let suggestHtml = '';
    if (fb.sameDayShorter) {
      const sug = fb.sameDayShorter;
      const sugHref = withBase(
        basePath,
        `/road/?from=${sug.dateStr}&days=${sug.days}&area=${sug.area}&i=0`
      );
      const sugLabel = `같은 날 ${formatRoadDaysLabel(sug.days)} 길 보기 (${formatRoadChain(sug.road)}, ${Math.round(sug.road.totalKm)}km)`;
      suggestHtml = `\n            <a class="road-suggest-link" href="${escapeHtml(sugHref)}" data-road-from="${escapeHtml(sug.dateStr)}" data-road-days="${sug.days}" data-road-area="${escapeHtml(sug.area)}" data-road-i="0">${escapeHtml(sugLabel)}</a>`;
    } else if (fb.nextAvailable) {
      const sug = fb.nextAvailable;
      const sp = parseDateStr(sug.dateStr);
      const sugMd = sp ? `${sp.month}월 ${sp.day}일` : sug.dateStr;
      const sugHref = withBase(
        basePath,
        `/road/?from=${sug.dateStr}&days=${sug.days}&area=${sug.area}&i=0`
      );
      const sugLabel = `${sugMd} ${formatRoadDaysLabel(sug.days)} 길 보기 (${formatRoadChain(sug.road)}, ${Math.round(sug.road.totalKm)}km)`;
      suggestHtml = `\n            <a class="road-suggest-link" href="${escapeHtml(sugHref)}" data-road-from="${escapeHtml(sug.dateStr)}" data-road-days="${sug.days}" data-road-area="${escapeHtml(sug.area)}" data-road-i="0">${escapeHtml(sugLabel)}</a>`;
    }
    roadBodyHtml = `          <div class="road-empty">
            <p class="road-empty-msg">${escapeHtml(`${fromMd}에 ${areaLabel}에서 떠나는 ${daysLabel} 길은 찾지 못했습니다.`)}</p>${reasonHtml}${suggestHtml}
          </div>`;
  }

  const otherAreaItemsHtml = getRegionAreas()
    .filter((a) => a.id !== state.area)
    .map((a) => {
      const longest = findLongestRoad(cities, state.from, { area: a.id, limit: 1 });
      if (longest && longest.roads.length > 0) {
        const r = longest.roads[0];
        const href = withBase(
          basePath,
          `/road/?from=${state.from}&days=${longest.days}&area=${a.id}&i=0`
        );
        return `            <li class="road-area-item">
              <a class="road-area-link" href="${escapeHtml(href)}" data-road-from="${escapeHtml(state.from)}" data-road-days="${longest.days}" data-road-area="${escapeHtml(a.id)}" data-road-i="0">
                <span class="road-area-name">${escapeHtml(a.label)}</span>
                <span class="road-area-detail">
                  <span class="road-area-chain">${escapeHtml(formatRoadChain(r))}</span>
                  <span class="road-area-meta">${escapeHtml(`${formatRoadDaysLabel(longest.days)} · ${Math.round(r.totalKm)}km`)}</span>
                </span>
              </a>
            </li>`;
      }
      return `            <li class="road-area-item">
              <div class="road-area-empty">
                <span class="road-area-name">${escapeHtml(a.label)}</span>
                <span class="road-area-none">이날 떠나는 길을 찾지 못했습니다</span>
              </div>
            </li>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ko">
${renderHead({ title, description, canonicalUrl, ogImageUrl, basePath, inlineCss })}
<body class="page-road" data-page="road" data-from="${escapeHtml(state.from)}" data-days="${state.days}" data-area="${escapeHtml(state.area)}" data-i="${state.i}" data-base-path="${escapeHtml(basePath)}" data-start-date="${escapeHtml(startDate)}" data-end-date="${escapeHtml(endDate)}">
  <main class="wall">
    <div class="calendar-pad">
      <div class="calendar-metal" aria-hidden="true">
        <span class="metal-hole"></span>
        <span class="metal-hole"></span>
      </div>
      <div class="sheet-stack">
        <article class="calendar-sheet">
          <div class="city-topbar">
            <a class="back-link" href="${escapeHtml(withBase(basePath, '/'))}">← 일력으로 돌아가기</a>
          </div>

          <header class="road-header">
            <h1 class="road-title" id="road-title">
              <span class="road-title-line" id="road-title-days">${escapeHtml(daysLabel)} ${state.road ? '동안' : '길은'}</span>
              <span class="road-title-line" id="road-title-line2">${state.road ? '날마다 장날' : '없는 날'}</span>
            </h1>
            <p class="road-lead" id="road-lead">${escapeHtml(leadText)}</p>
          </header>

          <form class="road-controls" id="road-controls" method="get" action="${escapeHtml(withBase(basePath, '/road/'))}">
            <div class="road-days-group" id="road-days-group" role="group" aria-label="여행 날수">
${daysButtonsHtml}
            </div>
            <div class="road-filter-row">
              <label class="road-field">
                <span class="road-field-label">떠나는 날</span>
                <input class="road-date-input" id="road-date-input" type="date" name="from" value="${escapeHtml(state.from)}">
              </label>
              <label class="road-field">
                <span class="road-field-label">어디서 떠나나</span>
                <select class="road-area-select" id="road-area-select" name="area">
${areaOptionsHtml}
                </select>
              </label>
            </div>
          </form>

          ${renderNetStatusBox()}

          <section class="road-body" id="road-body" aria-live="polite">
${roadBodyHtml}
          </section>

          <section class="road-areas-section" id="road-areas-section" aria-labelledby="road-areas-heading">
            <h2 class="sub-heading" id="road-areas-heading">다른 권역에서 떠나는 길</h2>
            <ul class="road-areas-list" id="road-areas-list">
${otherAreaItemsHtml}
            </ul>
          </section>

          <div class="road-footnote">
            <p class="road-rule-note">길은 시장 사이 직선거리로 하루 60km 안에서 찾습니다. 실제 찻길은 더 깁니다. 좌표가 없는 장과 확인이 필요한 장은 넣지 않았습니다.</p>
            <p class="section-source">AI 추천: <a class="section-source-link" href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">GenRank.com, ${escapeHtml(weekLabel)}</a></p>
          </div>

          ${renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote })}
        </article>
        <div class="paper-edge paper-edge-1" aria-hidden="true"></div>
        <div class="paper-edge paper-edge-2" aria-hidden="true"></div>
      </div>
    </div>
  </main>
  ${renderNetStatusScript(state.from)}
  <script defer src="${escapeHtml(withBase(basePath, '/jangnal.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
  <script defer src="${escapeHtml(withBase(basePath, '/data.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
  <script defer src="${escapeHtml(withBase(basePath, '/app.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
</body>
</html>
`;
}

export function renderTownPage({
  town,
  silence = null,
  todayStr,
  weekStart = '',
  sourceUrl = 'https://www.genrank.com/ko-kr/',
  dataDate = '',
  hasDraftNote = false,
  basePath = '',
  siteUrl = 'http://localhost:8080',
  startDate = '',
  endDate = '',
  inlineCss,
}) {
  const resultSentence = formatTownResultSentence(town, silence);
  const title = resultSentence;
  const description = resultSentence;
  const canonicalUrl = absUrl(siteUrl, basePath, `/town/${town.slug}/`);
  const ogImageUrl = absUrl(
    siteUrl,
    basePath,
    town.silent ? '/og/silence.png' : '/og/home.png'
  );
  const methodText = formatSilenceMethod(silence);
  const markets = Array.isArray(town.markets) ? town.markets : [];

  // 여행지 화면이 있거나 안 나온 고장의 장은 시·군 안내와 대조했다. 나머지는 자료 그대로다.
  const uncheckedHtml =
    town.citySlug || town.tracked
      ? ''
      : '\n            <p class="town-method-text">장날은 표준데이터 그대로입니다. 시·군 안내와는 아직 대조하지 않았습니다.</p>';
  let marketsSectionHtml = '';
  if (markets.length > 0) {
    const marketItemsHtml = markets
      .map((m, idx) => {
        const has31 = (m.slots || []).includes(1);
        const cycleSuffix = m.forceCheck
          ? ' (확인 필요)'
          : has31
            ? ' (31일 확인 필요)'
            : '';
        const nextLine = formatTownNextMarketLine([m], todayStr);
        const mapUrl = buildMapUrl(town.region, m);
        const addrHtml = m.address
          ? `\n                <p class="mkt-addr">${escapeHtml(m.address)}</p>`
          : '';
        return `              <li class="market-detail-item">
                <div class="mkt-head">
                  <strong class="mkt-name">${escapeHtml(m.name)}</strong>
                  <span class="mkt-cycle">${escapeHtml(m.cycle)}${escapeHtml(cycleSuffix)}</span>
                </div>
                <p class="town-mkt-next" data-town-market-next="${idx}">${escapeHtml(nextLine)}</p>${addrHtml}
                <div class="mkt-meta-row">
                  <a class="map-link" href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer">지도에서 보기</a>
                </div>
              </li>`;
      })
      .join('\n');
    marketsSectionHtml = `          <section class="town-markets-section">
            <h2 class="sub-heading">이 고장의 오일장 (${markets.length}곳)</h2>
            <ul class="market-detail-list">
${marketItemsHtml}
            </ul>${uncheckedHtml}
          </section>`;
  } else {
    marketsSectionHtml = `          <section class="town-markets-section">
            <h2 class="sub-heading">이 고장의 오일장</h2>
            <p class="empty-desc">전국전통시장표준데이터에는 날을 정해 서는 장이 없습니다.</p>
          </section>`;
  }

  const cityLinkHtml = town.citySlug
    ? `\n            <a class="town-city-link" href="${escapeHtml(withBase(basePath, `/city/${town.citySlug}/`))}">여행지 화면 보기</a>`
    : '';
  const regionSubHtml =
    town.region !== town.displayName
      ? `\n            <p class="town-region-sub">${escapeHtml(town.region)}</p>`
      : '';
  const totalTownsLabel =
    silence && Number(silence.totalTowns) > 0
      ? `${Number(silence.totalTowns)}곳 모두 보기`
      : '전체 고장 목록';

  return `<!doctype html>
<html lang="ko">
${renderHead({ title, description, canonicalUrl, ogImageUrl, basePath, inlineCss })}
<body class="page-town" data-page="town" data-town="${escapeHtml(town.slug)}" data-base-path="${escapeHtml(basePath)}" data-start-date="${escapeHtml(startDate)}" data-end-date="${escapeHtml(endDate)}">
  <main class="wall">
    <div class="calendar-pad">
      <div class="calendar-metal" aria-hidden="true">
        <span class="metal-hole"></span>
        <span class="metal-hole"></span>
      </div>
      <div class="sheet-stack">
        <article class="calendar-sheet">
          <div class="city-topbar">
            <a class="back-link" href="${escapeHtml(withBase(basePath, '/'))}">← 첫 화면으로 돌아가기</a>
          </div>

          <header class="town-header">
            <h1 class="town-title">${escapeHtml(town.displayName)}</h1>${regionSubHtml}
            <p class="town-verdict${town.silent ? ' is-silent' : ''}">${escapeHtml(resultSentence)}</p>
          </header>

          ${renderNetStatusBox()}

          <div class="town-actions">
            <button type="button" class="action-btn town-share-page-btn" id="btn-town-share" data-town-slug="${escapeHtml(town.slug)}">보내기</button>${cityLinkHtml}
          </div>
          <p class="ics-live" id="town-share-status" aria-live="polite"></p>

${marketsSectionHtml}

          <section class="town-method-section">
            <h2 class="sub-heading">세는 법</h2>
            <p class="town-method-text">${escapeHtml(methodText)}</p>
          </section>

          <nav class="town-bottom-nav" aria-label="고장 이동">
            <a class="town-bottom-link" href="${escapeHtml(withBase(basePath, '/town/'))}">${escapeHtml(totalTownsLabel)}</a>
            <a class="town-bottom-link" href="${escapeHtml(withBase(basePath, '/'))}">첫 화면으로</a>
          </nav>

          ${renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote, weeks: silence && silence.weeks })}
        </article>
        <div class="paper-edge paper-edge-1" aria-hidden="true"></div>
        <div class="paper-edge paper-edge-2" aria-hidden="true"></div>
      </div>
    </div>
  </main>
  ${renderNetStatusScript(todayStr)}
  <script defer src="${escapeHtml(withBase(basePath, '/jangnal.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
  <script defer src="${escapeHtml(withBase(basePath, '/data.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
  <script defer src="${escapeHtml(withBase(basePath, '/app.js'))}" onerror="window.__jangnalNet&amp;&amp;window.__jangnalNet.fail()"></script>
</body>
</html>
`;
}

const TOWN_PROVINCE_ORDER = ['경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남'];

export function renderTownsIndexPage({
  towns = [],
  silence = null,
  weekStart = '',
  sourceUrl = 'https://www.genrank.com/ko-kr/',
  dataDate = '',
  hasDraftNote = false,
  basePath = '',
  siteUrl = 'http://localhost:8080',
  inlineCss,
}) {
  const silentTowns = towns.filter((t) => t && t.silent);
  const mentionedTowns = towns.filter((t) => t && !t.silent);
  const totalTowns = towns.length;
  const silentCount = silentTowns.length;
  const silentWithMarketCount = silentTowns.filter((t) => (t.markets || []).length > 0).length;
  const answers = Number(silence && silence.answers) || 0;

  const title =
    silentCount > 0
      ? `AI가 한 번도 말하지 않은 고장 ${silentCount}곳과 시·군 ${totalTowns}곳 목록 — 가는 날이 장날`
      : `경기·강원·충청·전라·경상 시·군 ${totalTowns}곳 목록 — 가는 날이 장날`;
  const description =
    silentCount > 0
      ? `AI 답 ${answers}개에 한 번도 나오지 않은 시·군 ${silentCount}곳(오일장 ${silentWithMarketCount}곳)과 나온 시·군 ${mentionedTowns.length}곳 목록.`
      : `경기·강원·충청·전라·경상 시·군 ${totalTowns}곳 목록과 오일장 안내.`;
  const canonicalUrl = absUrl(siteUrl, basePath, '/town/');
  const ogImageUrl = absUrl(
    siteUrl,
    basePath,
    silentCount > 0 ? '/og/silence.png' : '/og/home.png'
  );
  const methodText = formatSilenceMethod(silence);

  const renderTownListItem = (t, showExample) => {
    const mCount = (t.markets || []).length;
    const meta = showExample
      ? t.example || (mCount > 0 ? `장 ${mCount}곳` : '장날 없음')
      : mCount > 0
        ? `장 ${mCount}곳`
        : '장날 없음';
    const label = showExample ? t.displayName : t.region;
    return `              <li class="town-index-item">
                <a class="town-index-link" href="${escapeHtml(withBase(basePath, `/town/${t.slug}/`))}">
                  <span class="town-index-name">${escapeHtml(label)}</span>
                  <span class="town-index-meta">${escapeHtml(meta)}</span>
                </a>
              </li>`;
  };

  const silentSectionHtml =
    silentTowns.length > 0
      ? `          <section class="town-index-section town-index-silent" aria-labelledby="town-silent-heading">
            <h2 class="sub-heading town-silent-heading" id="town-silent-heading">AI 답에 한 번도 나오지 않은 고장 (${silentTowns.length}곳)</h2>
            <ul class="town-index-list">
${silentTowns.map((t) => renderTownListItem(t, false)).join('\n')}
            </ul>
          </section>`
      : '';

  const byProvince = new Map();
  for (const t of mentionedTowns) {
    const prov = t.province || t.region.split(/\s+/)[0] || '기타';
    if (!byProvince.has(prov)) byProvince.set(prov, []);
    byProvince.get(prov).push(t);
  }
  const provOrder = [
    ...TOWN_PROVINCE_ORDER.filter((p) => byProvince.has(p)),
    ...Array.from(byProvince.keys()).filter((p) => !TOWN_PROVINCE_ORDER.includes(p)),
  ];

  const provinceGroupsHtml = provOrder
    .map((prov) => {
      const list = byProvince.get(prov) || [];
      return `            <div class="town-prov-group">
              <h3 class="town-prov-heading">${escapeHtml(prov)} (${list.length}곳)</h3>
              <ul class="town-index-list">
${list.map((t) => renderTownListItem(t, true)).join('\n')}
              </ul>
            </div>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ko">
${renderHead({ title, description, canonicalUrl, ogImageUrl, basePath, inlineCss })}
<body class="page-towns" data-page="towns" data-base-path="${escapeHtml(basePath)}">
  <main class="wall">
    <div class="calendar-pad">
      <div class="calendar-metal" aria-hidden="true">
        <span class="metal-hole"></span>
        <span class="metal-hole"></span>
      </div>
      <div class="sheet-stack">
        <article class="calendar-sheet">
          <div class="city-topbar">
            <a class="back-link" href="${escapeHtml(withBase(basePath, '/'))}">← 첫 화면으로 돌아가기</a>
          </div>

          <header class="town-header">
            <h1 class="town-title">시·군 ${totalTowns}곳 목록</h1>
            <p class="town-region-sub">${escapeHtml(
              silentCount > 0
                ? `한 번도 안 나온 고장 ${silentCount}곳, 나온 고장 ${mentionedTowns.length}곳`
                : `경기·강원·충청·전라·경상 시·군 ${totalTowns}곳`
            )}</p>
          </header>

${silentSectionHtml}

          <section class="town-index-section" aria-labelledby="town-mentioned-heading">
            <h2 class="sub-heading" id="town-mentioned-heading">AI 답에 나온 고장 (${mentionedTowns.length}곳)</h2>
${provinceGroupsHtml}
          </section>

          <section class="town-method-section">
            <h2 class="sub-heading">세는 법</h2>
            <p class="town-method-text">${escapeHtml(methodText)}</p>
          </section>

          ${renderImprintFooter({ sourceUrl, weekStart, dataDate, hasDraftNote, weeks: silence && silence.weeks })}
        </article>
        <div class="paper-edge paper-edge-1" aria-hidden="true"></div>
        <div class="paper-edge paper-edge-2" aria-hidden="true"></div>
      </div>
    </div>
  </main>
</body>
</html>
`;
}

(function () {
  const J = window.Jangnal;
  const DATA = window.__JANGNAL_DATA__;
  if (!J || !DATA) return;
  if (window.__jangnalNet && typeof window.__jangnalNet.ready === 'function') {
    window.__jangnalNet.ready();
  }

  const body = document.body;
  const pageType = body.dataset.page;
  const basePath = body.dataset.basePath || '';
  const startDate = body.dataset.startDate || '';
  const endDate = body.dataset.endDate || '';
  const isHome = body.dataset.isHome === '1';
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function prefersReducedMotion() {
    return reducedMotionQuery && reducedMotionQuery.matches;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isInStaticRange(dateStr) {
    return Boolean(startDate && endDate && dateStr >= startDate && dateStr <= endDate);
  }

  function dayUrl(dateStr) {
    return basePath + '/d/' + dateStr + '/';
  }

  function cityUrl(slug) {
    return basePath + '/city/' + encodeURIComponent(slug) + '/';
  }

  function townUrl(slug) {
    return basePath + '/town/' + encodeURIComponent(slug) + '/';
  }

  function shareLink(opts) {
    const shareTitle = (opts && opts.title) || '';
    const shareText = (opts && opts.text) || '';
    const shareUrl = (opts && opts.url) || window.location.href;
    const onStatus =
      opts && typeof opts.onStatus === 'function' ? opts.onStatus : function () {};
    const sharedMsg = (opts && opts.sharedMsg) || '보냈습니다.';
    const copiedMsg = (opts && opts.copiedMsg) || '주소를 복사했습니다.';

    function showTextFallback() {
      onStatus('아래 주소를 복사해 보내세요: ' + shareUrl, false);
    }

    function tryClipboard() {
      if (
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        Promise.resolve(navigator.clipboard.writeText(shareUrl)).then(
          function () {
            onStatus(copiedMsg, false);
          },
          function () {
            showTextFallback();
          }
        );
      } else {
        showTextFallback();
      }
    }

    if (typeof navigator.share === 'function') {
      Promise.resolve(
        navigator.share({ title: shareTitle, text: shareText, url: shareUrl })
      ).then(
        function () {
          onStatus(sharedMsg, false);
        },
        function (err) {
          if (err && err.name === 'AbortError') return;
          tryClipboard();
        }
      );
    } else {
      tryClipboard();
    }
  }

  function getLocalStorageSafe() {
    try {
      return window.localStorage || null;
    } catch {
      return null;
    }
  }

  const validCitySlugs = new Set(
    (DATA.cities || []).map(function (c) {
      return c.slug;
    })
  );

  // ==================== 일력 첫 화면 / 날짜 화면 ====================
  if (pageType === 'day') {
    const sheet = document.getElementById('calendar-sheet');
    const dateStage = document.getElementById('date-stage');
    const elMonth = document.getElementById('sheet-month');
    const elDay = document.getElementById('sheet-day');
    const elWeekday = document.getElementById('sheet-weekday');
    const elLunar = document.getElementById('sheet-lunar');
    const elTitle = document.getElementById('section-title');
    const elAllAiLine = document.getElementById('all-ai-line');
    const elDayRoadBox = document.getElementById('day-road-box');
    const elDayRoadTitle = document.getElementById('day-road-title');
    const elDayRoadRoute = document.getElementById('day-road-route');
    const elAreaFilter = document.getElementById('area-filter');
    const elStaleNotice = document.getElementById('stale-notice');
    const elNotice = document.getElementById('day-notice');
    const elIcsStatus = document.getElementById('day-ics-status');
    const elList = document.getElementById('city-list');
    const elMoreWrap = document.getElementById('more-cities-wrap');
    const elSavedBox = document.getElementById('saved-cities-box');
    const elMarketSection = elList && elList.closest ? elList.closest('.market-section') : null;
    const btnPrev = document.getElementById('btn-prev');
    const btnNext = document.getElementById('btn-next');
    const dateInput = document.getElementById('date-input');
    const elTownForm = document.getElementById('town-search-form');
    const elTownInput = document.getElementById('town-input');
    const elTownResult = document.getElementById('town-result');
    let shownTown = null;
    let refreshTownCard = function () {};

    if (
      isHome &&
      elTownForm &&
      elTownInput &&
      elTownResult &&
      Array.isArray(DATA.towns) &&
      J.searchTowns
    ) {
      const townsBySlug = new Map(
        DATA.towns.map(function (t) {
          return [t.slug, t];
        })
      );
      const townsByRegion = new Map(
        DATA.towns.map(function (t) {
          return [t.region, t];
        })
      );

      refreshTownCard = function () {
        if (shownTown) renderTownCard(shownTown);
      };

      function renderTownCard(town) {
        shownTown = town;
        // 달력에서 넘겨 둔 날짜부터 센다(지난 날짜면 오늘부터)
        const todayKst = J.getTodayKST();
        const today = currentDate > todayKst ? currentDate : todayKst;
        const sentence = J.formatTownResultSentence(town, DATA.silence);
        const marketLine = J.formatTownNextMarketLine(town.markets, today);
        const detailHref = townUrl(town.slug);
        const verdictCls = town.silent
          ? 'town-result-verdict is-silent'
          : 'town-result-verdict';
        elTownResult.innerHTML =
          '<p class="' +
          verdictCls +
          '">' +
          escapeHtml(sentence) +
          '</p>' +
          '<p class="town-result-market">' +
          escapeHtml(marketLine) +
          '</p>' +
          '<div class="town-result-actions">' +
          '<a class="town-result-link" href="' +
          escapeHtml(detailHref) +
          '">자세히 보기</a>' +
          '<button type="button" class="town-share-btn" data-town-slug="' +
          escapeHtml(town.slug) +
          '">보내기</button>' +
          '</div>' +
          '<p class="town-share-status" aria-live="polite"></p>';
      }

      function runTownSearch(rawQuery) {
        shownTown = null;
        const res = J.searchTowns(rawQuery, DATA.towns, DATA.cities || []);
        if (res.kind === 'empty') {
          elTownResult.innerHTML = '';
          return;
        }
        if (res.kind === 'town' && res.town) {
          renderTownCard(res.town);
          return;
        }
        if (res.kind === 'ambiguous') {
          const townButtons = (res.towns || [])
            .map(function (t) {
              return (
                '<button type="button" class="town-choice-btn" data-town-region="' +
                escapeHtml(t.region) +
                '">' +
                escapeHtml(t.region) +
                '</button>'
              );
            })
            .join('');
          const cityLinks = (res.cities || [])
            .map(function (c) {
              return (
                '<a class="town-choice-link" href="' +
                escapeHtml(cityUrl(c.slug)) +
                '">' +
                escapeHtml(c.displayName) +
                ' (여행지 화면)</a>'
              );
            })
            .join('');
          elTownResult.innerHTML =
            '<p class="town-result-note">어느 곳을 찾으시나요?</p>' +
            '<div class="town-choices">' +
            townButtons +
            cityLinks +
            '</div>';
          return;
        }
        if (res.kind === 'metro') {
          const cityLinks = (res.cities || [])
            .map(function (c) {
              return (
                '<a class="town-result-link" href="' +
                escapeHtml(cityUrl(c.slug)) +
                '">' +
                escapeHtml(c.displayName) +
                ' 여행지 화면 보기</a>'
              );
            })
            .join('');
          elTownResult.innerHTML =
            '<p class="town-result-note">경기·강원·충청·전라·경상의 시·군에서 찾습니다.</p>' +
            '<div class="town-result-actions">' +
            cityLinks +
            '</div>';
          return;
        }
        elTownResult.innerHTML =
          '<p class="town-result-note">경기·강원·충청·전라·경상의 시·군에서 찾습니다.</p>';
      }

      elTownForm.addEventListener('submit', function (e) {
        e.preventDefault();
        runTownSearch(elTownInput.value);
      });

      elTownResult.addEventListener('click', function (e) {
        const choiceBtn =
          e.target && e.target.closest
            ? e.target.closest('.town-choice-btn')
            : null;
        if (choiceBtn) {
          const region = choiceBtn.dataset.townRegion;
          const town = townsByRegion.get(region);
          if (town) {
            elTownInput.value = town.region;
            renderTownCard(town);
          }
          return;
        }
        const shareBtn =
          e.target && e.target.closest
            ? e.target.closest('.town-share-btn')
            : null;
        if (shareBtn) {
          const slug = shareBtn.dataset.townSlug;
          const town = townsBySlug.get(slug);
          if (!town) return;
          const sentence = J.formatTownResultSentence(town, DATA.silence);
          let absShareUrl = townUrl(town.slug);
          try {
            absShareUrl = new URL(absShareUrl, window.location.href).href;
          } catch {
            // 상대 주소 유지
          }
          const statusEl = elTownResult.querySelector
            ? elTownResult.querySelector('.town-share-status')
            : null;
          shareLink({
            title: sentence,
            text: sentence,
            url: absShareUrl,
            sharedMsg: '보냈습니다.',
            copiedMsg: '주소를 복사했습니다.',
            onStatus: function (msg) {
              if (statusEl) statusEl.textContent = msg;
            },
          });
        }
      });
    }

    const validAreas = new Set(
      (J.getRegionAreas ? J.getRegionAreas() : []).map(function (a) {
        return a.id;
      })
    );

    function normalizeArea(raw) {
      if (raw && validAreas.has(raw)) return raw;
      return 'all';
    }

    function getAreaFromSearch(searchStr) {
      try {
        const params = new URLSearchParams(searchStr || '');
        return normalizeArea(params.get('r'));
      } catch {
        return 'all';
      }
    }

    function buildDayUrl(dateStr, areaId, keepCurrentPath) {
      const base = keepCurrentPath ? window.location.pathname : dayUrl(dateStr);
      if (areaId && areaId !== 'all') {
        return base + '?r=' + encodeURIComponent(areaId);
      }
      return base;
    }

    const staticDate = body.dataset.date || J.getTodayKST();
    const initialDate = isHome ? J.getTodayKST() : staticDate;
    let currentDate = staticDate;
    let currentArea = getAreaFromSearch(window.location.search);
    let isAnimating = false;

    if (elAreaFilter) {
      elAreaFilter.classList.remove('is-hidden');
    }

    if (elStaleNotice && J.getStaleDataMessage) {
      const staleMsg = J.getStaleDataMessage(DATA.weekStart, J.getTodayKST());
      if (staleMsg) {
        elStaleNotice.textContent = staleMsg;
        elStaleNotice.classList.remove('is-hidden');
      }
    }

    function renderSavedCitiesBox(dateStr) {
      if (!isHome || !elSavedBox || !J.readSavedCities || !J.getSavedCitiesSummary) return;
      const saved = J.readSavedCities(getLocalStorageSafe(), validCitySlugs);
      if (saved.blocked) {
        elSavedBox.innerHTML =
          '<p class="saved-cities-empty">이 브라우저에는 저장할 수 없습니다.</p>';
        return;
      }
      const entries = J.getSavedCitiesSummary(DATA.cities, saved.slugs, dateStr);
      if (entries.length === 0) {
        elSavedBox.innerHTML =
          '<p class="saved-cities-empty">여행지 화면에서 「내 여행지로 두기」를 누르면, 다음 장날까지 며칠 남았는지 여기서 세어 드립니다.</p>';
        return;
      }
      const rows = entries
        .map(function (entry) {
          const name = entry.city.displayName || entry.city.region;
          const whenCls =
            entry.status === 'open' && entry.offsetDays === 0
              ? 'saved-city-when is-today'
              : 'saved-city-when';
          return (
            '<li class="saved-cities-item">' +
            '<a class="saved-city-link" href="' +
            escapeHtml(cityUrl(entry.slug)) +
            '">' +
            '<span class="saved-city-name">' +
            escapeHtml(name) +
            '</span>' +
            '<span class="' +
            whenCls +
            '">' +
            escapeHtml(entry.whenText) +
            '</span>' +
            '</a>' +
            '</li>'
          );
        })
        .join('');
      elSavedBox.innerHTML =
        '<p class="saved-cities-label">내 여행지</p>' +
        '<ul class="saved-cities-list">' +
        rows +
        '</ul>';
    }

    renderSavedCitiesBox(initialDate);
    if (isHome && elSavedBox) {
      window.addEventListener('pageshow', function () {
        renderSavedCitiesBox(J.getTodayKST());
      });
      window.addEventListener('storage', function () {
        renderSavedCitiesBox(J.getTodayKST());
      });
    }

    function syncAreaButtons() {
      if (!elAreaFilter) return;
      const buttons = elAreaFilter.querySelectorAll('.area-btn');
      for (let i = 0; i < buttons.length; i++) {
        const btn = buttons[i];
        const pressed = btn.dataset.area === currentArea;
        btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      }
    }

    function setDayIcsStatus(message, isError) {
      if (!elIcsStatus) return;
      elIcsStatus.textContent = message || '';
      if (elIcsStatus.classList && elIcsStatus.classList.toggle) {
        elIcsStatus.classList.toggle('is-error', Boolean(isError && message));
      }
    }

    function downloadDayCityICS(slug, dateStr) {
      const failMsg = '달력 파일을 만들지 못했습니다. 여행지 화면에서 다시 해 보세요.';
      const city = DATA.cities.find(function (c) {
        return c.slug === slug;
      });
      const parsed = J.parseDateStr ? J.parseDateStr(dateStr) : null;
      if (!city || !parsed || !J.buildCityICS) {
        setDayIcsStatus(failMsg, true);
        return false;
      }
      try {
        const icsText = J.buildCityICS(city, dateStr, 1);
        if (!icsText || icsText.indexOf('BEGIN:VEVENT') === -1) {
          setDayIcsStatus(failMsg, true);
          return false;
        }
        const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'jangnal-' + city.slug + '-' + dateStr + '.ics';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 1000);
        const label = city.displayName || city.region;
        setDayIcsStatus(
          parsed.month + '월 ' + parsed.day + '일 ' + label + ' 장날을 내려받았습니다.',
          false
        );
        return true;
      } catch {
        setDayIcsStatus(failMsg, true);
        return false;
      }
    }

    function renderCityRowHtml(item) {
      const marketParts = item.markets.map(function (m) {
        return m.name;
      });
      if (item.status === 'open' && Array.isArray(item.checkMarkets)) {
        for (let i = 0; i < item.checkMarkets.length; i++) {
          marketParts.push(item.checkMarkets[i].name + ' (확인\u00a0필요)');
        }
      }
      const marketNames = marketParts.join(' · ');
      const placesSummary =
        item.placesSummary ||
        J.formatDayPlacesSummary(item.city.places || [], currentDate);
      const statCount =
        typeof item.displayModelCount === 'number' && item.displayModelCount > 0
          ? item.displayModelCount
          : item.city.modelCount;
      const stat =
        statCount > 0 && DATA.modelsCount > 0
          ? 'AI ' + DATA.modelsCount + '곳 중 ' + statCount + '곳'
          : '';
      const firstPlace =
        item.firstPlace ||
        placesSummary.firstPlace ||
        (Array.isArray(item.city.places) && item.city.places.length > 0
          ? item.city.places[0]
          : null);
      const statHref = firstPlace
        ? 'https://www.genrank.com/ko-kr/e/' +
          encodeURIComponent(firstPlace.slug || firstPlace.name)
        : '';
      const badge =
        item.status === 'needs_check'
          ? ' <span class="check-tag">확인 필요</span>'
          : '';
      const cls =
        item.status === 'needs_check' ? 'city-row is-check' : 'city-row';
      const cityHref = cityUrl(item.city.slug);
      const statHtml = stat
        ? statHref
          ? '<a class="city-row-stat" href="' +
            escapeHtml(statHref) +
            '" target="_blank" rel="noopener noreferrer">' +
            escapeHtml(stat) +
            '</a>'
          : '<span class="city-row-stat">' + escapeHtml(stat) + '</span>'
        : '';
      const primaryMarket =
        Array.isArray(item.markets) && item.markets.length > 0
          ? item.markets[0]
          : null;
      const mapUrl =
        primaryMarket && J.buildMapUrl
          ? J.buildMapUrl(item.city.region, primaryMarket)
          : '';
      const actionLinks = [];
      if (item.status !== 'needs_check') {
        actionLinks.push(
          '<a class="city-action-link city-ics-link" href="' +
            escapeHtml(cityHref) +
            '" data-ics-city="' +
            escapeHtml(item.city.slug) +
            '" data-ics-date="' +
            escapeHtml(currentDate) +
            '">달력에 넣기</a>'
        );
      }
      if (mapUrl) {
        actionLinks.push(
          '<a class="city-action-link city-map-link" href="' +
            escapeHtml(mapUrl) +
            '" target="_blank" rel="noopener noreferrer">지도</a>'
        );
      }
      const topQuestion =
        firstPlace && J.pickPlaceTopQuestion
          ? J.pickPlaceTopQuestion(firstPlace, currentDate, DATA.questionTexts || null)
          : null;
      if (topQuestion) {
        const qHref =
          'https://www.genrank.com/ko-kr/q/' + encodeURIComponent(topQuestion.slug);
        const qLabel = topQuestion.text || topQuestion.slug;
        actionLinks.push(
          '<a class="city-action-link city-question-link" href="' +
            escapeHtml(qHref) +
            '" target="_blank" rel="noopener noreferrer" aria-label="' +
            escapeHtml(qLabel) +
            '" title="' +
            escapeHtml(qLabel) +
            '">AI에 물은 질문</a>'
        );
      }
      const actionsHtml =
        actionLinks.length > 0
          ? '<div class="city-row-actions">' + actionLinks.join('') + '</div>'
          : '';

      return (
        '<li class="city-item">' +
        '<div class="' +
        cls +
        '">' +
        '<a class="city-row-main" href="' +
        escapeHtml(cityHref) +
        '">' +
        '<span class="city-name">' +
        escapeHtml(item.city.displayName || item.city.region) +
        badge +
        '</span>' +
        '<span class="city-markets">' +
        escapeHtml(marketNames) +
        '</span>' +
        (placesSummary.text
          ? '<span class="city-places">' +
            escapeHtml(placesSummary.text) +
            '</span>'
          : '') +
        '</a>' +
        statHtml +
        '</div>' +
        actionsHtml +
        '</li>'
      );
    }

    function renderEmptyAreaHtml(dateStr, areaId) {
      if (areaId && areaId !== 'all' && J.getNextAreaMarketDay) {
        const nextArea = J.getNextAreaMarketDay(DATA.cities, areaId, dateStr);
        if (nextArea && nextArea.cities && nextArea.cities.length > 0) {
          const p = J.parseDateStr(nextArea.dateStr);
          const dateShort = p ? p.month + '월 ' + p.day + '일' : nextArea.dateStr;
          const names = nextArea.cities
            .slice(0, 3)
            .map(function (c) {
              return c.displayName || c.region;
            })
            .join(', ');
          const extra =
            nextArea.cities.length > 3
              ? ' 외 ' + (nextArea.cities.length - 3) + '곳'
              : '';
          const linkHref = isInStaticRange(nextArea.dateStr)
            ? buildDayUrl(nextArea.dateStr, areaId, false)
            : '#next';
          return (
            '<li class="empty-row">이날은 없습니다. 다음은 ' +
            '<a class="next-area-link" href="' +
            escapeHtml(linkHref) +
            '" data-goto-date="' +
            escapeHtml(nextArea.dateStr) +
            '">' +
            escapeHtml(dateShort + ' ' + names + extra) +
            '</a></li>'
          );
        }
        return '<li class="empty-row">이날은 없습니다.</li>';
      }
      return '<li class="empty-row">이날 자료에 장날이 잡힌 여행지가 없습니다.</li>';
    }

    function renderDateToDom(dateStr, historyMode) {
      const parsed = J.parseDateStr(dateStr);
      if (!parsed) return;
      currentDate = dateStr;
      refreshTownCard();
      body.dataset.date = dateStr;

      const wd = J.getWeekdayInfo(dateStr);
      const lunar = J.getLunarDate(dateStr);
      const holiday = J.getHolidayInfo(dateStr);
      const tone = J.getDateTone(dateStr);
      const summary = J.getDayCitiesSummary(DATA.cities, dateStr, currentArea);
      const notice = J.getDayNotice(dateStr, summary);

      sheet.classList.remove('tone-weekday', 'tone-saturday', 'tone-holiday');
      sheet.classList.add('tone-' + tone);

      elMonth.textContent = parsed.month + '월';
      elDay.textContent = String(parsed.day);
      elWeekday.textContent = wd.long;

      if (holiday.name) {
        elLunar.innerHTML =
          '<span class="holiday-name">' +
          escapeHtml(holiday.name) +
          '</span><span class="meta-dot" aria-hidden="true">·</span><span>' +
          escapeHtml(lunar.label) +
          '</span>';
      } else {
        elLunar.innerHTML = '<span>' + escapeHtml(lunar.label) + '</span>';
      }

      const areaSuffix =
        currentArea !== 'all' ? ' (' + J.getAreaLabel(currentArea) + ')' : '';
      elTitle.textContent =
        summary.openCities.length === 0 && summary.checkCities.length > 0
          ? '이날 장날 확인이 필요한 여행지' + areaSuffix
          : '이날 장이 서는 여행지 ' + summary.openCities.length + '곳' + areaSuffix;

      if (elAllAiLine && J.formatAllAiDayLine) {
        elAllAiLine.textContent = J.formatAllAiDayLine(
          DATA.cities,
          DATA.modelsCount,
          dateStr
        );
      }

      if (elDayRoadBox && J.getDayRoadBanner) {
        const banner = J.getDayRoadBanner(DATA.cities, dateStr);
        if (banner) {
          elDayRoadBox.setAttribute(
            'href',
            basePath + '/road/?from=' + dateStr + '&days=' + banner.days
          );
          if (elDayRoadTitle) elDayRoadTitle.textContent = banner.headline;
          if (elDayRoadRoute) elDayRoadRoute.textContent = banner.routeText;
          elDayRoadBox.classList.remove('is-hidden');
        } else {
          elDayRoadBox.setAttribute('href', basePath + '/road/');
          if (elDayRoadTitle) elDayRoadTitle.textContent = J.DAY_ROAD_EMPTY.headline;
          if (elDayRoadRoute) elDayRoadRoute.textContent = J.DAY_ROAD_EMPTY.routeText;
        }
      }

      syncAreaButtons();
      setDayIcsStatus('', false);

      if (notice) {
        elNotice.textContent = notice;
        elNotice.classList.toggle('is-quiet', J.isQuietNotice(notice));
        elNotice.classList.remove('is-hidden');
      } else {
        elNotice.textContent = '';
        elNotice.classList.add('is-hidden');
      }

      const items = summary.openCities.concat(summary.checkCities);
      const visibleItems = items.slice(0, 10);
      const hiddenItems = items.slice(10);

      if (visibleItems.length === 0) {
        elList.innerHTML = renderEmptyAreaHtml(dateStr, currentArea);
      } else {
        elList.innerHTML = visibleItems.map(renderCityRowHtml).join('');
      }

      if (elMoreWrap) {
        if (hiddenItems.length > 0) {
          elMoreWrap.innerHTML =
            '<details class="more-cities-fold">' +
            '<summary class="more-cities-summary">더 보기 (나머지 ' +
            hiddenItems.length +
            '곳)</summary>' +
            '<ul class="city-list city-list-more">' +
            hiddenItems.map(renderCityRowHtml).join('') +
            '</ul>' +
            '</details>';
        } else {
          elMoreWrap.innerHTML = '';
        }
      }

      const prevDate = J.addDays(dateStr, -1);
      const nextDate = J.addDays(dateStr, 1);
      btnPrev.setAttribute(
        'href',
        isInStaticRange(prevDate) ? buildDayUrl(prevDate, currentArea, false) : '#prev'
      );
      btnNext.setAttribute(
        'href',
        isInStaticRange(nextDate) ? buildDayUrl(nextDate, currentArea, false) : '#next'
      );
      btnPrev.removeAttribute('aria-disabled');
      btnNext.removeAttribute('aria-disabled');
      btnPrev.classList.remove('is-edge');
      btnNext.classList.remove('is-edge');

      if (dateInput.value !== dateStr) {
        dateInput.value = dateStr;
      }

      document.title = J.formatKoreanDate(dateStr) + ' 장날 — 가는 날이 장날';

      if (window.location.protocol !== 'file:') {
        try {
          if (historyMode === 'push-date' && isInStaticRange(dateStr)) {
            window.history.pushState(
              { dateStr: dateStr, area: currentArea },
              '',
              buildDayUrl(dateStr, currentArea, false)
            );
          } else if (historyMode === 'push-area') {
            window.history.pushState(
              { dateStr: dateStr, area: currentArea },
              '',
              buildDayUrl(dateStr, currentArea, true)
            );
          }
        } catch {
          // 정적 경로 제약 시 조용히 무시
        }
      }
    }

    // 첫 화면은 만든 날이 아니라 여는 날의 장을 보여 주고, 주소의 권역(?r=...)을 반영한다
    if (initialDate !== currentDate || currentArea !== 'all') {
      renderDateToDom(initialDate, null);
    } else {
      syncAreaButtons();
    }

    // 처음 상태를 replaceState로 넣어 뒤로 가기 시 날짜와 권역이 함께 돌아오게 한다
    if (window.location.protocol !== 'file:') {
      try {
        window.history.replaceState(
          { dateStr: currentDate, area: currentArea },
          '',
          window.location.href
        );
      } catch {
        // ignore
      }
    }

    function goToDate(targetDate, direction) {
      if (!J.parseDateStr(targetDate) || targetDate === currentDate || isAnimating) return;
      if (prefersReducedMotion() || !direction) {
        renderDateToDom(targetDate, 'push-date');
        return;
      }

      isAnimating = true;
      const outClass = direction === 'next' ? 'anim-tear-next' : 'anim-tear-prev';
      const inClass = direction === 'next' ? 'anim-enter-next' : 'anim-enter-prev';

      sheet.classList.add(outClass);
      window.setTimeout(function () {
        sheet.classList.remove(outClass);
        renderDateToDom(targetDate, 'push-date');
        sheet.classList.add(inClass);
        window.setTimeout(function () {
          sheet.classList.remove(inClass);
          isAnimating = false;
        }, 175);
      }, 170);
    }

    if (elAreaFilter) {
      elAreaFilter.addEventListener('click', function (e) {
        const btn = e.target && e.target.closest ? e.target.closest('.area-btn') : null;
        if (!btn) return;
        const nextArea = normalizeArea(btn.dataset.area);
        if (nextArea === currentArea) return;
        currentArea = nextArea;
        renderDateToDom(currentDate, 'push-area');
      });
    }

    const icsClickRoot = elMarketSection || elList;
    if (icsClickRoot) {
      icsClickRoot.addEventListener('click', function (e) {
        const icsLink =
          e.target && e.target.closest ? e.target.closest('.city-ics-link') : null;
        if (!icsLink) return;
        e.preventDefault();
        downloadDayCityICS(
          icsLink.dataset.icsCity || '',
          icsLink.dataset.icsDate || currentDate
        );
      });
    }

    if (elList) {
      elList.addEventListener('click', function (e) {
        const link =
          e.target && e.target.closest ? e.target.closest('.next-area-link') : null;
        if (!link) return;
        const targetDate = link.dataset.gotoDate;
        if (!targetDate || !J.parseDateStr(targetDate)) return;
        e.preventDefault();
        goToDate(targetDate, targetDate > currentDate ? 'next' : 'prev');
      });
    }

    btnPrev.addEventListener('click', function (e) {
      e.preventDefault();
      goToDate(J.addDays(currentDate, -1), 'prev');
    });

    btnNext.addEventListener('click', function (e) {
      e.preventDefault();
      goToDate(J.addDays(currentDate, 1), 'next');
    });

    dateInput.addEventListener('change', function () {
      if (dateInput.value && J.parseDateStr(dateInput.value)) {
        const dir =
          dateInput.value > currentDate
            ? 'next'
            : dateInput.value < currentDate
              ? 'prev'
              : null;
        goToDate(dateInput.value, dir);
      }
    });

    window.addEventListener('keydown', function (e) {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToDate(J.addDays(currentDate, 1), 'next');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToDate(J.addDays(currentDate, -1), 'prev');
      }
    });

    // 가로로 48px 이상 쓸면 날짜 이동 (왼쪽 -> 다음 날, 오른쪽 -> 전날), 세로 쓸기는 스크롤 유지
    let dragStartX = 0;
    let dragStartY = 0;
    let dragging = false;
    let horizontalLocked = false;
    let dragPointerId = null;

    function resetDragVisual() {
      sheet.style.transform = '';
      sheet.style.opacity = '';
    }

    if (dateStage) {
      dateStage.addEventListener('pointerdown', function (e) {
        if (isAnimating) return;
        if (e.button && e.button !== 0) return;
        dragging = true;
        horizontalLocked = false;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragPointerId = e.pointerId;
      });

      dateStage.addEventListener('pointermove', function (e) {
        if (!dragging || e.pointerId !== dragPointerId) return;
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (!horizontalLocked) {
          if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
            dragging = false;
            resetDragVisual();
            return;
          }
          if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
            horizontalLocked = true;
            try {
              dateStage.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          } else {
            return;
          }
        }
        if (prefersReducedMotion()) return;
        const clamped = Math.max(-110, Math.min(110, dx));
        const rot = clamped * 0.02;
        sheet.style.transform =
          'translateX(' + clamped * 0.45 + 'px) rotate(' + rot + 'deg)';
        sheet.style.opacity = String(Math.max(0.65, 1 - Math.abs(clamped) / 260));
      });

      function endDrag(e) {
        if (!dragging || e.pointerId !== dragPointerId) return;
        const wasHorizontal = horizontalLocked;
        dragging = false;
        horizontalLocked = false;
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (wasHorizontal) {
          try {
            dateStage.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }
        resetDragVisual();
        if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy)) {
          if (dx <= -48) {
            goToDate(J.addDays(currentDate, 1), 'next');
          } else if (dx >= 48) {
            goToDate(J.addDays(currentDate, -1), 'prev');
          }
        }
      }

      dateStage.addEventListener('pointerup', endDrag);
      dateStage.addEventListener('pointercancel', function (e) {
        if (!dragging || e.pointerId !== dragPointerId) return;
        dragging = false;
        horizontalLocked = false;
        resetDragVisual();
      });
    }

    window.addEventListener('popstate', function (e) {
      const st = e.state;
      const nextDate =
        st && st.dateStr && J.parseDateStr(st.dateStr) ? st.dateStr : initialDate;
      const nextArea =
        st && typeof st.area === 'string'
          ? normalizeArea(st.area)
          : getAreaFromSearch(window.location.search);
      currentArea = nextArea;
      renderDateToDom(nextDate, null);
    });

    // JS가 켜졌을 때는 끝 날짜 버튼도 활성 상태로 표시
    btnPrev.removeAttribute('aria-disabled');
    btnNext.removeAttribute('aria-disabled');
    btnPrev.classList.remove('is-edge');
    btnNext.classList.remove('is-edge');
  }

  // ==================== 여행지 상세 페이지 ====================
  if (pageType === 'city') {
    const slug = body.dataset.city;
    const city = DATA.cities.find(function (c) {
      return c.slug === slug;
    });
    if (!city) return;

    const todayKst = J.getTodayKST();
    const nextDateLine = document.getElementById('next-date-line');
    const nextMarketsLine = document.getElementById('next-markets-line');
    if (city.markets.length > 0 && nextDateLine && nextMarketsLine) {
      const next = J.getNextMarketDay(city.markets, todayKst);
      if (next) {
        const offsetText =
          next.offsetDays === 0
            ? '오늘'
            : next.offsetDays === 1
              ? '내일'
              : next.offsetDays + '일 뒤';
        const label = J.formatKoreanDate(next.dateStr);
        let checkTagHtml = '';
        if (next.status === 'needs_check') {
          checkTagHtml = ' <span class="check-tag">확인 필요</span>';
        } else if (J.getCheckDaysBefore && J.formatCheckDaysNote) {
          const checkDays = J.getCheckDaysBefore(city.markets, todayKst, next.dateStr);
          const checkNote = J.formatCheckDaysNote(checkDays, todayKst);
          if (checkNote) {
            checkTagHtml = ' <span class="check-tag">' + escapeHtml(checkNote) + '</span>';
          }
        }
        if (isInStaticRange(next.dateStr)) {
          nextDateLine.innerHTML =
            '<a class="next-date-link" href="' +
            escapeHtml(dayUrl(next.dateStr)) +
            '">' +
            escapeHtml(label) +
            '</a> <span class="next-offset">' +
            escapeHtml(offsetText) +
            '</span>' +
            checkTagHtml;
        } else {
          nextDateLine.innerHTML =
            '<span class="next-date-text">' +
            escapeHtml(label) +
            '</span> <span class="next-offset">' +
            escapeHtml(offsetText) +
            '</span>' +
            checkTagHtml;
        }
        nextMarketsLine.textContent = next.markets
          .map(function (m) {
            return m.name;
          })
          .join(' · ');
      }
    }

    const btnIcs = document.getElementById('btn-ics');
    const icsStatus = document.getElementById('ics-status');
    const icsExcludedDays =
      city.markets.length > 0 && J.getCityICSExcludedCheckDays
        ? J.getCityICSExcludedCheckDays(city, todayKst, 30)
        : [];
    if (icsStatus && city.markets.length > 0 && J.formatCityICSExcludedNote) {
      icsStatus.textContent = J.formatCityICSExcludedNote(icsExcludedDays, 'pre');
    }
    if (btnIcs) {
      btnIcs.addEventListener('click', function () {
        const icsText = J.buildCityICS(city, todayKst, 30);
        const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'jangnal-' + city.slug + '.ics';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 1000);
        if (icsStatus) {
          const postNote = J.formatCityICSExcludedNote
            ? J.formatCityICSExcludedNote(icsExcludedDays, 'post')
            : '';
          icsStatus.textContent = postNote
            ? '앞으로 30일 장날(.ics)을 내려받았습니다. ' + postNote
            : '앞으로 30일 장날(.ics)을 내려받았습니다.';
        }
      });
    }

    const btnSaveCity = document.getElementById('btn-save-city');
    const saveCityStatus = document.getElementById('save-city-status');
    if (btnSaveCity && J.readSavedCities && J.toggleSavedCity) {
      function syncSaveCityButton(savedState, message, isError) {
        btnSaveCity.setAttribute('aria-pressed', savedState ? 'true' : 'false');
        btnSaveCity.textContent = savedState ? '내 여행지에서 빼기' : '내 여행지로 두기';
        if (saveCityStatus) {
          if (typeof message === 'string') {
            saveCityStatus.textContent = message;
          }
          if (saveCityStatus.classList && saveCityStatus.classList.toggle) {
            saveCityStatus.classList.toggle('is-error', Boolean(isError));
          }
        }
      }

      const initSaved = J.readSavedCities(getLocalStorageSafe(), validCitySlugs);
      if (initSaved.blocked) {
        syncSaveCityButton(false, '이 브라우저에는 저장할 수 없습니다.', true);
      } else {
        const isSaved = initSaved.slugs.indexOf(city.slug) >= 0;
        syncSaveCityButton(isSaved, '최대 5곳, 이 휴대폰에만 남습니다.', false);
      }

      btnSaveCity.addEventListener('click', function () {
        const res = J.toggleSavedCity(getLocalStorageSafe(), city.slug, validCitySlugs);
        syncSaveCityButton(res.saved, res.message, !res.ok);
      });
    }
  }

  // ==================== 장돌뱅이 길 (/road/) ====================
  if (pageType === 'road') {
    const elTitleDays = document.getElementById('road-title-days');
    const elTitleLine2 = document.getElementById('road-title-line2');
    const elLead = document.getElementById('road-lead');
    const elForm = document.getElementById('road-controls');
    const elDaysGroup = document.getElementById('road-days-group');
    const elDateInput = document.getElementById('road-date-input');
    const elAreaSelect = document.getElementById('road-area-select');
    const elBody = document.getElementById('road-body');
    const elAreasList = document.getElementById('road-areas-list');

    const defaultFrom =
      body.dataset.from || (J.getNextSaturday ? J.getNextSaturday(J.getTodayKST()) : J.getTodayKST());
    const parsedDefaultDays = Number(body.dataset.days);
    const defaultDays =
      Array.isArray(J.ROAD_DAYS) && J.ROAD_DAYS.includes(parsedDefaultDays)
        ? parsedDefaultDays
        : null;

    function roadUrl(from, days, area, idx) {
      return (
        basePath +
        '/road/?from=' +
        encodeURIComponent(from) +
        '&days=' +
        encodeURIComponent(String(days)) +
        '&area=' +
        encodeURIComponent(area) +
        '&i=' +
        encodeURIComponent(String(idx))
      );
    }

    function readParamsFromSearch(searchStr) {
      try {
        const params = new URLSearchParams(searchStr || '');
        return {
          from: params.get('from'),
          days: params.get('days'),
          area: params.get('area'),
          i: params.get('i'),
        };
      } catch {
        return {};
      }
    }

    let currentState = null;

    function setRoadStatus(message, isError) {
      const elStatus = document.getElementById('road-action-status');
      if (!elStatus) return;
      elStatus.textContent = message || '';
      if (elStatus.classList && elStatus.classList.toggle) {
        elStatus.classList.toggle('is-error', Boolean(isError && message));
      }
    }

    function renderRoadBodyHtml(state) {
      const pFrom = J.parseDateStr(state.from);
      const fromMd = pFrom ? pFrom.month + '월 ' + pFrom.day + '일' : state.from;
      const daysLabel = J.formatRoadDaysLabel(state.days);
      const areaLabel = J.getAreaLabel(state.area);

      if (state.road) {
        const parts = [];
        for (let idx = 0; idx < state.road.stops.length; idx++) {
          const stop = state.road.stops[idx];
          if (idx > 0) {
            const prevStop = state.road.stops[idx - 1];
            const dirUrl = J.buildKakaoDirectionUrl(prevStop, stop);
            parts.push(
              '<li class="road-leg">' +
                '<span class="road-leg-dist">↓ ' +
                Math.round(stop.km) +
                'km</span>' +
                '<a class="city-action-link road-leg-dir" href="' +
                escapeHtml(dirUrl) +
                '" target="_blank" rel="noopener noreferrer">길 찾기</a>' +
                '</li>'
            );
          }
          const p = J.parseDateStr(stop.dateStr);
          const prevP = idx > 0 ? J.parseDateStr(state.road.stops[idx - 1].dateStr) : null;
          const wd = J.getWeekdayInfo(stop.dateStr);
          const tone = J.getDateTone(stop.dateStr);
          const href = cityUrl(stop.city.slug);
          const mapUrl = J.buildMapUrl(stop.city.region, stop.market);
          const placesSummary = J.formatDayPlacesSummary(stop.city.places || [], stop.dateStr);
          const showMonth = idx > 0 && prevP && p && p.month !== prevP.month;
          const firstPlace = placesSummary.firstPlace || null;
          const topQuestion = firstPlace
            ? J.pickPlaceTopQuestion(firstPlace, stop.dateStr, DATA.questionTexts || null)
            : null;
          const qLabel = topQuestion ? topQuestion.text || topQuestion.slug : '';

          parts.push(
            '<li class="road-stop">' +
              '<div class="road-stop-date tone-' +
              tone +
              '">' +
              (showMonth ? '<span class="road-day-month">' + p.month + '월</span>' : '') +
              '<span class="road-day-num">' +
              (p ? p.day : '') +
              '</span>' +
              '<span class="road-day-wd">' +
              escapeHtml(wd.long) +
              '</span>' +
              '</div>' +
              '<div class="road-stop-body">' +
              '<a class="road-city-link" href="' +
              escapeHtml(href) +
              '">' +
              escapeHtml(stop.city.displayName || stop.city.region) +
              '</a>' +
              '<p class="road-market-name">' +
              escapeHtml(stop.market.name) +
              '</p>' +
              (placesSummary.text
                ? '<p class="road-places">' + escapeHtml(placesSummary.text) + '</p>'
                : '') +
              '<div class="road-stop-actions">' +
              '<a class="city-action-link road-map-link" href="' +
              escapeHtml(mapUrl) +
              '" target="_blank" rel="noopener noreferrer">지도</a>' +
              (topQuestion
                ? '<a class="city-action-link road-question-link" href="' +
                  escapeHtml('https://www.genrank.com/ko-kr/q/' + encodeURIComponent(topQuestion.slug)) +
                  '" target="_blank" rel="noopener noreferrer" aria-label="' +
                  escapeHtml(qLabel) +
                  '" title="' +
                  escapeHtml(qLabel) +
                  '">AI에 물은 질문</a>'
                : '') +
              '</div>' +
              '</div>' +
              '</li>'
          );
        }

        let altHtml = '';
        if (state.altRoads && state.altRoads.length > 0) {
          const altItems = state.altRoads
            .map(function (entry) {
              const href = roadUrl(state.from, state.days, state.area, entry.index);
              return (
                '<li class="road-alt-item">' +
                '<a class="road-alt-link" href="' +
                escapeHtml(href) +
                '" data-road-from="' +
                escapeHtml(state.from) +
                '" data-road-days="' +
                state.days +
                '" data-road-area="' +
                escapeHtml(state.area) +
                '" data-road-i="' +
                entry.index +
                '">' +
                '<span class="road-alt-chain">' +
                escapeHtml(J.formatRoadChain(entry.road)) +
                '</span>' +
                '<span class="road-alt-km">' +
                Math.round(entry.road.totalKm) +
                'km</span>' +
                '</a>' +
                '</li>'
              );
            })
            .join('');
          altHtml =
            '<section class="road-alt-section" aria-labelledby="road-alt-heading">' +
            '<h2 class="sub-heading" id="road-alt-heading">다른 길</h2>' +
            '<ul class="road-alt-list">' +
            altItems +
            '</ul>' +
            '</section>';
        }

        return (
          '<ol class="road-stops" id="road-stops">' +
          parts.join('') +
          '</ol>' +
          '<div class="road-actions">' +
          '<button type="button" class="action-btn road-primary-btn" id="btn-road-ics">이 길을 달력에 넣기</button>' +
          '<button type="button" class="road-secondary-btn" id="btn-road-share">이 길 보내기</button>' +
          '<p class="ics-live" id="road-action-status" aria-live="polite"></p>' +
          '</div>' +
          altHtml
        );
      }

      const fb = state.fallback || {};
      const reasonHtml = fb.checkNote
        ? '<p class="road-empty-reason">' + escapeHtml(fb.checkNote) + '</p>'
        : '';
      let suggestHtml = '';
      if (fb.sameDayShorter) {
        const sug = fb.sameDayShorter;
        const href = roadUrl(sug.dateStr, sug.days, sug.area, 0);
        const lbl =
          '같은 날 ' +
          J.formatRoadDaysLabel(sug.days) +
          ' 길 보기 (' +
          J.formatRoadChain(sug.road) +
          ', ' +
          Math.round(sug.road.totalKm) +
          'km)';
        suggestHtml =
          '<a class="road-suggest-link" href="' +
          escapeHtml(href) +
          '" data-road-from="' +
          escapeHtml(sug.dateStr) +
          '" data-road-days="' +
          sug.days +
          '" data-road-area="' +
          escapeHtml(sug.area) +
          '" data-road-i="0">' +
          escapeHtml(lbl) +
          '</a>';
      } else if (fb.nextAvailable) {
        const sug = fb.nextAvailable;
        const sp = J.parseDateStr(sug.dateStr);
        const sugMd = sp ? sp.month + '월 ' + sp.day + '일' : sug.dateStr;
        const href = roadUrl(sug.dateStr, sug.days, sug.area, 0);
        const lbl =
          sugMd +
          ' ' +
          J.formatRoadDaysLabel(sug.days) +
          ' 길 보기 (' +
          J.formatRoadChain(sug.road) +
          ', ' +
          Math.round(sug.road.totalKm) +
          'km)';
        suggestHtml =
          '<a class="road-suggest-link" href="' +
          escapeHtml(href) +
          '" data-road-from="' +
          escapeHtml(sug.dateStr) +
          '" data-road-days="' +
          sug.days +
          '" data-road-area="' +
          escapeHtml(sug.area) +
          '" data-road-i="0">' +
          escapeHtml(lbl) +
          '</a>';
      } else if (state.area !== 'all') {
        const href = roadUrl(state.from, state.days, 'all', 0);
        suggestHtml =
          '<a class="road-suggest-link" href="' +
          escapeHtml(href) +
          '" data-road-from="' +
          escapeHtml(state.from) +
          '" data-road-days="' +
          state.days +
          '" data-road-area="all" data-road-i="0">같은 날 전국에서 떠나는 길 찾기</a>';
      }

      return (
        '<div class="road-empty">' +
        '<p class="road-empty-msg">' +
        escapeHtml(
          fromMd + '에 ' + areaLabel + '에서 떠나는 ' + daysLabel + ' 길은 찾지 못했습니다.'
        ) +
        '</p>' +
        reasonHtml +
        suggestHtml +
        '</div>'
      );
    }

    function renderOtherAreasHtml(state) {
      const areas = J.getRegionAreas ? J.getRegionAreas() : [];
      return areas
        .filter(function (a) {
          return a.id !== state.area;
        })
        .map(function (a) {
          const longest = J.findLongestRoad(DATA.cities, state.from, {
            area: a.id,
            limit: 1,
          });
          if (longest && longest.roads && longest.roads.length > 0) {
            const r = longest.roads[0];
            const href = roadUrl(state.from, longest.days, a.id, 0);
            return (
              '<li class="road-area-item">' +
              '<a class="road-area-link" href="' +
              escapeHtml(href) +
              '" data-road-from="' +
              escapeHtml(state.from) +
              '" data-road-days="' +
              longest.days +
              '" data-road-area="' +
              escapeHtml(a.id) +
              '" data-road-i="0">' +
              '<span class="road-area-name">' +
              escapeHtml(a.label) +
              '</span>' +
              '<span class="road-area-detail">' +
              '<span class="road-area-chain">' +
              escapeHtml(J.formatRoadChain(r)) +
              '</span>' +
              '<span class="road-area-meta">' +
              escapeHtml(
                J.formatRoadDaysLabel(longest.days) + ' · ' + Math.round(r.totalKm) + 'km'
              ) +
              '</span>' +
              '</span>' +
              '</a>' +
              '</li>'
            );
          }
          return (
            '<li class="road-area-item">' +
            '<div class="road-area-empty">' +
            '<span class="road-area-name">' +
            escapeHtml(a.label) +
            '</span>' +
            '<span class="road-area-none">이날 떠나는 길을 찾지 못했습니다</span>' +
            '</div>' +
            '</li>'
          );
        })
        .join('');
    }

    function renderRoad(rawParams, historyMode) {
      const state = J.resolveRoadState(DATA.cities, rawParams, {
        defaultFrom: defaultFrom,
        defaultDays: defaultDays,
      });
      currentState = state;
      body.dataset.from = state.from;
      body.dataset.days = String(state.days);
      body.dataset.area = state.area;
      body.dataset.i = String(state.i);

      const pFrom = J.parseDateStr(state.from);
      const fromMd = pFrom ? pFrom.month + '월 ' + pFrom.day + '일' : state.from;
      const daysLabel = J.formatRoadDaysLabel(state.days);
      const areaLabel = J.getAreaLabel(state.area);

      if (elTitleDays) {
        elTitleDays.textContent = daysLabel + (state.road ? ' 동안' : ' 길은');
        if (elTitleLine2) elTitleLine2.textContent = state.road ? '날마다 장날' : '없는 날';
      }
      if (elLead) {
        elLead.textContent = state.road
          ? fromMd +
            '부터, ' +
            areaLabel +
            '에서 떠나는 장돌뱅이 길. 시장 사이 직선거리로 모두 ' +
            Math.round(state.road.totalKm) +
            'km.'
          : fromMd + '부터, ' + areaLabel + '에서 떠나는 ' + daysLabel + ' 길.';
      }
      if (elDaysGroup) {
        const btns = elDaysGroup.querySelectorAll('.road-days-btn');
        for (let k = 0; k < btns.length; k++) {
          const btn = btns[k];
          btn.setAttribute(
            'aria-pressed',
            Number(btn.dataset.days) === state.days ? 'true' : 'false'
          );
        }
      }
      if (elDateInput && elDateInput.value !== state.from) {
        elDateInput.value = state.from;
      }
      if (elAreaSelect && elAreaSelect.value !== state.area) {
        elAreaSelect.value = state.area;
      }
      if (elBody) {
        elBody.innerHTML = renderRoadBodyHtml(state);
      }
      if (elAreasList) {
        elAreasList.innerHTML = renderOtherAreasHtml(state);
      }

      document.title =
        (state.road ? daysLabel + ' 동안 날마다 장날' : '장돌뱅이 길') + ' — 가는 날이 장날';

      if (window.location.protocol !== 'file:') {
        try {
          const nextUrl = roadUrl(state.from, state.days, state.area, state.i);
          if (historyMode === 'push') {
            window.history.pushState(
              { from: state.from, days: state.days, area: state.area, i: state.i },
              '',
              nextUrl
            );
          } else if (historyMode === 'replace') {
            window.history.replaceState(
              { from: state.from, days: state.days, area: state.area, i: state.i },
              '',
              window.location.href
            );
          }
        } catch {
          // 정적 경로 제약 시 무시
        }
      }
    }

    function downloadCurrentRoadICS() {
      const failMsg = '달력 파일을 만들지 못했습니다.';
      if (!currentState || !currentState.road || !J.buildRoadICS) {
        setRoadStatus(failMsg, true);
        return false;
      }
      try {
        const icsText = J.buildRoadICS(currentState.road, { area: currentState.area });
        if (!icsText || icsText.indexOf('BEGIN:VEVENT') === -1) {
          setRoadStatus(failMsg, true);
          return false;
        }
        const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download =
          'jangnal-road-' +
          currentState.from +
          '-' +
          currentState.days +
          'd-' +
          currentState.area +
          '.ics';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 1000);
        const p = J.parseDateStr(currentState.from);
        const md = p ? p.month + '월 ' + p.day + '일' : currentState.from;
        setRoadStatus(
          md +
            '부터 ' +
            J.formatRoadDaysLabel(currentState.days) +
            ' 장돌뱅이 길(.ics)을 내려받았습니다.',
          false
        );
        return true;
      } catch {
        setRoadStatus(failMsg, true);
        return false;
      }
    }

    function getShareableUrl() {
      if (!currentState) return window.location.href;
      const rel = roadUrl(
        currentState.from,
        currentState.days,
        currentState.area,
        currentState.i
      );
      try {
        return new URL(rel, window.location.href).href;
      } catch {
        return rel;
      }
    }

    function shareCurrentRoad() {
      if (!currentState || !currentState.road) return;
      const shareUrl = getShareableUrl();
      const daysLabel = J.formatRoadDaysLabel(currentState.days);
      const chain = J.formatRoadChain(currentState.road);
      const shareTitle = daysLabel + ' 동안 날마다 장날 — 가는 날이 장날';
      const shareText = chain + ', ' + Math.round(currentState.road.totalKm) + 'km';

      shareLink({
        title: shareTitle,
        text: shareText,
        url: shareUrl,
        onStatus: setRoadStatus,
        sharedMsg: '길을 보냈습니다.',
        copiedMsg: '길 주소를 복사했습니다.',
      });
    }

    if (elForm) {
      elForm.addEventListener('submit', function (e) {
        e.preventDefault();
      });
    }

    if (elDaysGroup) {
      elDaysGroup.addEventListener('click', function (e) {
        const btn =
          e.target && e.target.closest ? e.target.closest('.road-days-btn') : null;
        if (!btn || !currentState) return;
        const nextDays = Number(btn.dataset.days);
        if (!nextDays || nextDays === currentState.days) return;
        renderRoad(
          {
            from: currentState.from,
            days: nextDays,
            area: currentState.area,
            i: 0,
          },
          'push'
        );
      });
    }

    if (elDateInput) {
      elDateInput.addEventListener('change', function () {
        if (!currentState) return;
        if (elDateInput.value && J.parseDateStr(elDateInput.value)) {
          renderRoad(
            {
              from: elDateInput.value,
              days: currentState.days,
              area: currentState.area,
              i: 0,
            },
            'push'
          );
        }
      });
    }

    if (elAreaSelect) {
      elAreaSelect.addEventListener('change', function () {
        if (!currentState) return;
        renderRoad(
          {
            from: currentState.from,
            days: currentState.days,
            area: elAreaSelect.value,
            i: 0,
          },
          'push'
        );
      });
    }

    function handleRoadLinkClick(e) {
      const link =
        e.target && e.target.closest
          ? e.target.closest('.road-alt-link, .road-suggest-link, .road-area-link')
          : null;
      if (!link) return;
      e.preventDefault();
      renderRoad(
        {
          from: link.dataset.roadFrom,
          days: link.dataset.roadDays,
          area: link.dataset.roadArea,
          i: link.dataset.roadI || '0',
        },
        'push'
      );
    }

    if (elBody) {
      elBody.addEventListener('click', function (e) {
        const icsBtn =
          e.target && e.target.closest ? e.target.closest('#btn-road-ics') : null;
        if (icsBtn) {
          e.preventDefault();
          downloadCurrentRoadICS();
          return;
        }
        const shareBtn =
          e.target && e.target.closest ? e.target.closest('#btn-road-share') : null;
        if (shareBtn) {
          e.preventDefault();
          shareCurrentRoad();
          return;
        }
        handleRoadLinkClick(e);
      });
    }

    if (elAreasList) {
      elAreasList.addEventListener('click', handleRoadLinkClick);
    }

    window.addEventListener('popstate', function (e) {
      const st = e.state;
      const params =
        st && st.from
          ? st
          : readParamsFromSearch(window.location.search);
      renderRoad(params, null);
    });

    const initialParams = readParamsFromSearch(window.location.search);
    renderRoad(initialParams, 'replace');
  }

  // ==================== 고장 화면 (/town/<slug>/) ====================
  if (pageType === 'town') {
    const townSlug = body.dataset.town;
    const town = (DATA.towns || []).find(function (t) {
      return t.slug === townSlug;
    });
    if (!town) return;

    const today = J.getTodayKST();
    const nextEls = document.querySelectorAll
      ? document.querySelectorAll('[data-town-market-next]')
      : [];
    for (let i = 0; i < nextEls.length; i++) {
      const el = nextEls[i];
      const idx = Number(el.dataset.townMarketNext);
      const m = town.markets && town.markets[idx];
      if (m && J.formatTownNextMarketLine) {
        el.textContent = J.formatTownNextMarketLine([m], today);
      }
    }

    const btnShare = document.getElementById('btn-town-share');
    const elShareStatus = document.getElementById('town-share-status');
    if (btnShare) {
      btnShare.addEventListener('click', function () {
        const sentence = J.formatTownResultSentence(town, DATA.silence);
        let absShareUrl = townUrl(town.slug);
        try {
          absShareUrl = new URL(absShareUrl, window.location.href).href;
        } catch {
          // 상대 주소 유지
        }
        shareLink({
          title: sentence,
          text: sentence,
          url: absShareUrl,
          sharedMsg: '보냈습니다.',
          copiedMsg: '주소를 복사했습니다.',
          onStatus: function (msg) {
            if (elShareStatus) elShareStatus.textContent = msg;
          },
        });
      });
    }
  }
})();

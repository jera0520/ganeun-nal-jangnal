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
    const elAreaFilter = document.getElementById('area-filter');
    const elStaleNotice = document.getElementById('stale-notice');
    const elNotice = document.getElementById('day-notice');
    const elIcsStatus = document.getElementById('day-ics-status');
    const elList = document.getElementById('city-list');
    const elMoreWrap = document.getElementById('more-cities-wrap');
    const elMarketSection = elList && elList.closest ? elList.closest('.market-section') : null;
    const btnPrev = document.getElementById('btn-prev');
    const btnNext = document.getElementById('btn-next');
    const dateInput = document.getElementById('date-input');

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
  }
})();

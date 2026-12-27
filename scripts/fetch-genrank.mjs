#!/usr/bin/env node
/**
 * GenRank API v2 주간 결과 수집기 (Node 내장 모듈만 사용)
 *
 * 사용법:
 *   GENRANK_API_KEY=... node scripts/fetch-genrank.mjs [--out <파일>]
 *   node scripts/fetch-genrank.mjs --from <응답.json> [--out <파일>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const API_BASE = 'https://www.genrank.com/api/v2';
const DEFAULT_WEEK_PATH = path.join(ROOT_DIR, 'data', 'genrank', 'week.json');
const DEFAULT_SILENCE_PATH = path.join(ROOT_DIR, 'data', 'genrank', 'silence.json');
const QUESTIONS_PATH = path.join(ROOT_DIR, 'data', 'genrank', 'questions.json');
const DEFAULT_PLACES_PATH = path.join(ROOT_DIR, 'data', 'places.csv');
const DEFAULT_TOWNS_PATH = path.join(ROOT_DIR, 'data', 'towns.csv');

const MARKET_QUESTION = 'shopping-best-general-4';
const MARKET_PATTERN =
  /장날|오일장|5일\s?장|[1-5]\s?[·,]\s?(?:[6-9]|10)일\s?장|민속\s?장|끝자리/;

const MAX_RETRIES = 3;
const MAX_RETRY_WAIT_SEC = 300;
const REQUEST_TIMEOUT_MS = 60_000;

function parseArgs(argv) {
  let fromPath = null;
  let outPath = DEFAULT_WEEK_PATH;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--from') {
      if (i + 1 >= argv.length) {
        throw new Error('--from 옵션에 파일 경로가 필요합니다.');
      }
      fromPath = path.resolve(process.cwd(), argv[++i]);
    } else if (arg.startsWith('--from=')) {
      const val = arg.slice('--from='.length);
      if (!val) throw new Error('--from 옵션에 파일 경로가 필요합니다.');
      fromPath = path.resolve(process.cwd(), val);
    } else if (arg === '--out') {
      if (i + 1 >= argv.length) {
        throw new Error('--out 옵션에 파일 경로가 필요합니다.');
      }
      outPath = path.resolve(process.cwd(), argv[++i]);
    } else if (arg.startsWith('--out=')) {
      const val = arg.slice('--out='.length);
      if (!val) throw new Error('--out 옵션에 파일 경로가 필요합니다.');
      outPath = path.resolve(process.cwd(), val);
    } else {
      throw new Error(`알 수 없는 옵션입니다: ${arg}`);
    }
  }

  return { fromPath, outPath };
}

function parseCsvRows(text) {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function loadPlaceNames(csvPath) {
  const raw = fs.readFileSync(csvPath, 'utf8');
  const rows = parseCsvRows(raw);
  if (rows.length === 0) {
    throw new Error(`장소 표가 비어 있습니다: ${csvPath}`);
  }
  const header = rows[0];
  const nameIdx = header.indexOf('name');
  if (nameIdx === -1) {
    throw new Error(`장소 표에 name 열이 없습니다: ${csvPath}`);
  }

  const seen = new Set();
  const names = [];
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.length === 1 && row[0] === '') continue;
    const name = row[nameIdx] ?? '';
    if (!seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

export function loadTowns(csvPath = DEFAULT_TOWNS_PATH) {
  const raw = fs.readFileSync(csvPath, 'utf8');
  const rows = parseCsvRows(raw);
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim());
  const colRegion = header.indexOf('region');
  const colExample = header.indexOf('example');
  const colPatterns = header.indexOf('name_patterns');
  const colPlaces = header.indexOf('places');
  const towns = [];
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.every((c) => !c || !c.trim())) continue;
    const region = colRegion >= 0 ? (row[colRegion] || '').trim() : '';
    if (!region) continue;
    towns.push({
      region,
      example: colExample >= 0 ? (row[colExample] || '').trim() : '',
      name_patterns: colPatterns >= 0 ? (row[colPatterns] || '').trim() : '',
      places: colPlaces >= 0 ? (row[colPlaces] || '').trim() : '',
    });
  }
  return towns;
}

function stripUrls(text) {
  return String(text || '')
    .replace(/https?:\/\/[^\s<>"')\]}]+/gi, ' ')
    .replace(/\bwww\.[^\s<>"')\]}]+/gi, ' ');
}

function splitSemi(val) {
  if (Array.isArray(val)) {
    return val.map((v) => String(v || '').trim()).filter(Boolean);
  }
  return String(val || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function updateSilence(silence, towns, resultsPayload) {
  const prev = silence && typeof silence === 'object' ? silence : {};
  const counts = { ...(prev.counts || {}) };
  const found = Array.isArray(prev.found)
    ? prev.found.map((entry) => ({ region: entry.region, week: entry.week }))
    : [];
  const results = Array.isArray(resultsPayload?.results) ? resultsPayload.results : [];

  // 답은 그 답을 물은 주에 넣는다. 같은 주를 다시 받으면 더 많이 받은 쪽의 수를 쓴다.
  const textsByWeek = new Map();
  for (const r of results) {
    const week = typeof r?.week_start === 'string' ? r.week_start : '';
    if (!week) continue;
    if (!textsByWeek.has(week)) textsByWeek.set(week, []);
    for (const a of r.responses || []) {
      if (a?.response_text) textsByWeek.get(week).push(stripUrls(a.response_text));
    }
  }

  const foundRegions = new Set(found.map((f) => f.region));
  for (const week of [...textsByWeek.keys()].sort()) {
    const texts = textsByWeek.get(week);
    if (texts.length === 0) continue;
    counts[week] = Math.max(Number(counts[week]) || 0, texts.length);
    for (const town of Array.isArray(towns) ? towns : []) {
      if (!town || !town.region || foundRegions.has(town.region)) continue;
      const rawPatterns = splitSemi(town.name_patterns ?? town.namePatterns);
      if (rawPatterns.length === 0) continue;
      const regexes = rawPatterns.map((pat) => new RegExp(pat));
      const placeList = splitSemi(town.places);
      const matched = texts.some(
        (text) => regexes.some((re) => re.test(text)) || placeList.some((pl) => text.includes(pl))
      );
      if (matched) {
        found.push({ region: town.region, week });
        foundRegions.add(town.region);
      }
    }
  }

  const weeks = Object.keys(counts).sort();
  const firstModels = Array.isArray(results[0]?.models) ? results[0].models : [];
  return {
    weeks,
    counts: Object.fromEntries(weeks.map((w) => [w, counts[w]])),
    answers: weeks.reduce((sum, w) => sum + counts[w], 0),
    models: Number(prev.models) || firstModels.length,
    questions: Number(prev.questions) || results.length,
    found,
  };
}

function parseRetryAfterSeconds(headerValue, bodyObj) {
  if (headerValue) {
    const trimmed = headerValue.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return Math.max(0, Math.ceil(Number(trimmed)));
    }
    const dateMs = Date.parse(trimmed);
    if (!Number.isNaN(dateMs)) {
      return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
    }
  }
  if (bodyObj && typeof bodyObj.retry_after_seconds === 'number') {
    return Math.max(0, Math.ceil(bodyObj.retry_after_seconds));
  }
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry(url, apiKey) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let res;
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new Error(`네트워크 요청 실패 (${new URL(url).pathname}): ${err.message}`);
    }

    const text = await res.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }

    if (res.ok) {
      if (!body || typeof body !== 'object') {
        throw new Error(`응답 JSON 파싱 실패 (${new URL(url).pathname})`);
      }
      return body;
    }

    const code = body && typeof body.code === 'string' ? body.code : '';
    const errMsg = body && typeof body.error === 'string' ? body.error : '';

    if (res.status === 429 || res.status === 503) {
      if (code === 'QUOTA_EXCEEDED') {
        throw new Error(`API 할당량 초과 (HTTP 429 ${code}): ${errMsg}`);
      }
      if (attempt < MAX_RETRIES) {
        const retrySec =
          parseRetryAfterSeconds(res.headers.get('retry-after'), body) ??
          5 * (attempt + 1);
        if (retrySec > MAX_RETRY_WAIT_SEC) {
          throw new Error(
            `HTTP ${res.status}${code ? ` ${code}` : ''}: Retry-After(${retrySec}초)가 허용 대기 시간을 넘어 중단합니다.`
          );
        }
        console.error(
          `HTTP ${res.status}${code ? ` (${code})` : ''} — Retry-After ${retrySec}초 대기 후 재시도 (${attempt + 1}/${MAX_RETRIES})`
        );
        await sleep(retrySec * 1000);
        continue;
      }
      throw new Error(
        `HTTP ${res.status}${code ? ` ${code}` : ''}: ${MAX_RETRIES}회 재시도 후에도 실패했습니다.`
      );
    }

    throw new Error(
      `API 오류 (HTTP ${res.status}${code ? ` ${code}` : ''})${errMsg ? `: ${errMsg}` : ''}`
    );
  }

  throw new Error('요청 재시도 한도를 초과했습니다.');
}

function findLatestCompletedNationalRun(runsPayload) {
  const runs = Array.isArray(runsPayload?.runs) ? runsPayload.runs : [];
  const completed = runs.filter(
    (run) =>
      run &&
      run.scope === 'national' &&
      run.status === 'completed' &&
      (run.language === 'ko' || run.language == null) &&
      typeof run.week_start === 'string' &&
      run.week_start.length > 0
  );
  if (completed.length === 0) return null;

  return completed.reduce((latest, cur) =>
    cur.week_start > latest.week_start ? cur : latest
  );
}

function buildWeekData(resultsPayload, placeNames) {
  const results = resultsPayload?.results;
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error('응답에 results 배열이 없거나 비어 있습니다.');
  }

  let weekStart = '';
  for (const r of results) {
    if (typeof r.week_start === 'string' && r.week_start > weekStart) {
      weekStart = r.week_start;
    }
  }
  if (!weekStart) {
    throw new Error('응답에서 week_start를 찾을 수 없습니다.');
  }

  const firstModels = Array.isArray(results[0]?.models) ? results[0].models : [];
  const models = firstModels.map((m) => ({
    id: m.model_id,
    name: m.name,
  }));

  const questions = results.map((r) => ({
    slug: r.question.slug,
    text: r.question.text,
  }));

  const marketTalk = {
    market_question: MARKET_QUESTION,
    market_answers: 0,
    market_says: 0,
    other_answers: 0,
    other_says: 0,
  };

  for (const r of results) {
    const isMarket = r.question.slug === MARKET_QUESTION;
    for (const a of r.responses || []) {
      const responseText = a?.response_text;
      if (!responseText) continue;
      if (isMarket) {
        marketTalk.market_answers += 1;
        if (MARKET_PATTERN.test(responseText)) marketTalk.market_says += 1;
      } else {
        marketTalk.other_answers += 1;
        if (MARKET_PATTERN.test(responseText)) marketTalk.other_says += 1;
      }
    }
  }

  const modelOrder = new Map(models.map((m, idx) => [m.id, idx]));
  const placeSet = new Set(placeNames);

  // 표(places.csv)에 있는 장소와 없는 새 이름 집계
  const knownByName = new Map();
  const unknownCounts = new Map();

  for (const r of results) {
    const qSlug = r.question.slug;
    for (const a of r.responses || []) {
      const modelId = a.model_id;
      const seenUnknownInResp = new Set();
      for (const e of a.entities || []) {
        const name = e?.name;
        if (!name) continue;
        if (placeSet.has(name)) {
          let entry = knownByName.get(name);
          if (!entry) {
            entry = { slug: null, byQuestion: new Map() };
            knownByName.set(name, entry);
          }
          if (!entry.slug && e.slug) entry.slug = e.slug;
          let mSet = entry.byQuestion.get(qSlug);
          if (!mSet) {
            mSet = new Set();
            entry.byQuestion.set(qSlug, mSet);
          }
          mSet.add(modelId);
        } else if (!seenUnknownInResp.has(name)) {
          seenUnknownInResp.add(name);
          unknownCounts.set(name, (unknownCounts.get(name) || 0) + 1);
        }
      }
    }
  }

  const places = [];
  for (const name of placeNames) {
    const entry = knownByName.get(name);
    if (!entry) continue;
    const mentions = [];
    for (const r of results) {
      const qSlug = r.question.slug;
      const mSet = entry.byQuestion.get(qSlug);
      if (!mSet || mSet.size === 0) continue;
      const sortedModels = Array.from(mSet).sort((a, b) => {
        const ia = modelOrder.has(a) ? modelOrder.get(a) : Number.MAX_SAFE_INTEGER;
        const ib = modelOrder.has(b) ? modelOrder.get(b) : Number.MAX_SAFE_INTEGER;
        return ia - ib;
      });
      mentions.push({ question: qSlug, models: sortedModels });
    }
    if (mentions.length > 0) {
      places.push({
        name,
        slug: entry.slug,
        mentions,
      });
    }
  }

  const unknownTop = Array.from(unknownCounts.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0].localeCompare(b[0], 'ko');
  });

  const weekData = {
    source: 'GenRank.com',
    week_start: weekStart,
    models,
    questions,
    places,
    market_talk: marketTalk,
  };

  return { weekData, unknownTop };
}

function writeJsonAtomically(outPath, data) {
  const dir = path.dirname(outPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(outPath)}.${process.pid}.${Date.now()}.tmp`
  );
  const content = JSON.stringify(data, null, 1);

  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, outPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // 임시 파일 정리 실패는 무시
    }
    throw err;
  }
}

async function main() {
  const { fromPath, outPath } = parseArgs(process.argv.slice(2));
  const placeNames = loadPlaceNames(DEFAULT_PLACES_PATH);

  let resultsPayload;

  if (fromPath) {
    const rawText = fs.readFileSync(fromPath, 'utf8');
    resultsPayload = JSON.parse(rawText);
  } else {
    const apiKey = (process.env.GENRANK_API_KEY || '').trim();
    if (!apiKey) {
      console.error('오류: 환경변수 GENRANK_API_KEY가 설정되어 있지 않습니다.');
      process.exit(1);
    }

    const existingWeek = JSON.parse(fs.readFileSync(DEFAULT_WEEK_PATH, 'utf8'));
    const currentWeekStart = existingWeek.week_start;
    // 물을 질문은 따로 고정해 둔다. 어느 주에 답이 빠져도 다음 주에 다시 묻는다.
    const slugs = JSON.parse(fs.readFileSync(QUESTIONS_PATH, 'utf8')).map((q) => q.slug).filter(Boolean);
    if (slugs.length === 0) {
      throw new Error('questions.json에서 질문 slug 목록을 찾을 수 없습니다.');
    }

    const runsUrl = `${API_BASE}/runs?language=ko&scope=national`;
    const runsPayload = await fetchJsonWithRetry(runsUrl, apiKey);
    const latestRun = findLatestCompletedNationalRun(runsPayload);
    if (!latestRun) {
      throw new Error('/runs 응답에서 completed 상태의 national 실행을 찾지 못했습니다.');
    }

    if (latestRun.week_start <= currentWeekStart) {
      console.log(`새 주 없음 (최신 완료 주: ${latestRun.week_start}, 현재: ${currentWeekStart})`);
      process.exit(0);
    }

    const resultsUrl = `${API_BASE}/questions/results?language=ko&slugs=${slugs
      .map((s) => encodeURIComponent(s))
      .join(',')}`;
    resultsPayload = await fetchJsonWithRetry(resultsUrl, apiKey);

    if (Array.isArray(resultsPayload.missing) && resultsPayload.missing.length > 0) {
      console.error(`주의: 응답에서 누락된 질문 ${resultsPayload.missing.length}개: ${resultsPayload.missing.join(', ')}`);
    }
  }

  const { weekData, unknownTop } = buildWeekData(resultsPayload, placeNames);
  const answers = weekData.market_talk.market_answers + weekData.market_talk.other_answers;
  const expected = weekData.models.length * JSON.parse(fs.readFileSync(QUESTIONS_PATH, 'utf8')).length;
  if (answers < expected * 0.8) {
    throw new Error(`답이 ${answers}개뿐이라(예상 ${expected}개) 저장하지 않습니다. 지난주 자료를 그대로 둡니다.`);
  }
  // 침묵 집계를 먼저 적는다. 여기서 멈춰도 week.json이 지난주 그대로라 다음 실행이 다시 받는다.
  if (path.resolve(outPath) === path.resolve(DEFAULT_WEEK_PATH)) {
    const currentSilence = fs.existsSync(DEFAULT_SILENCE_PATH)
      ? JSON.parse(fs.readFileSync(DEFAULT_SILENCE_PATH, 'utf8'))
      : {
          weeks: [],
          answers: 0,
          models: weekData.models.length,
          questions: weekData.questions.length,
          found: [],
        };
    const towns = fs.existsSync(DEFAULT_TOWNS_PATH) ? loadTowns(DEFAULT_TOWNS_PATH) : [];
    const nextSilence = updateSilence(currentSilence, towns, resultsPayload);
    if (JSON.stringify(nextSilence) !== JSON.stringify(currentSilence)) {
      writeJsonAtomically(DEFAULT_SILENCE_PATH, nextSilence);
      console.log(
        `침묵 집계 갱신: ${DEFAULT_SILENCE_PATH} (주=${nextSilence.weeks.length}, 답=${nextSilence.answers}, 새로 찾은 고장=${nextSilence.found.length}곳)`
      );
    }
  }

  writeJsonAtomically(outPath, weekData);

  console.log(
    `저장 완료: ${outPath} (week_start=${weekData.week_start}, 질문=${weekData.questions.length}개, 장소=${weekData.places.length}곳)`
  );
  console.log(
    `장날 언급 집계: 시장질문 ${weekData.market_talk.market_says}/${weekData.market_talk.market_answers}, 기타질문 ${weekData.market_talk.other_says}/${weekData.market_talk.other_answers}`
  );
  console.log(`places.csv에 없는 새 이름: 총 ${unknownTop.length}개 (상위 20개)`);
  for (const [idx, [name, count]] of unknownTop.slice(0, 20).entries()) {
    console.log(`  ${String(idx + 1).padStart(2, ' ')}. ${name} (${count})`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error(`실패: ${err.message}`);
    process.exit(1);
  });
}

#!/usr/bin/env node
// 링크 미리보기 그림(og/*.png, 1200x630)을 만든다. 크롬이 있는 컴퓨터에서 손으로 한 번 돌리고 결과를 저장소에 둔다.
// 사용법: node scripts/make-og.mjs [--only=home,gyeongju] [크롬 실행 파일]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickTopPlaces } from '../src/jangnal.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',');
const chrome = args.find((a) => !a.startsWith('--')) || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const run = promisify(execFile);
const outDir = path.join(root, 'og');
fs.mkdirSync(outDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'og-'));

const js = fs.readFileSync(path.join(root, 'dist', 'data.js'), 'utf8');
const data = JSON.parse(js.slice(js.indexOf('{'), js.lastIndexOf('}') + 1));
const font = (n) => pathToFileURL(path.join(root, 'fonts', n)).href;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function page({ title, digits, sub }) {
  const size = title.length <= 3 ? 190 : title.length <= 6 ? 128 : 96;
  return `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:H;src:url("${font('Hahmlet.woff2')}");font-weight:100 900}
@font-face{font-family:P;src:url("${font('JangnalSans-SemiBold.woff2')}")}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#e6b12e;padding:34px 60px 0;font-family:P;color:#15213a;overflow:hidden}
.bar{height:46px;background:#2b2f38;display:flex;justify-content:space-around;align-items:center}
.bar i{width:16px;height:16px;border-radius:50%;background:#e6b12e}
.paper{background:#fbfaf3;height:560px;padding:44px 60px;display:flex;flex-direction:column;justify-content:space-between}
.brand{font:800 44px H}.row{display:flex;justify-content:space-between;align-items:center;gap:40px}
h1{font:800 ${size}px/1.15 H;word-break:keep-all;white-space:pre-line}
.num{font:800 220px/.9 H;color:#b92a22;white-space:nowrap}.num small{font:600 34px P;color:#15213a;display:block;text-align:right;margin-bottom:14px}
.sub{font-size:34px;border-top:3px solid #15213a;padding-top:22px;margin-bottom:22px}
</style><div class="bar"><i></i><i></i></div><div class="paper"><div class="brand">가는 날이 장날</div>
<div class="row"><h1>${esc(title)}</h1>${digits ? `<div class="num"><small>날짜 끝자리</small>${esc(digits)}</div>` : ''}</div>
<div class="sub">${esc(sub)}</div></div>`;
}

const jobs = [{ slug: 'home', title: 'AI가 추천한 여행지,\n장 서는 날에 가세요', digits: '', sub: '날짜를 고르면 그날 오일장이 서는 여행지를 보여 줍니다' }];
for (const c of data.cities) {
  const slots = [...new Set((c.markets || []).flatMap((m) => m.slots || []))].sort((a, b) => a - b);
  const places = pickTopPlaces((c.places || []).filter((p) => p.kind !== '축제' && p.kind !== '도시')).map((p) => p.name);
  if (slots.length === 0) {
    jobs.push({ slug: c.slug, title: c.displayName, digits: '', sub: '가까운 장날 여행지를 함께 보여 줍니다' });
  } else {
    const every = slots.length === 10;
    jobs.push({
      slug: c.slug, title: c.displayName,
      digits: slots.length <= 2 ? slots.map((s) => s % 10).join('·') : '',
      sub: every ? `장 ${c.markets.length}곳이 돌아가며 열려 끝자리 어느 날이나 장이 섭니다`
        : slots.length > 2 ? `장날은 날짜 끝자리 ${slots.map((s) => s % 10).join('·')}일`
          : places.length ? `AI 추천: ${places.join(', ')}` : '오일장이 서는 날에 맞춰 가세요',
    });
  }
}
// 여섯 개씩 동시에 그린다
const targets = only ? jobs.filter((j) => only.includes(j.slug)) : jobs;
const queue = [...targets];
await Promise.all(Array.from({ length: 6 }, async (_, w) => {
  for (let j = queue.shift(); j; j = queue.shift()) {
    const html = path.join(tmp, `${j.slug}.html`);
    fs.writeFileSync(html, page(j));
    await run(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
      `--user-data-dir=${path.join(tmp, `prof${w}`)}`, '--window-size=1200,630', '--virtual-time-budget=2000',
      `--screenshot=${path.join(outDir, `${j.slug}.png`)}`, pathToFileURL(html).href], { timeout: 60000 });
  }
}));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`og 그림 ${targets.length}장`);

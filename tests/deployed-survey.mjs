// 배포된 사이트에서 TV 오른쪽 위 "📝 설문" 버튼과 설문 QR 창을 확인한다. (npm test에는 없음)
//   cd tests && node deployed-survey.mjs [사이트 주소] [스크린샷 이름 앞머리]      스크린샷은 tests/out/<앞머리>-*.png
// 관리자 비밀번호는 실제로 입력한다.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, ADMIN_PASSWORD, sleep } from './lib.mjs';

const SITE = (process.argv[2] || 'https://bitnana.github.io/hankyeon-solo-xmas/').replace(/\/?$/, '/');
const TAG = process.argv[3] || 'deployed-survey';
const SURVEY_URL = 'https://naver.me/xAfS9KxP';
const OUT = path.join(ROOT, 'tests', 'out');
fs.mkdirSync(OUT, { recursive: true });

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`); };
const shot = async (page, name) => { await sleep(500); const f = path.join(OUT, `${TAG}-${name}.png`); await page.screenshot({ path: f }); console.log(`    스크린샷 ${f}`); };

const browser = await chromium.launch({ channel: 'chrome', headless: !process.env.HEADED, args: ['--mute-audio'] });
const errors = [];
try {
  console.log(`\n■ 설문 QR 버튼 · ${SITE}`);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'ko-KR' });
  const tv = await ctx.newPage();
  tv.on('pageerror', (e) => errors.push('[TV] ' + e.message));
  tv.on('requestfailed', (r) => { if (/survey-qr/.test(r.url())) errors.push('[TV] 그림을 못 받음 ' + r.url()); });
  await tv.goto(`${SITE}host.html?new=1`);
  await tv.waitForSelector('#gateInput');
  await tv.fill('#gateInput', ADMIN_PASSWORD);
  await tv.press('#gateInput', 'Enter');
  await tv.waitForFunction(() => window.__solo && /^\d{4}$/.test(window.__solo.G.code), null, { timeout: 30000 });

  const btn = await tv.evaluate(() => {
    const b = document.querySelector('#surveyBtn');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const bar = document.querySelector('#topbar').getBoundingClientRect();
    return {
      text: b.textContent.trim(),
      hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b,
      inBar: r.top >= bar.top && r.bottom <= bar.bottom + 1,
      gapRight: Math.round(innerWidth - r.right),
      rightmost: [...document.querySelectorAll('#topbar > *:not(#sky):not(#surveyBtn)')].every((el) => el.getBoundingClientRect().right <= r.left + 1),
    };
  });
  check('TV 맨 오른쪽 위에 "📝 설문" 버튼이 보이고 눌림', !!btn && btn.text === '📝 설문' && btn.hit && btn.inBar && btn.rightmost && btn.gapRight >= 0 && btn.gapRight < 60, JSON.stringify(btn));
  await shot(tv, '1-tv-button');

  await tv.click('#surveyBtn');
  await tv.waitForSelector('#survey:not([hidden])');
  const sv = await tv.evaluate(async () => {
    const img = document.querySelector('.sv-qr');
    if (!img.complete) await new Promise((r) => { img.onload = r; img.onerror = r; });
    const r = img.getBoundingClientRect();
    const box = document.querySelector('.sv-box').getBoundingClientRect();
    let decoded = null;
    try {
      if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
        const c = document.createElement('canvas');
        c.width = Math.round(r.width); c.height = Math.round(r.height);
        const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.drawImage(img, 0, 0, c.width, c.height);
        const found = await new BarcodeDetector({ formats: ['qr_code'] }).detect(c);
        decoded = found.length ? found[0].rawValue : '';
      }
    } catch { decoded = null; }
    return {
      title: document.querySelector('#svTitle').textContent.trim(),
      link: document.querySelector('.sv-link').textContent.trim(),
      natural: img.naturalWidth, side: Math.round(r.width), ratio: r.height / innerHeight,
      inScreen: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
      decoded,
    };
  });
  check('설문 창: 제목·QR 그림·링크가 화면 안에 크게 보임', sv.title === '1분 설문 📝' && sv.natural > 0 && sv.ratio >= 0.5 && sv.inScreen && sv.link === SURVEY_URL, `${sv.title} · QR ${sv.side}px(원본 ${sv.natural}px) · ${sv.link}`);
  if (sv.decoded === null) console.log('  · QR 읽기 확인은 건너뜀(이 브라우저에 BarcodeDetector 없음)');
  else check(`화면의 QR을 읽으면 ${SURVEY_URL}`, sv.decoded === SURVEY_URL, sv.decoded);
  await shot(tv, '2-tv-modal');

  const isOpen = () => tv.evaluate(() => !document.querySelector('#survey').hidden);
  await tv.keyboard.press('Escape');
  const c1 = !(await isOpen());
  await tv.click('#surveyBtn');
  await tv.mouse.click(40, 600);
  const c2 = !(await isOpen());
  await tv.click('#surveyBtn');
  await tv.click('[data-act="survey-close"]');
  const c3 = !(await isOpen());
  check('닫기: Esc · 바깥 누르기 · ✕', c1 && c2 && c3, `${c1}/${c2}/${c3}`);
  check('브라우저 오류 없음', errors.length === 0, errors.join(' / '));
} catch (e) {
  failed++;
  console.error('\n중단:', e);
} finally {
  await browser.close();
}
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);

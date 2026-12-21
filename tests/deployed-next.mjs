// 배포된 사이트 확인(npm test에는 없음): "next?" 2차 안내·투표 + 아이폰 예비 통로 + TV 새로고침
//   cd tests && node deployed-next.mjs [사이트 주소] [스크린샷 이름 앞머리]      스크린샷은 tests/out/<앞머리>-*.png
// TV 1대(크롬, 관리자 비밀번호를 실제로 입력) + 참가자 2명
//   · 크롬폰: 직접 연결(PeerJS/WebRTC)
//   · 사과폰: WebKit(iPhone 14)에서 직접 연결을 막아 예비 통로(js/relay.js, 공개 MQTT 중계)로만 붙게 한다
// WebKit이 없으면 먼저: npx playwright-core install webkit
import { chromium, webkit, devices } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, ADMIN_PASSWORD, sleep } from './lib.mjs';

const SITE = (process.argv[2] || 'https://bitnana.github.io/hankyeon-solo-xmas/').replace(/\/?$/, '/');
const TAG = process.argv[3] || 'deployed-next';
const OUT = path.join(ROOT, 'tests', 'out');
fs.mkdirSync(OUT, { recursive: true });

const INFO = ['🍻 2차 안내', '원하는 분만 참여해요!', '2차는 게임 없이, 도란도란 이야기 나누는 시간이에요.', '장소|지금 이 공간, 한켠에서 그대로', '시간|2시간', '공간 이용료|1인 5,000원', '배달 음식|먹고 싶은 걸 시켜서 n분의 1', '음료·술|각자 준비'];
// 직접 연결을 막는다: 중계(TURN) 후보만 쓰게 하면, PeerJS 기본 TURN 서버가 없어진 지금은 직접 연결이 열리지 않는다.
const NO_P2P = () => {
  const O = window.RTCPeerConnection;
  if (!O) return;
  window.RTCPeerConnection = function (cfg) { return new O({ ...(cfg || {}), iceTransportPolicy: 'relay' }); };
  window.RTCPeerConnection.prototype = O.prototype;
};

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`); };
const step = (t) => console.log(`\n■ ${t}`);
const shot = async (page, name) => { await sleep(600); const f = path.join(OUT, `${TAG}-${name}.png`); await page.screenshot({ path: f }); console.log(`    스크린샷 ${f}`); };
const errors = [];
const watch = (page, label) => page.on('pageerror', (e) => errors.push(`[${label}] ${e.message}`));

const chrome = await chromium.launch({ channel: 'chrome', headless: !process.env.HEADED, args: ['--mute-audio'] });
const wk = await webkit.launch({ headless: !process.env.HEADED });
try {
  step(`${SITE}`);
  const hctx = await chrome.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'ko-KR' });
  const tv = await hctx.newPage();
  watch(tv, 'TV');
  tv.on('dialog', (d) => d.accept());
  await tv.goto(`${SITE}host.html?new=1`);
  await tv.waitForSelector('#gateInput');
  check('비밀번호를 넣기 전에는 진행 화면(next? · 설문 버튼)이 보이지 않음', !(await tv.locator('#nextBtn').isVisible()) && !(await tv.locator('#surveyBtn').isVisible()));
  await tv.fill('#gateInput', ADMIN_PASSWORD);
  await tv.press('#gateInput', 'Enter');
  await tv.waitForFunction(() => window.__solo && /^\d{4}$/.test(window.__solo.G.code) && document.querySelector('#qr').children.length > 0, null, { timeout: 30000 });
  const code = await tv.evaluate(() => window.__solo.G.code);
  console.log(`    방 코드 ${code}`);
  const g = (fn, arg) => tv.evaluate(fn, arg);
  const loaded = await tv.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name.split('/').slice(-1)[0]).filter((n) => /^(host|gate|relay|next)\.js|host\.css/.test(n)));
  console.log(`    받은 파일 ${loaded.join(', ')}`);

  const btn = await tv.evaluate(() => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
    const n = document.querySelector('#nextBtn');
    const s = document.querySelector('#surveyBtn');
    const nb = box(n);
    const sb = box(s);
    const bar = box(document.querySelector('#topbar'));
    return {
      text: n.textContent.trim(), survey: s.textContent.trim(), left: nb.r <= sb.l, inBar: nb.t >= bar.t && nb.b <= bar.b && sb.t >= bar.t && sb.b <= bar.b,
      hit: document.elementFromPoint(nb.l + nb.w / 2, nb.t + nb.h / 2) === n, surveyHit: document.elementFromPoint(sb.l + sb.w / 2, sb.t + sb.h / 2) === s,
      font: Math.round(parseFloat(getComputedStyle(n).fontSize)), surveyFont: Math.round(parseFloat(getComputedStyle(s).fontSize)), pos: `next ${Math.round(nb.l)}~${Math.round(nb.r)} · 설문 ${Math.round(sb.l)}~${Math.round(sb.r)}`,
    };
  });
  check('TV 오른쪽 위: "next?" 버튼이 "📝 설문" 버튼 바로 왼쪽에, 겹치지 않고 둘 다 눌림', btn.text === 'next?' && btn.survey === '📝 설문' && btn.left && btn.inBar && btn.hit && btn.surveyHit && btn.font > btn.surveyFont, `${btn.pos} · 글자 ${btn.font}px/${btn.surveyFont}px`);

  step('참가자 2명 입장: 크롬폰(직접 연결) · 사과폰(WebKit iPhone, 직접 연결 막음)');
  const actx = await chrome.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  const a = await actx.newPage();
  watch(a, '크롬폰');
  const bctx = await wk.newContext({ ...devices['iPhone 14'], locale: 'ko-KR' });
  await bctx.addInitScript(NO_P2P);
  const b = await bctx.newPage();
  watch(b, '사과폰');
  const sockets = [];
  b.on('websocket', (ws) => sockets.push(ws.url()));
  const t0 = Date.now();
  let bJoined = 0;
  for (const [page, name] of [[a, '크롬폰'], [b, '사과폰']]) {
    await page.goto(`${SITE}play.html?room=${code}`);
    await page.fill('#nameInput', name);
    if (page === b) bJoined = Date.now();
    await page.click('#nameForm button');
  }
  await a.waitForSelector('.rank-card', { timeout: 30000 });
  await b.waitForSelector('.rank-card', { timeout: 40000 });
  const bTook = ((Date.now() - bJoined) / 1000).toFixed(1);
  await tv.waitForFunction(() => window.__solo.G.players.filter((p) => p.connected).length === 2, null, { timeout: 30000 });
  const via = (page) => page.evaluate(() => window.__hkConn());
  check('크롬폰: 직접 연결로 입장', (await via(a)) === 'direct', await via(a));
  check(`사과폰(직접 연결이 안 되는 아이폰): 무한 로딩 없이 예비 통로로 입장 — 이름 입력 뒤 ${bTook}초`, (await via(b)) === 'relay' && Number(bTook) < 20, `${await via(b)} · ${sockets.filter((u) => /mqtt/.test(u)).join(', ')}`);
  console.log(`    사과폰 UA ${(await b.evaluate(() => navigator.userAgent)).replace(/^.*?(iPhone[^)]*).*?(Version\/\S+).*$/, '$1 · $2')} · 입장까지 전체 ${((Date.now() - t0) / 1000).toFixed(1)}초`);
  await shot(tv, '1-tv-lobby-2-joined');
  await shot(b, '1-iphone-lobby');

  // 기록을 만든다: 솔로력 점수(크롬폰 20점 → 솔로 대리 승진, 사과폰 10점)
  const give = (name, d) => tv.locator(`#boardList li:has(.bd-name:text-is("${name}")) .adj[data-d="${d}"]`).click();
  for (let i = 0; i < 2; i++) await give('크롬폰', 10);
  await give('사과폰', 10);
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  await tv.keyboard.press('Escape');
  await b.waitForFunction(() => window.__play.S && window.__play.S.you.score === 10, null, { timeout: 15000 });
  await a.waitForFunction(() => window.__play.S && window.__play.S.you.score === 20 && window.__play.S.you.rank === 1, null, { timeout: 15000 });
  await a.click('#promo').catch(() => {});
  check('솔로력 점수 +10: 크롬폰 20점 → 💼 솔로 대리, 사과폰 10점이 두 휴대폰에 도착(사과폰은 예비 통로로)', true);

  step('next? → 2차 안내 창');
  await tv.click('#nextBtn');
  await tv.waitForSelector('#next2:not([hidden])');
  const info = await tv.evaluate(() => {
    const t = (sel) => [...document.querySelectorAll(sel)].map((el) => el.textContent.trim());
    const px = (sel) => Math.round(parseFloat(getComputedStyle(document.querySelector(sel)).fontSize));
    const el = document.querySelector('.nx-box');
    const box = el.getBoundingClientRect();
    return {
      lines: [t('#nxTitle')[0], t('.nx-sub')[0], t('.nx-note')[0], ...[...document.querySelectorAll('.nx-list li')].map((li) => li.querySelector('b').textContent.trim() + '|' + li.querySelector('span').textContent.trim())],
      font: { h2: px('#nxTitle'), sub: px('.nx-sub'), note: px('.nx-note'), li: px('.nx-list li') },
      fits: box.top >= 0 && box.bottom <= innerHeight && el.scrollHeight <= el.clientHeight + 1,
      btns: t('.nx-actions .btn'),
    };
  });
  check('안내 글이 요청한 문구 그대로(제목·부제·한 줄 설명·5개 항목)', info.lines.join('\n') === INFO.join('\n'), info.lines.join(' / '));
  check('멀리서도 읽히는 크기(1920×1080 기준), 창이 화면 안에 다 들어옴', info.font.li >= 45 && info.font.note >= 38 && info.font.h2 >= 70 && info.fits, `제목 ${info.font.h2}px · 부제 ${info.font.sub}px · 설명 ${info.font.note}px · 항목 ${info.font.li}px`);
  check('창에 "투표 시작" · "결과 보기" 버튼', info.btns.join('|') === '📱 투표 시작|📊 결과 보기', info.btns.join(' | '));
  await shot(tv, '2-tv-next-info');
  check('투표를 시작하기 전에는 휴대폰에 2차 화면이 뜨지 않음', (await a.locator('.next2').count()) === 0 && (await b.locator('.next2').count()) === 0);

  step('투표 시작 → 휴대폰');
  await tv.click('[data-act="next-vote"]');
  await a.waitForSelector('.next2', { timeout: 15000 });
  await b.waitForSelector('.next2', { timeout: 15000 });
  const pv = (page) => page.evaluate(() => ({
    h1: document.querySelector('.next2 h1').textContent.trim(), text: document.querySelector('.next2').textContent,
    btns: [...document.querySelectorAll('.next-choice')].map((x) => x.textContent.trim()), items: document.querySelectorAll('.next-info li').length,
    noScroll: document.documentElement.scrollHeight <= innerHeight + 1,
  }));
  const pa = await pv(a);
  const pb = await pv(b);
  const phoneOk = (p) => p.h1 === '2차 참여하시겠어요?' && p.text.includes('게임 없이 도란도란 이야기') && p.text.includes('원하는 분만 참여해요!') && p.items === 5 && p.text.includes('1인 5,000원') && p.btns.join('|') === '참여할게요 🙋|오늘은 여기까지 👋';
  check('입장해 있는 휴대폰 2대 모두에 "2차 참여하시겠어요?" + 요약 + 버튼 2개', phoneOk(pa) && phoneOk(pb), pb.btns.join(' | '));
  check('휴대폰 한 화면에 다 들어옴(스크롤 없음)', pa.noScroll && pb.noScroll);
  await shot(b, '3-iphone-vote');
  const liveBtn = (await tv.textContent('#nextBtn')).trim();
  check('TV: 투표 중 표시', liveBtn.includes('투표 중 0/2') && (await tv.textContent('.nx-status')).includes('0/2명'), liveBtn);

  step('결과 보기(실시간)');
  await tv.click('[data-act="next-view"]');
  const res = () => tv.evaluate(() => {
    const col = (k) => ({ n: document.querySelector(`.nx-col.${k} .nx-n`).textContent.trim(), names: [...document.querySelectorAll(`.nx-col.${k} .chip`)].map((c) => c.textContent.trim()) });
    return { yes: col('yes'), no: col('no'), wait: col('wait') };
  });
  const line = (r) => `참여 ${r.yes.n}(${r.yes.names.join(',')}) · 불참 ${r.no.n}(${r.no.names.join(',')}) · 미응답 ${r.wait.n}(${r.wait.names.join(',')})`;
  let r = await res();
  check('처음: 참여 0명 / 불참 0명 / 미응답 2명(이름)', r.yes.n === '0명' && r.no.n === '0명' && r.wait.names.join() === '크롬폰,사과폰', line(r));
  await a.click('.next-choice.yes');
  await a.waitForSelector('.next-choice.yes.picked');
  await tv.waitForFunction(() => document.querySelector('.nx-col.yes .nx-n').textContent.trim() === '1명', null, { timeout: 15000 });
  r = await res();
  check('크롬폰 "참여할게요" → 창을 열어 둔 채 바로 반영', r.yes.names.join() === '크롬폰' && r.wait.names.join() === '사과폰', line(r));
  await b.click('.next-choice.no');
  await b.waitForSelector('.next-choice.no.picked');
  await tv.waitForFunction(() => document.querySelector('.nx-col.no .nx-n').textContent.trim() === '1명', null, { timeout: 15000 });
  r = await res();
  check('사과폰 "오늘은 여기까지"(예비 통로) → 참여 1 / 불참 1 / 미응답 0', r.yes.names.join() === '크롬폰' && r.no.names.join() === '사과폰' && r.wait.n === '0명', line(r));
  await shot(tv, '4-tv-result-1-1');
  await shot(b, '4-iphone-voted-no');
  await b.click('.next-choice.yes');
  await b.waitForSelector('.next-choice.yes.picked');
  await tv.waitForFunction(() => document.querySelector('.nx-col.yes .nx-n').textContent.trim() === '2명', null, { timeout: 15000 });
  r = await res();
  check('사과폰이 다시 고름 → 참여 2명(크롬폰, 사과폰) / 불참 0명', r.yes.names.join() === '크롬폰,사과폰' && r.no.n === '0명', line(r));
  await b.click('.next-choice.no');
  await tv.waitForFunction(() => document.querySelector('.nx-col.no .nx-n').textContent.trim() === '1명', null, { timeout: 15000 });
  await shot(a, '4-chrome-voted-yes');

  step('투표 마감');
  await tv.click('[data-act="next-vote"]');
  await a.waitForSelector('.rank-card', { timeout: 15000 });
  await b.waitForSelector('.rank-card', { timeout: 15000 });
  r = await res();
  const closed = { status: (await tv.textContent('.nx-status')).trim(), btn: (await tv.textContent('#nextBtn')).trim() };
  check('마감 → 휴대폰 2대 모두 원래 화면(대기)으로, TV 결과는 그대로', (await a.locator('.next2').count()) === 0 && (await b.locator('.next2').count()) === 0 && closed.btn === 'next?' && closed.status.includes('참여 1명') && closed.status.includes('불참 1명') && r.yes.names.join() === '크롬폰' && r.no.names.join() === '사과폰', `${closed.status} · ${line(r)}`);
  await shot(tv, '5-tv-result-closed');
  await shot(b, '5-iphone-back-to-lobby');
  await tv.click('#nxClose');

  step('TV 새로고침 → 참가자 기록 유지');
  const snap = () => g(() => ({ code: window.__solo.G.code, players: window.__solo.G.players.map((p) => ({ id: p.id, name: p.name, key: p.key, score: p.score, rank: p.rank })), votes: window.__solo.G.next.votes }));
  const before = await snap();
  await tv.reload();
  await tv.waitForFunction(() => window.__solo && window.__solo.G.players.length === 2 && window.__solo.G.players.every((p) => p.connected), null, { timeout: 90000 });
  const after = await snap();
  check('새로고침 뒤 비밀번호를 다시 묻지 않고, 방 코드·참가자(이름·점수·직급)·투표 결과 그대로', JSON.stringify(after) === JSON.stringify(before) && after.code === code, JSON.stringify(after.players.map((p) => `${p.name} ${p.score}점 직급${p.rank}`)) + ' ' + JSON.stringify(after.votes));
  await sleep(1500);
  check('두 휴대폰이 저절로 다시 붙음(크롬폰 직접 · 사과폰 예비 통로), 끊김 안내 없음', (await via(a)) === 'direct' && (await via(b)) === 'relay' && await a.evaluate(() => document.querySelector('#net').hidden) && await b.evaluate(() => document.querySelector('#net').hidden), `${await via(a)} / ${await via(b)}`);
  await give('사과폰', 5);
  await b.waitForFunction(() => window.__play.S.you.score === 15, null, { timeout: 15000 });
  check('새로고침 뒤에도 TV → 사과폰으로 +5점이 도착(15점)', (await b.textContent('.rank-stk')).includes('15점'));
  await tv.click('#nextBtn');
  await tv.click('[data-act="next-view"]');
  r = await res();
  check('새로고침 뒤에도 결과 보기에 이름이 남음', r.yes.names.join() === '크롬폰' && r.no.names.join() === '사과폰', line(r));
  await shot(tv, '6-tv-after-reload-result');
  await tv.click('[data-act="next-vote"]'); // 투표 다시 열기
  await b.waitForSelector('.next-choice.no.picked', { timeout: 15000 });
  check('투표 다시 열기 → 휴대폰에 예전에 고른 답이 표시됨', await a.locator('.next-choice.yes.picked').count() === 1);
  await tv.click('[data-act="next-vote"]');
  await tv.keyboard.press('Escape');
  await b.waitForSelector('.rank-card', { timeout: 15000 });

  step('다른 기능은 그대로');
  await tv.click('#surveyBtn');
  check('설문 버튼·창은 그대로 열림', await tv.evaluate(async () => { const img = document.querySelector('.sv-qr'); if (!img.complete) await new Promise((res2) => { img.onload = res2; img.onerror = res2; }); return !document.querySelector('#survey').hidden && img.naturalWidth > 0 && document.querySelector('.sv-link').textContent.trim() === 'https://naver.me/xAfS9KxP'; }));
  await tv.keyboard.press('Escape');
  check('게임 버튼(①②③ · 시상식)이 그대로 있고 눌림 가능', await tv.locator('.btn-game:not([disabled])').count() === 4);
  await shot(tv, '7-tv-lobby-final');
  // 예비 통로로 붙은 휴대폰이 사라지면(탭 닫기) TV가 알아챈다
  await b.close();
  await tv.waitForFunction(() => !window.__solo.G.players.find((p) => p.name === '사과폰').connected, null, { timeout: 25000 }).catch(() => {});
  check('사과폰을 닫으면 TV에서 "끊김"으로 바뀌고 기록(15점)은 남음', await g(() => { const p = window.__solo.G.players.find((x) => x.name === '사과폰'); return !!p && !p.connected && p.score === 15; }));
  check('브라우저 오류 없음', errors.length === 0, errors.join(' / '));
} catch (e) {
  failed++;
  console.error('\n중단:', e);
} finally {
  await wk.close();
  await chrome.close();
}
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);

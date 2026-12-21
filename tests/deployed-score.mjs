// 배포된 사이트 확인(npm test에는 없음): 솔로력 점수 100점제 + 토크 지원자 방식
//   cd tests && node deployed-score.mjs [사이트 주소] [스크린샷 이름 앞머리]      스크린샷은 tests/out/<앞머리>-*.png
// TV 1대(크롬, 관리자 비밀번호를 실제로 입력) + 참가자 2명
//   · 크롬폰: 직접 연결(PeerJS/WebRTC)
//   · 사과폰: WebKit(iPhone 14)에서 직접 연결을 막아 예비 통로(js/relay.js)로만 붙게 한다
// 점수 버튼으로 20 / 50 / 100점을 넘길 때 직급이 바뀌는지 → 토크 지원 → 관리자 지정 → 패스·랜덤 흔적이 없는지 본다.
// WebKit이 없으면 먼저: npx playwright-core install webkit
import { chromium, webkit, devices } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, ADMIN_PASSWORD, sleep } from './lib.mjs';

const SITE = (process.argv[2] || 'https://bitnana.github.io/hankyeon-solo-xmas/').replace(/\/?$/, '/');
const TAG = process.argv[3] || 'deployed-score';
const OUT = path.join(ROOT, 'tests', 'out');
fs.mkdirSync(OUT, { recursive: true });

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
const flat = (t) => String(t).replace(/\s+/g, ' ').trim();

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
  await tv.fill('#gateInput', ADMIN_PASSWORD);
  await tv.press('#gateInput', 'Enter');
  await tv.waitForFunction(() => window.__solo && /^\d{4}$/.test(window.__solo.G.code) && document.querySelector('#qr').children.length > 0, null, { timeout: 30000 });
  const code = await tv.evaluate(() => window.__solo.G.code);
  const g = (fn, arg) => tv.evaluate(fn, arg);
  const loaded = await tv.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name.split('/').slice(-1)[0]).filter((n) => /^(host|gate)\.js|host\.css/.test(n)));
  check('관리자 비밀번호(1234)로 입장 · 새 파일(v=score2)을 받음', ADMIN_PASSWORD === '1234' && loaded.some((n) => n === 'host.js?v=score2') && loaded.some((n) => n === 'host.css?v=score2'), `방 코드 ${code} · ${loaded.join(', ')}`);
  const base = await g(() => ({ needs: window.__solo.ranks().map((r) => `${r.emoji}${r.need}`).join(' '), v: window.__solo.G.v, check: window.__solo.itemsOf('check').map((x, i) => `${x}=${window.__solo.checkPts()[i]}`) }));
  check('직급 기준 🌱0 💼20 🎩50 👑100', base.needs === '🌱0 💼20 🎩50 👑100' && flat(await tv.textContent('#rankKey')).replace(/\s/g, '') === '🌱0›💼20›🎩50›👑100점', base.needs);
  const want = { 5: ['혼자 영화관', '혼자 코인노래방', '케이크 1인분 사서 혼자 축하', '생일을 혼자 셀프 축하'], 10: ['고깃집 혼밥', '혼자 놀이공원·전시', '혼술집 (바·포차)', '혼자 당일치기 여행', '크리스마스에 혼자 외출'], 15: ['혼자 1박 이상 여행', '혼자 캠핑', '혼자 뷔페·오마카세'] };
  check('① 문항 12개와 문항별 점수(5점 4 · 10점 5 · 15점 3, 여행은 두 줄)', base.check.length === 12 && Object.entries(want).every(([pt, list]) => list.every((x) => base.check.includes(`${x}=${pt}`))), base.check.join(' / '));

  step('참가자 2명 입장: 크롬폰(직접 연결) · 사과폰(WebKit iPhone, 예비 통로)');
  const actx = await chrome.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  const a = await actx.newPage();
  watch(a, '크롬폰');
  const bctx = await wk.newContext({ ...devices['iPhone 14'], locale: 'ko-KR' });
  await bctx.addInitScript(NO_P2P);
  const b = await bctx.newPage();
  watch(b, '사과폰');
  for (const [page, name] of [[a, '크롬폰'], [b, '사과폰']]) {
    await page.goto(`${SITE}play.html?room=${code}`);
    await page.fill('#nameInput', name);
    await page.click('#nameForm button');
  }
  await a.waitForSelector('.rank-card', { timeout: 30000 });
  await b.waitForSelector('.rank-card', { timeout: 40000 });
  await tv.waitForFunction(() => window.__solo.G.players.filter((p) => p.connected).length === 2, null, { timeout: 30000 });
  const via = (page) => page.evaluate(() => window.__hkConn());
  check('두 명 입장(크롬폰 직접 · 사과폰 예비 통로)', (await via(a)) === 'direct' && (await via(b)) === 'relay', `${await via(a)} / ${await via(b)}`);
  const row = (name) => tv.locator(`#boardList li:has(.bd-name:text-is("${name}"))`);
  const give = (name, d) => row(name).locator(`.adj[data-d="${d}"]`).click();
  const info = (name) => row(name).evaluate((li) => ({ n: li.querySelector('.bd-n').textContent.trim(), text: li.querySelector('.bd-rank').textContent.replace(/\s+/g, ' ').trim(), bar: li.querySelector('.bd-bar i').style.width, btns: [...li.querySelectorAll('.adj')].map((x) => x.textContent.trim()).join(' ') }));
  const rankOf = (name) => g((n) => { const p = window.__solo.G.players.find((x) => x.name === n); return window.__solo.ranks()[p.rank].title; }, name);
  const scoreOf = (name) => g((n) => window.__solo.G.players.find((x) => x.name === n).score, name);
  const promo = async (title) => { await tv.waitForSelector('#promo:not([hidden])', { timeout: 6000 }); const t = flat(await tv.textContent('#promo')); await shot(tv, `promo-${title}`); await tv.keyboard.press('Escape'); return t; };
  let i0 = await info('크롬폰');
  check('TV 순위판: "0점" · "솔로 인턴 · 대리까지 20점" · 점수 버튼 −5 +5 +10 +15', i0.n === '0점' && i0.text === '솔로 인턴 · 대리까지 20점' && i0.btns === '−5 +5 +10 +15' && flat(await tv.textContent('.side-h')) === '솔로력 순위', JSON.stringify(i0));
  const guide = flat(await tv.textContent('#scoreGuide'));
  check('점수 버튼 아래에 점수 기준 한 줄', guide === '점수 ① 문항 5·10·15 ② 썰 +10 · 인정! +10 ③ 베스트 +10' && await tv.locator('#scoreGuide').isVisible(), guide);
  check('휴대폰: "솔로력 0점" · "솔로 대리까지 20점", 점수 버튼 없음', flat(await a.textContent('.rank-stk')) === '솔로력 0점' && flat(await b.textContent('.rank-next')).includes('솔로 대리까지 20점') && await a.locator('.adj').count() === 0);
  check('"스티커"라는 말이 남아 있지 않음(TV · 휴대폰 2대)', ![await tv.textContent('body'), await a.textContent('body'), await b.textContent('body')].some((t) => t.includes('스티커')));
  await shot(tv, '1-tv-lobby');
  await shot(b, '1-iphone-lobby');

  step('점수 버튼 → 20 / 50 / 100점에서 직급이 바뀌는지');
  await give('사과폰', -5);
  check('0점에서 −5 를 눌러도 0점', await scoreOf('사과폰') === 0);
  await give('크롬폰', 10);
  await give('크롬폰', 5);
  await sleep(1000);
  i0 = await info('크롬폰');
  check('+10, +5 → 15점: 아직 🌱 솔로 인턴 · "대리까지 5점" · 진행 바 75%', await rankOf('크롬폰') === '솔로 인턴' && i0.n === '15점' && i0.text === '솔로 인턴 · 대리까지 5점' && i0.bar === '75%' && await tv.locator('#promo:not([hidden])').count() === 0, JSON.stringify(i0));
  await give('크롬폰', 5);
  let pt = await promo('20-daeri');
  check('20점 → 💼 솔로 대리 (TV 승진 연출 + 휴대폰 알림)', pt.includes('크롬폰') && pt.includes('솔로 대리') && await rankOf('크롬폰') === '솔로 대리', pt.slice(0, 60));
  await a.waitForFunction(() => window.__play.S.you.rank === 1 && window.__play.S.you.score === 20, null, { timeout: 15000 });
  await a.click('#promo').catch(() => {});
  await give('크롬폰', 15);
  await give('크롬폰', 10);
  await sleep(1000);
  i0 = await info('크롬폰');
  check('45점: 아직 대리 · "부장까지 5점"', await rankOf('크롬폰') === '솔로 대리' && i0.text === '솔로 대리 · 부장까지 5점', JSON.stringify(i0));
  await give('크롬폰', 5);
  pt = await promo('50-bujang');
  check('50점 → 🎩 솔로 부장', pt.includes('솔로 부장') && await rankOf('크롬폰') === '솔로 부장' && await scoreOf('크롬폰') === 50, pt.slice(0, 60));
  for (const d of [15, 15, 15]) await give('크롬폰', d);
  await sleep(1000);
  i0 = await info('크롬폰');
  check('95점: 아직 부장 · "명예회장까지 5점" · 진행 바 90%', await rankOf('크롬폰') === '솔로 부장' && i0.text === '솔로 부장 · 명예회장까지 5점' && i0.bar === '90%', JSON.stringify(i0));
  await give('크롬폰', 5);
  pt = await promo('100-chairman');
  check('100점 → 👑 솔로 명예회장', pt.includes('솔로 명예회장') && await rankOf('크롬폰') === '솔로 명예회장' && await scoreOf('크롬폰') === 100, pt.slice(0, 60));
  await give('크롬폰', 15);
  await give('크롬폰', -5);
  await sleep(1000);
  i0 = await info('크롬폰');
  check('100점을 넘어도 계속 쌓임(+15, −5 → 110점 · 명예회장 그대로 · 새 승진 연출 없음)', i0.n === '110점' && i0.text.includes('최고 직급') && await tv.locator('#promo:not([hidden])').count() === 0, JSON.stringify(i0));
  await give('사과폰', 5);
  await b.waitForFunction(() => window.__play.S.you.score === 5, null, { timeout: 15000 });
  await a.waitForFunction(() => window.__play.S.you.score === 110 && window.__play.S.you.rank === 3, null, { timeout: 15000 });
  await a.click('#promo').catch(() => {});
  const order = await tv.locator('#boardList .bd-name').allTextContents();
  check('휴대폰에도 도착: 크롬폰 "솔로력 110점 · 솔로 명예회장", 사과폰 "솔로력 5점"(예비 통로) · TV 순위는 점수 순', flat(await a.textContent('.rank-stk')) === '솔로력 110점' && (await a.textContent('.rank-title')).includes('명예회장') && flat(await b.textContent('.rank-stk')) === '솔로력 5점' && order.join() === '크롬폰,사과폰', order.join());
  await shot(tv, '2-tv-board-110');
  await shot(a, '2-chrome-chairman');
  await shot(b, '2-iphone-5pt');

  step('① 혼자 어디까지 해봤어?: 문항 옆 점수');
  await tv.click('[data-act="start-game"][data-v="check"]');
  await a.waitForSelector('.chk-item', { timeout: 15000 });
  await b.waitForSelector('.chk-item', { timeout: 15000 });
  for (const p of [a, b]) { await p.click('.chk-item[data-i="0"]'); await p.click('[data-act="chk-send"]'); }
  await tv.waitForFunction(() => Object.keys(window.__solo.G.check.answers).length === 2, null, { timeout: 15000 });
  await tv.keyboard.press('Space');
  await tv.waitForFunction(() => window.__solo.G.phase === 'chk-reveal');
  await tv.keyboard.press('Enter');
  await tv.waitForSelector('.chk-names .achip');
  const c1 = { text: flat(await tv.textContent('.chk-text')), pt: flat(await tv.textContent('.q-count.pt')), btns: (await tv.locator('.chk-names .achip >> nth=0').locator('.adj').allTextContents()).join(' ') };
  check('TV 문항 옆에 점수("해 봤다면 +5점"), 이름 옆에 그 점수 버튼', c1.text === '혼자 영화관' && c1.pt === '해 봤다면 +5점' && c1.btns === '−5 +5', JSON.stringify(c1));
  await tv.click('.chk-names .achip:has(b:text-is("사과폰")) .adj.plus');
  check('문항 점수 버튼 → 사과폰 10점', await scoreOf('사과폰') === 10);
  await shot(tv, '3-tv-check-5pt');
  await g(() => { window.__solo.G.check.idx = 10; window.__solo.sync(); });
  await sleep(400);
  const c2 = { text: flat(await tv.textContent('.chk-text')), pt: flat(await tv.textContent('.q-count.pt')) };
  check('15점 문항은 "해 봤다면 +15점"', c2.text === '혼자 캠핑' && c2.pt === '해 봤다면 +15점', JSON.stringify(c2));
  await shot(tv, '3-tv-check-15pt');
  await tv.click('[data-act="lobby"]');
  await tv.waitForFunction(() => window.__solo.G.phase === 'lobby');

  step('② 솔로력 뽐내는 토크: 지원 → 관리자 지정 (패스·랜덤 없음)');
  const noTrace = async (page) => !/랜덤|패스|지목|🎲/.test(await page.textContent('body')) && await page.locator('[data-act="tpass"], [data-act="talk-pass"]').count() === 0;
  const vols = () => tv.locator('.tk-names .tk-name, .tk-queue .tk-name').evaluateAll((els) => els.map((e) => `${e.querySelector('i') ? e.querySelector('i').textContent.trim() + '.' : ''}${[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('')}`));
  await tv.click('[data-act="start-game"][data-v="talk"]');
  await tv.waitForFunction(() => window.__solo.G.phase === 'talk-deck');
  await tv.click('.deck-card[data-i="0"]');
  await tv.waitForFunction(() => window.__solo.G.phase === 'talk-card');
  await a.waitForSelector('[data-act="tvol"][data-on="1"]', { timeout: 15000 });
  await b.waitForSelector('[data-act="tvol"][data-on="1"]', { timeout: 15000 });
  check('토크 카드가 뜨면 두 휴대폰에 "🙋 제가 얘기할게요" 버튼', flat(await a.textContent('[data-act="tvol"]')) === '🙋 제가 얘기할게요' && flat(await b.textContent('[data-act="tvol"]')) === '🙋 제가 얘기할게요');
  await tv.keyboard.press('Space');
  await sleep(600);
  check('지원자가 없으면 TV에 이름이 없고, 스페이스바를 눌러도 아무도 지정되지 않음(랜덤 없음)', await tv.locator('.tk-name').count() === 0 && await g(() => window.__solo.G.phase === 'talk-card' && window.__solo.G.talk.speaker === null) && flat(await tv.textContent('.tk-panel')).includes('아직 지원자가 없어요'));
  check('패스·랜덤 흔적 없음: TV 카드 화면 · 휴대폰 2대', await noTrace(tv) && await noTrace(a) && await noTrace(b));
  await shot(tv, '4-tv-talk-no-volunteer');
  await shot(b, '4-iphone-talk-card');
  await b.click('[data-act="tvol"][data-on="1"]');
  await tv.waitForFunction(() => document.querySelectorAll('.tk-names .tk-name').length === 1, null, { timeout: 15000 });
  await a.click('[data-act="tvol"][data-on="1"]');
  await tv.waitForFunction(() => document.querySelectorAll('.tk-names .tk-name').length === 2, null, { timeout: 15000 });
  check('TV에 지원한 순서대로 이름(1.사과폰 2.크롬폰) — 사과폰은 예비 통로로 지원', (await vols()).join() === '1.사과폰,2.크롬폰', (await vols()).join());
  await a.waitForSelector('.mine.yes');
  check('지원한 휴대폰에 "지원 완료! N번째"와 지원 취소 버튼', flat(await b.textContent('.mine')).includes('1번째') && flat(await a.textContent('.mine')).includes('2번째') && await a.locator('[data-act="tvol"][data-on="0"]').count() === 1);
  await shot(tv, '5-tv-talk-volunteers');
  await shot(a, '5-chrome-volunteered');
  await tv.click('.tk-names .tk-name:has-text("크롬폰")');
  await tv.waitForFunction(() => window.__solo.G.phase === 'talk-speak');
  await a.waitForFunction(() => window.__play.S.q.isSpeaker, null, { timeout: 15000 });
  await b.waitForFunction(() => window.__play.S.phase === 'talk-speak', null, { timeout: 15000 });
  check('관리자가 이름을 누르면 "지금 이야기하는 사람"으로 지정(크롬폰) · 남은 지원자는 "다음 지원자 1.사과폰"', flat(await tv.textContent('.tk-speaker b')) === '크롬폰' && (await vols()).join() === '1.사과폰' && flat(await a.textContent('.mine')).includes('내 차례') && flat(await b.textContent('.sub')).includes('크롬폰'));
  check('패스·랜덤 흔적 없음: TV 이야기 화면 · 말하는 사람 휴대폰 · 듣는 사람 휴대폰', await noTrace(tv) && await noTrace(a) && await noTrace(b));
  await shot(tv, '6-tv-talk-speaking');
  await shot(a, '6-chrome-my-turn');
  await shot(b, '6-iphone-listening');
  const before = await scoreOf('크롬폰');
  await tv.click('.tk-panel > .achip .adj[data-d="10"]');
  check('썰 하나 +10 (이야기 화면의 버튼)', await scoreOf('크롬폰') === before + 10);
  await tv.click('[data-act="talk-done"]');
  await tv.waitForFunction(() => window.__solo.G.phase === 'talk-card');
  check('이야기 끝 → 다음 지원자(1.사과폰)가 기다림 · 진행 버튼 "첫 지원자부터"', (await vols()).join() === '1.사과폰' && flat(await tv.textContent('#nextLabel')).includes('첫 지원자부터'));
  await tv.keyboard.press('Space');
  await tv.waitForFunction(() => window.__solo.G.phase === 'talk-speak');
  await b.waitForFunction(() => window.__play.S.q.isSpeaker, null, { timeout: 15000 });
  check('끝나면 다음 사람: 사과폰이 이야기(휴대폰에 "내 차례")', flat(await tv.textContent('.tk-speaker b')) === '사과폰' && flat(await b.textContent('.mine')).includes('내 차례'));
  await sleep(400);
  await tv.keyboard.press('Space'); // 인정 투표 시작
  await tv.waitForFunction(() => window.__solo.G.phase === 'talk-vote');
  await a.waitForSelector('[data-act="tvote"][data-v="y"]', { timeout: 15000 });
  await a.click('[data-act="tvote"][data-v="y"]');
  await tv.waitForFunction(() => window.__solo.G.phase === 'talk-result', null, { timeout: 15000 });
  const sp = await scoreOf('사과폰');
  check('"인정!" 투표 결과 → 도장 + 강조된 +10 버튼(점수는 자동으로 주지 않음)', flat(await tv.textContent('.tk-stamp')).includes('인정') && flat(await tv.textContent('.tk-result .achip .adj.rec')) === '+10' && sp === 10);
  await tv.click('.tk-result .achip .adj[data-d="10"]');
  await tv.click('.tk-result .achip .adj[data-d="10"]');
  pt = await promo('talk-20-daeri');
  check('썰 +10, 인정! +10 → 사과폰 30점 · 💼 솔로 대리', await scoreOf('사과폰') === 30 && await rankOf('사과폰') === '솔로 대리' && pt.includes('사과폰'), pt.slice(0, 60));
  await b.waitForFunction(() => window.__play.S.you.score === 30, null, { timeout: 15000 });
  await b.click('#promo').catch(() => {});
  await shot(tv, '7-tv-talk-result');
  await shot(b, '7-iphone-talk-result');
  await tv.click('[data-act="lobby"]');
  await tv.waitForFunction(() => window.__solo.G.phase === 'lobby');

  step('그대로인 것');
  const btns = await tv.evaluate(() => ({ next: document.querySelector('#nextBtn').textContent.trim(), survey: document.querySelector('#surveyBtn').textContent.trim(), games: document.querySelectorAll('.btn-game:not([disabled])').length }));
  check('next? · 📝 설문 버튼과 게임 버튼 4개(①②③ · 시상식)', btns.next === 'next?' && btns.survey === '📝 설문' && btns.games === 4, JSON.stringify(btns));
  await tv.click('#surveyBtn');
  check('설문 QR 창이 열림', await tv.evaluate(async () => { const img = document.querySelector('.sv-qr'); if (!img.complete) await new Promise((r) => { img.onload = r; img.onerror = r; }); return !document.querySelector('#survey').hidden && img.naturalWidth > 0; }));
  await tv.keyboard.press('Escape');
  await tv.click('[data-act="start-game"][data-v="award"]');
  await tv.waitForFunction(() => window.__solo.G.phase === 'award-ready');
  await tv.keyboard.press('Space');
  await tv.waitForFunction(() => window.__solo.G.phase === 'award-show', null, { timeout: 15000 });
  await sleep(1000);
  check('시상식: 1등 크롬폰 · "솔로력 120점"', flat(await tv.textContent('.award-name')) === '크롬폰' && flat(await tv.textContent('.award-sub')).includes('솔로력 120점'), flat(await tv.textContent('.award-sub')));
  await shot(tv, '8-tv-award');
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

// 솔로 크리스마스 기능 테스트: TV 1대 + 휴대폰 5대(실제 PeerJS 연결)
// 입장 → 관리자 편집 → 스티커 수동 지급·승진 → ①②③ → 재접속 → 시상식 → 전체 리셋
import { setup, sleep, join, ADMIN_PASSWORD, overflow } from './lib.mjs';

const T = await setup({ port: 8792, shots: 'docs/shots', base: process.env.BASE_URL });
const { check, step, shot, BASE } = T;
const NAMES = ['불주먹', '혼밥왕', '루돌프', '민지', '산타'];

try {
  // ───────── 0. 첫 화면 · 관리자 모드 ─────────
  step('0. 첫 화면과 관리자 모드 입구');
  const first = await T.newPhone('첫 화면');
  await first.page.goto(BASE + '/');
  await first.page.waitForSelector('#nameForm');
  check('사이트 첫 화면은 참가자 화면(방 코드 + 이름 입력)', /play\.html/.test(first.page.url()) && await first.page.locator('#roomInput').count() === 1 && await first.page.locator('#nameInput').count() === 1);
  const adminLast = await first.page.evaluate(() => { const a = document.querySelector('#app > :last-child'); return a && a.matches('a.admin-link') && a.getAttribute('href'); });
  check('첫 화면 맨 아래에 관리자 모드 버튼', adminLast === 'host.html', String(adminLast));
  await shot(first.page, '00-phone-first');
  await first.ctx.close();

  const host = await T.newHost({ locked: true });
  const tv = host.page;
  await tv.goto(BASE + '/host.html?new=1');
  await tv.waitForSelector('#gate:not([hidden])');
  check('관리자 모드는 비밀번호를 묻는다(진행 화면은 가려짐)', await tv.evaluate(() => document.body.classList.contains('locked') && !window.__solo));
  await shot(tv, '00-tv-admin-gate');
  await tv.fill('#gateInput', ADMIN_PASSWORD + 'x');
  await tv.click('#gateForm button');
  check('틀린 비밀번호는 거절', await tv.locator('#gateErr:not([hidden])').count() === 1 && await tv.evaluate(() => !window.__solo));
  await tv.fill('#gateInput', ADMIN_PASSWORD);
  await tv.click('#gateForm button');
  await tv.waitForFunction(() => window.__solo && document.querySelector('#code').textContent !== '----');
  const code = await tv.evaluate(() => window.__solo.G.code);
  check('맞는 비밀번호(기본 1234)로 들어가면 방 코드 4자리가 열린다', /^\d{4}$/.test(code) && ADMIN_PASSWORD === '1234', code);

  const g = (fn, arg) => tv.evaluate(fn, arg);
  const stickers = () => g(() => Object.fromEntries(window.__solo.G.players.map((p) => [p.name, p.stickers])));
  const rankOf = (name) => g((n) => { const p = window.__solo.G.players.find((x) => x.name === n); return window.__solo.ranks()[p.rank].title; }, name);
  const waitPhase = (ph) => tv.waitForFunction((x) => window.__solo.G.phase === x, ph, { timeout: 15000 });
  const closePromo = async () => { if (await tv.locator('#promo:not([hidden])').count()) await tv.keyboard.press('Escape'); };
  const next = async () => { await closePromo(); await sleep(420); await tv.keyboard.press('Space'); await sleep(200); };
  const boardBtn = (name, kind) => tv.locator(`#boardList li:has(.bd-name:text-is("${name}")) .adj.${kind}`);
  const pWait = (page, ph) => page.waitForFunction((x) => window.__play.S && window.__play.S.phase === x, ph, { timeout: 15000 });
  const promoCount = () => g(() => window.__solo.promoLog.length);

  // ───────── 1. 입장 ─────────
  step('1. 입장: 방 코드 → 이름 → 모두 솔로 인턴');
  const phones = [];
  for (const n of NAMES) phones.push(await T.newPhone(n));
  const [A, B, C, D, E] = phones.map((p) => p.page);
  // 첫 사람은 주소에 방 코드 없이 들어와 방 코드를 직접 입력한다
  await A.goto(BASE + '/play.html');
  await A.fill('#roomInput', code);
  await A.fill('#nameInput', NAMES[0]);
  await A.click('#nameForm button');
  await A.waitForSelector('.rank-card', { timeout: 30000 });
  check('방 코드와 이름을 입력해 입장', /room=\d{4}/.test(A.url()));
  for (const [i, p] of phones.entries()) if (i) await join(p.page, BASE, code, NAMES[i]);
  await tv.waitForFunction(() => window.__solo.G.players.filter((p) => p.connected).length === 5);
  check('TV에 5명 접속', true);
  check('모두 🌱 솔로 인턴, 스티커 0장으로 시작', await g(() => window.__solo.G.players.every((p) => p.rank === 0 && p.stickers === 0)));
  check('휴대폰에 내 직급 "솔로 인턴"과 스티커 0장 표시', (await A.textContent('.rank-title')).includes('솔로 인턴') && (await A.textContent('.rank-stk')).includes('0'));
  check('TV 스티커 보드에 5명과 직급이 보인다', await tv.locator('#boardList li[data-pid]').count() === 5 && (await tv.locator('#boardList .bd-rank').allTextContents()).every((t) => t.includes('솔로 인턴')));
  check('TV(관리자)에는 사람마다 −1 / +1 버튼이 있다', await tv.locator('#boardList .adj.plus').count() === 5 && await tv.locator('#boardList .adj.minus').count() === 5);
  check('휴대폰에는 스티커 버튼이 없다', await A.locator('.adj, [data-act="adj"]').count() === 0);
  const dup = await T.newPhone('중복');
  await dup.page.goto(`${BASE}/play.html?room=${code}`);
  await dup.page.fill('#nameInput', NAMES[1]);
  await dup.page.click('#nameForm button');
  await dup.page.waitForSelector('.err', { timeout: 20000 });
  check('접속 중인 사람과 같은 이름은 거절', (await dup.page.textContent('.err')).includes('같은 이름'));
  await dup.ctx.close();
  await shot(tv, '01-tv-lobby');
  await shot(A, '01-phone-lobby');

  // ───────── 1-2. 설문 QR (TV 전용) ─────────
  step('1-2. 설문 QR 버튼과 창 (TV 전용)');
  const SURVEY_URL = 'https://naver.me/xAfS9KxP';
  const surveyOpen = () => tv.locator('#survey:not([hidden])').count().then((n) => n === 1);
  /** 설문 버튼이 화면 맨 오른쪽 위에 보이고, 다른 것에 가려지지 않았는지 */
  const surveyBtn = () => tv.evaluate(() => {
    const b = document.querySelector('#surveyBtn');
    const r = b.getBoundingClientRect();
    const s = getComputedStyle(b);
    const others = [...document.querySelectorAll('#topbar > *:not(#sky):not(#surveyBtn)')].filter((el) => getComputedStyle(el).visibility !== 'hidden');
    return {
      text: b.textContent.trim(),
      shown: s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0,
      onTop: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b,
      inBar: r.top >= 0 && r.bottom <= document.querySelector('#topbar').getBoundingClientRect().bottom + 1,
      gapRight: (innerWidth - r.right) / innerWidth,
      rightmost: others.every((el) => el.getBoundingClientRect().right <= r.left + 1),
      small: r.width / innerWidth,
    };
  });
  const btnOk = (b) => b.shown && b.onTop && b.inBar && b.rightmost && b.gapRight >= 0 && b.gapRight < 0.03 && b.small < 0.1;
  const lobbyBtn = await surveyBtn();
  check('TV 맨 오른쪽 위에 작은 "📝 설문" 버튼(로비)', btnOk(lobbyBtn) && lobbyBtn.text === '📝 설문', JSON.stringify(lobbyBtn));
  check('휴대폰(참가자) 화면에는 설문 버튼·창이 없다', await A.locator('#surveyBtn, #survey, [data-act="survey-open"]').count() === 0 && !(await A.textContent('body')).includes('설문'));
  check('설문 창은 처음에는 닫혀 있다', !(await surveyOpen()));
  await tv.click('#surveyBtn');
  await tv.waitForSelector('#survey:not([hidden])');
  const sv = await tv.evaluate(async () => {
    const img = document.querySelector('.sv-qr');
    if (!img.complete) await new Promise((r) => { img.onload = r; img.onerror = r; });
    const r = img.getBoundingClientRect();
    const box = document.querySelector('.sv-box').getBoundingClientRect();
    const link = document.querySelector('.sv-link');
    const lr = link.getBoundingClientRect();
    let decoded = null;
    try {
      if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
        // 화면에 보이는 크기 그대로 그려서 읽어 본다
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
      sub: document.querySelector('#svSub').textContent.trim(),
      link: link.textContent.trim(),
      linkBelow: lr.top >= r.bottom - 1,
      linkSmall: parseFloat(getComputedStyle(link).fontSize) < parseFloat(getComputedStyle(document.querySelector('#svSub')).fontSize),
      natural: img.naturalWidth,
      sameOrigin: new URL(img.src).origin === location.origin,
      src: new URL(img.src).pathname.split('/').slice(-2).join('/'),
      side: Math.round(r.width), square: Math.abs(r.width - r.height) < 1, ratio: r.height / innerHeight,
      inScreen: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
      decoded,
    };
  });
  check('버튼을 누르면 설문 창이 뜬다: 제목 "1분 설문 📝", 부제 "오늘 어떻게 오셨는지 알려 주세요"', sv.title === '1분 설문 📝' && sv.sub === '오늘 어떻게 오셨는지 알려 주세요', `${sv.title} / ${sv.sub}`);
  check('QR은 저장소에 든 이미지(img/survey-qr.png)로, 외부 서비스를 부르지 않는다', sv.natural === 1230 && sv.sameOrigin && sv.src === 'img/survey-qr.png', `${sv.src} ${sv.natural}px`);
  check('QR이 크게 보인다(화면 높이의 절반 이상, 정사각형, 화면 안)', sv.ratio >= 0.5 && sv.square && sv.inScreen, `${sv.side}px · 화면 높이의 ${(sv.ratio * 100).toFixed(0)}%`);
  check('QR 아래 작은 글씨로 설문 링크', sv.link === SURVEY_URL && sv.linkBelow && sv.linkSmall, sv.link);
  if (sv.decoded === null) console.log('  · QR 읽기 확인은 건너뜀(이 브라우저에 BarcodeDetector 없음)');
  else check('화면에 보이는 QR을 읽으면 설문 주소가 나온다', sv.decoded === SURVEY_URL, sv.decoded);
  await shot(tv, '01-tv-survey');
  await tv.click('.sv-x');
  check('X 버튼으로 닫힌다', !(await surveyOpen()));
  await tv.click('#surveyBtn');
  await tv.mouse.click(40, 40); // 창 바깥(어두운 배경)
  check('창 바깥을 누르면 닫힌다', !(await surveyOpen()));
  await tv.click('#surveyBtn');
  await tv.click('.sv-qr');
  check('창 안쪽(QR)을 눌러서는 닫히지 않는다', await surveyOpen());
  await tv.keyboard.press('Escape');
  check('Esc 키로 닫힌다', !(await surveyOpen()));
  check('설문 창을 여닫아도 방·참가자는 그대로', await g(() => window.__solo.G.phase) === 'lobby' && await g(() => window.__solo.G.code) === code && await g(() => window.__solo.G.players.filter((p) => p.connected).length) === 5);

  // ───────── 2. 관리자: 문항·기준 편집 ─────────
  step('2. 관리자 모드: 문항·직급 기준 편집');
  await tv.click('[data-act="ed-open"]');
  await tv.waitForSelector('#editor:not([hidden])');
  const checkText = await tv.inputValue('#edText');
  check('체크리스트 기본 문항 11개(구성안)', checkText.split('\n').length === 11 && checkText.includes('고깃집 혼밥') && checkText.includes('크리스마스에 혼자 외출'));
  await tv.fill('#edText', checkText + '\n혼자 노래방에서 100점');
  await shot(tv, '02-tv-editor-check');
  await tv.click('[data-act="ed-save"]');
  check('체크리스트 문항 추가 저장 → 12개', await g(() => window.__solo.itemsOf('check').length) === 12);

  await tv.click('[data-act="ed-tab"][data-v="talk"]');
  const talkText = await tv.inputValue('#edText');
  check('토크 카드 기본 9장(구성안)', talkText.split('\n').length === 9 && talkText.includes('웃겼던 소개팅 썰'));
  await tv.fill('#edText', talkText + '\n올해 나에게 주는 크리스마스 선물');
  await tv.click('[data-act="ed-save"]');
  check('토크 카드 추가 저장 → 10장', await g(() => window.__solo.itemsOf('talk').length) === 10);

  await tv.click('[data-act="ed-tab"][data-v="bal"]');
  const balText = await tv.inputValue('#edText');
  check('밸런스 기본 문항 6개(구성안)', balText.split('\n').length === 6 && balText.includes('평생 혼밥 vs 평생 남이 고른 메뉴'));
  await tv.fill('#edText', balText + '\n이 줄은 형식이 틀렸어요');
  await tv.click('[data-act="ed-save"]');
  check('형식이 틀린 밸런스 문항은 저장되지 않는다', await tv.locator('#edStatus.bad').count() === 1 && await g(() => window.__solo.itemsOf('bal').length) === 6);
  await shot(tv, '02-tv-editor-error');
  await tv.fill('#edText', balText + '\n혼자 치킨 한 마리 vs 둘이서 반 마리');
  await tv.click('[data-act="ed-save"]');
  check('밸런스 문항 추가 저장 → 7개', await g(() => window.__solo.itemsOf('bal').length) === 7);

  await tv.click('[data-act="ed-tab"][data-v="rules"]');
  check('직급 기준 기본값 3 / 6 / 10', (await tv.locator('#edRules [data-rank]').evaluateAll((els) => els.map((e) => e.value))).join('/') === '3/6/10');
  await tv.fill('[data-rank="0"]', '5');
  await tv.fill('[data-rank="1"]', '4');
  await tv.click('[data-act="ed-save"]');
  check('순서가 안 맞는 직급 기준(5 → 4)은 저장되지 않는다', await tv.locator('#edStatus.bad').count() === 1 && await g(() => window.__solo.ranks().map((r) => r.need).join('/')) === '0/3/6/10');
  await tv.fill('[data-rank="0"]', '2');
  await tv.fill('[data-rank="1"]', '4');
  await tv.fill('[data-rank="2"]', '7');
  await tv.selectOption('#talkNeed', '2');
  await shot(tv, '02-tv-editor-rules');
  await tv.click('[data-act="ed-save"]');
  check('직급 기준을 2 / 4 / 7로 수정', await g(() => window.__solo.ranks().map((r) => r.need).join('/')) === '0/2/4/7');
  check('토크 "인정!" 기준을 2명 이상으로 수정', await g(() => window.__solo.needFor(4)) === 2 && await g(() => window.__solo.needFor(7)) === 2);
  await tv.click('[data-act="ed-close"]');
  check('보드의 직급 기준 표시가 바뀐다', (await tv.textContent('#rankKey')).replace(/\s/g, '').includes('💼2'));
  await A.waitForFunction(() => window.__play.S.ranks[1].need === 2);
  check('휴대폰의 다음 승진 안내도 바뀐다(대리까지 2장)', (await A.textContent('.rank-next')).includes('2장'));

  // ───────── 3. 스티커 수동 지급 · 승진 ─────────
  step('3. 스티커 −1 / +1 (관리자) 과 승진 연출');
  await boardBtn('불주먹', 'plus').click();
  check('보드의 +1 → 스티커 1장', (await stickers())['불주먹'] === 1);
  check('+1 표시가 보드에 뜬다', await tv.locator('#boardList .bd-gain.up').count() === 1);
  await sleep(900);
  check('기준에 못 미치면 승진 없음', await promoCount() === 0 && await rankOf('불주먹') === '솔로 인턴');
  await boardBtn('불주먹', 'plus').click();
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  const promoText = await tv.textContent('#promo');
  check('기준(2장)을 넘으면 TV에 "승진!" 연출', promoText.includes('승진!') && promoText.includes('불주먹') && promoText.includes('솔로 대리'), promoText.replace(/\s+/g, ' ').trim().slice(0, 60));
  await A.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('승진한 사람 휴대폰에도 승진 알림', (await A.textContent('#promo')).includes('솔로 대리'));
  check('다른 사람 휴대폰에는 승진 알림이 없다', await B.locator('#promo:not([hidden])').count() === 0);
  await shot(tv, '03-tv-promo');
  await shot(A, '03-phone-promo');
  check('보드·휴대폰의 직급이 솔로 대리로 바뀐다', await rankOf('불주먹') === '솔로 대리' && (await tv.textContent('#boardList li.lead .bd-rank')).includes('솔로 대리') && (await A.textContent('#topRank')).includes('솔로 대리'));
  await tv.keyboard.press('Space');
  check('승진 연출 중 스페이스바는 연출만 닫는다(게임은 그대로)', await tv.locator('#promo[hidden]').count() === 1 && await g(() => window.__solo.G.phase) === 'lobby');
  await boardBtn('불주먹', 'minus').click();
  await sleep(900);
  check('−1 → 스티커 1장, 직급은 다시 인턴(연출 없음)', (await stickers())['불주먹'] === 1 && await rankOf('불주먹') === '솔로 인턴' && await promoCount() === 1);
  await boardBtn('혼밥왕', 'minus').click();
  check('0장에서 −1 을 눌러도 0장', (await stickers())['혼밥왕'] === 0);
  // 잘못 눌렀다 바로 되돌리면 승진 연출이 뜨지 않는다
  await boardBtn('불주먹', 'plus').click();
  await boardBtn('불주먹', 'minus').click();
  await sleep(1100);
  check('+1 을 잘못 눌렀다 바로 −1 하면 승진 연출이 뜨지 않는다', await promoCount() === 1 && await tv.locator('#promo[hidden]').count() === 1);
  await B.waitForFunction(() => window.__play.S.players.find((p) => p.name === '불주먹').stickers === 1);
  check('휴대폰에도 스티커 수가 전달된다', true);

  // ───────── 4. ① 혼자 어디까지 해봤어? ─────────
  step('4. ① 혼자 어디까지 해봤어?');
  const before1 = await stickers();
  await tv.click('[data-act="start-game"][data-v="check"]');
  await waitPhase('chk-collect');
  await A.waitForSelector('.chk-item');
  check('휴대폰에 체크리스트 12문항(추가한 문항 포함)', await A.locator('.chk-item').count() === 12 && (await A.textContent('.chk-list')).includes('혼자 노래방에서 100점'));
  await shot(A, '04-phone-check');
  const picks = { 0: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 1: [0, 1, 2], 2: [0], 3: [] };
  for (const [k, list] of Object.entries(picks)) {
    const p = phones[k].page;
    for (const i of list) await p.click(`.chk-item[data-i="${i}"]`);
    await p.click('[data-act="chk-send"]');
    await p.waitForSelector('[data-act="chk-edit"]');
  }
  await tv.waitForFunction(() => Object.keys(window.__solo.G.check.answers).length === 4);
  check('TV에 제출 인원 표시(4/5명)', (await tv.textContent('.q-count')).replace(/\s/g, '').includes('4/5'));
  // 설문 창을 띄운 채로 휴대폰 응답이 계속 들어오는지 본다
  const gameBtn = await surveyBtn();
  check('게임 화면에서도 설문 버튼이 맨 오른쪽 위에 보인다(방 코드와 겹치지 않음)', btnOk(gameBtn), JSON.stringify(gameBtn));
  await tv.click('#surveyBtn');
  await tv.waitForSelector('#survey:not([hidden])');
  // 혼밥왕이 체크를 고쳐 다시 보낸다
  await B.click('[data-act="chk-edit"]');
  await B.click('.chk-item[data-i="3"]');
  await B.click('[data-act="chk-send"]');
  await tv.waitForFunction(() => window.__solo.G.check.answers[window.__solo.G.players.find((p) => p.name === '혼밥왕').id].filter(Boolean).length === 4);
  check('제출한 체크를 고쳐서 다시 보낼 수 있다', true);
  check('설문 창이 떠 있어도 휴대폰 응답이 TV에 들어온다(연결 유지)', await surveyOpen() && await g(() => window.__solo.G.players.filter((p) => p.connected).length) === 5);
  await tv.keyboard.press('Space');
  await tv.keyboard.press('Enter');
  await sleep(300);
  check('설문 창이 떠 있을 때 스페이스바·Enter로 게임이 넘어가지 않는다', await surveyOpen() && await g(() => window.__solo.G.phase) === 'chk-collect');
  await shot(tv, '04-tv-check-survey');
  await tv.keyboard.press('Escape');
  check('Esc는 설문 창만 닫고 게임은 그대로', !(await surveyOpen()) && await g(() => window.__solo.G.phase) === 'chk-collect' && await g(() => Object.keys(window.__solo.G.check.answers).length) === 4);
  await shot(tv, '04-tv-check-collect');
  await shot(B, '04-phone-check-sent');
  await next();
  await waitPhase('chk-reveal');
  check('문항을 한 개씩 보여 준다(1/12)', (await tv.textContent('.q-no')).includes('1/12') && (await tv.textContent('.chk-text')).includes('고깃집 혼밥'));
  check('"해 본 사람 3명" 표시', (await tv.textContent('.chk-count b')).trim() === '3');
  check('이름은 버튼을 누르기 전에는 가려져 있다', await tv.locator('.chk-names .achip').count() === 0 && await tv.locator('[data-act="chk-names"]').count() >= 1);
  await pWait(C, 'chk-reveal');
  check('휴대폰: 해 본 사람은 "해봤다", 안 해 본 사람은 "아직", 미제출자는 안내', (await C.textContent('.mine')).includes('해봤다') && (await D.textContent('.mine')).includes('아직') && (await E.textContent('.mine')).includes('제출하지'));
  check('휴대폰에도 이름은 아직 안 보인다', await C.locator('.chips .chip').count() === 0);
  await shot(tv, '04-tv-check-hidden');
  await tv.click('.btn-names');
  await tv.waitForSelector('.chk-names .achip');
  check('이름 공개 버튼 → 해 본 사람 이름 3명', (await tv.locator('.chk-names .achip b').allTextContents()).sort().join() === ['루돌프', '불주먹', '혼밥왕'].sort().join());
  await C.waitForSelector('.chips .chip');
  check('휴대폰에도 이름이 공개된다', await C.locator('.chips .chip').count() === 3);
  check('체크 결과로 스티커가 자동 지급되지 않는다', JSON.stringify(await stickers()) === JSON.stringify(before1));
  check('게임 화면의 이름 옆에 −1 / +1 버튼이 있다', await tv.locator('.chk-names .achip .adj.plus').count() === 3 && await tv.locator('.chk-names .achip .adj.minus').count() === 3);
  await tv.click('.chk-names .achip:has(b:text-is("루돌프")) .adj.plus');
  check('게임 화면의 +1 로 바로 스티커 지급 → 보드에 반영', (await stickers())['루돌프'] === 1 && (await tv.textContent('#boardList li:has(.bd-name:text-is("루돌프")) .bd-n')).trim() === '1');
  await shot(tv, '04-tv-check-names');
  await shot(C, '04-phone-check-reveal');
  await next();
  check('다음 문항으로 넘어간다(2/12)', (await tv.textContent('.q-no')).includes('2/12') && (await tv.textContent('.chk-count b')).trim() === '2');
  await tv.keyboard.press('ArrowLeft');
  await sleep(200);
  check('← 키로 이전 문항', (await tv.textContent('.q-no')).includes('1/12'));
  for (let i = 0; i < 12; i++) await next();
  await waitPhase('chk-sum');
  const sumRows = await tv.locator('.sum-row').evaluateAll((els) => els.map((e) => `${e.querySelector('.achip b').textContent}:${parseInt(e.querySelector('.sum-bar b').textContent, 10)}`));
  check('마지막에 혼자력 순위(많이 해 본 순)', sumRows.join() === '불주먹:12,혼밥왕:4,루돌프:1,민지:0', sumRows.join());
  await shot(tv, '04-tv-check-sum');
  await next();
  await waitPhase('lobby');
  const after1 = await stickers();
  check('① 이 끝나도 자동 지급 없음(관리자가 준 1장만 늘었다)', after1['루돌프'] === before1['루돌프'] + 1 && Object.keys(after1).filter((k) => k !== '루돌프').every((k) => after1[k] === before1[k]), JSON.stringify(after1));

  // ───────── 5. ② 솔로력 뽐내는 토크 ─────────
  step('5. ② 솔로력 뽐내는 토크');
  const before2 = await stickers();
  await tv.click('[data-act="start-game"][data-v="talk"]');
  await waitPhase('talk-deck');
  check('토크 카드 10장(추가한 카드 포함)이 뒤집혀 있다', await tv.locator('button.deck-card').count() === 10);
  await shot(tv, '05-tv-talk-deck');
  await tv.click('.deck-card[data-i="2"]');
  await waitPhase('talk-card');
  check('카드를 뽑으면 TV에 토크 주제가 보인다', (await tv.textContent('.tk-card')).includes('커플 사이에 끼어서 제일 민망했던 순간'));
  await pWait(B, 'talk-card');
  check('휴대폰에도 토크 주제가 보인다', (await B.textContent('.card-text')).includes('커플 사이에 끼어서'));
  await shot(tv, '05-tv-talk-card');
  await tv.click('.tk-name:has-text("혼밥왕")');
  await waitPhase('talk-speak');
  check('말할 사람 지정', (await tv.textContent('.tk-speaker b')).trim() === '혼밥왕');
  await B.waitForSelector('[data-act="tpass"]');
  check('말할 사람 휴대폰에 "내 차례"와 패스 버튼', (await B.textContent('.mine')).includes('내 차례'));
  check('다른 사람 휴대폰에는 누가 말하는지 표시(패스 버튼 없음)', (await C.textContent('.sub')).includes('혼밥왕') && await C.locator('[data-act="tpass"]').count() === 0);
  await shot(tv, '05-tv-talk-speak');
  await shot(B, '05-phone-talk-speaker');
  await B.click('[data-act="tpass"]');
  await waitPhase('talk-card');
  check('휴대폰에서 패스 → 다시 말할 사람 고르기', await g(() => window.__solo.G.players.find((p) => p.name === '혼밥왕').pass) === 1 && await g(() => window.__solo.G.talk.speaker) === null);
  await tv.click('.tk-name:has-text("혼밥왕")');
  await waitPhase('talk-speak');
  await pWait(B, 'talk-speak');
  await B.waitForFunction(() => window.__play.S.q.isSpeaker);
  check('패스 카드는 휴대폰에서 한 번만 쓸 수 있다', await B.locator('[data-act="tpass"]').count() === 0);
  await tv.click('[data-act="talk-pass"]');
  await waitPhase('talk-card');
  check('TV의 패스 버튼은 언제나 된다', await g(() => window.__solo.G.players.find((p) => p.name === '혼밥왕').pass) === 2);
  await next(); // 랜덤 지목
  await waitPhase('talk-speak');
  const sp1 = await g(() => window.__solo.G.players.find((p) => p.id === window.__solo.G.talk.speaker).name);
  check('랜덤 지목 → 접속한 사람 중 한 명', NAMES.includes(sp1), sp1);
  await tv.click('[data-act="talk-unpick"]');
  await waitPhase('talk-card');
  await tv.click('.tk-name:has-text("불주먹")');
  await waitPhase('talk-speak');
  await next(); // 인정 투표 시작
  await waitPhase('talk-vote');
  await B.waitForSelector('[data-act="tvote"]');
  check('말한 사람은 투표 버튼이 없다', await A.locator('[data-act="tvote"]').count() === 0);
  check('다른 사람 휴대폰에 "인정!" 투표 버튼', await B.locator('[data-act="tvote"][data-v="y"]').count() === 1 && await E.locator('[data-act="tvote"]').count() === 2);
  check('TV에 기준 표시(관리자가 정한 2명 이상)', (await tv.textContent('.tk-need')).includes('2명 이상'));
  await shot(B, '05-phone-talk-vote');
  await B.click('[data-act="tvote"][data-v="y"]');
  await C.click('[data-act="tvote"][data-v="y"]');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.talk.votes).length === 2);
  check('투표하는 동안 TV에 인정 수가 올라간다', (await tv.textContent('.tk-yes b')).trim() === '2' && (await tv.textContent('.tk-prog')).replace(/\s/g, '').includes('2/4'));
  await shot(tv, '05-tv-talk-vote');
  await D.click('[data-act="tvote"][data-v="n"]');
  await E.click('[data-act="tvote"][data-v="n"]');
  await waitPhase('talk-result'); // 모두 투표하면 자동 마감
  check('모두 투표하면 자동으로 결과', true);
  check('인정 2명 ≥ 기준 2명 → "인정!" 도장', (await tv.textContent('.tk-stamp')).includes('인정') && (await tv.textContent('.tk-score b')).trim() === '2');
  check('토크 인정 결과로 스티커가 자동 지급되지 않는다', JSON.stringify(await stickers()) === JSON.stringify(before2));
  await pWait(B, 'talk-result');
  check('휴대폰에도 인정 수 결과', (await B.textContent('.count-line')).includes('2') && (await B.textContent('.stamp')).includes('인정'));
  await shot(tv, '05-tv-talk-result');
  await shot(B, '05-phone-talk-result');
  await tv.click('.tk-result .achip .adj.plus');
  check('결과 화면의 +1 로 말한 사람에게 스티커 지급', (await stickers())['불주먹'] === before2['불주먹'] + 1);
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('게임 화면에서 준 스티커로도 승진 연출(불주먹 2장 → 솔로 대리)', (await tv.textContent('#promo')).includes('불주먹') && await rankOf('불주먹') === '솔로 대리');
  await closePromo();
  await tv.click('[data-act="talk-again"]');
  await waitPhase('talk-card');
  check('같은 카드로 한 명 더', (await tv.textContent('.tk-card')).includes('커플 사이에 끼어서') && (await tv.textContent('.tk-name:has-text("불주먹")')).includes('1번 말함'));
  await tv.click('.tk-name:has-text("루돌프")');
  await waitPhase('talk-speak');
  await next();
  await waitPhase('talk-vote');
  await A.waitForSelector('[data-act="tvote"]');
  await A.click('[data-act="tvote"][data-v="y"]');
  await B.click('[data-act="tvote"][data-v="n"]');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.talk.votes).length === 2);
  await next(); // 다 안 눌렀어도 진행자가 마감
  await waitPhase('talk-result');
  check('진행자가 직접 마감 · 인정 1명 < 기준 2명 → "아쉽…"', (await tv.textContent('.tk-stamp')).includes('아쉽') && (await tv.textContent('.tk-score b')).trim() === '1');
  await next();
  await waitPhase('talk-deck');
  check('쓴 카드는 다시 뽑을 수 없다(남은 카드 9/10)', await tv.locator('button.deck-card').count() === 9 && await tv.locator('.deck-card.used').count() === 1 && (await tv.textContent('.q-count')).replace(/\s/g, '').includes('9/10'));
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');
  // 직급·인정 기준을 기본값으로 되돌린다 → 인정 기준은 과반
  await tv.click('[data-act="ed-open"]');
  await tv.click('[data-act="ed-tab"][data-v="rules"]');
  await tv.click('[data-act="ed-reset"]');
  await tv.click('[data-act="ed-close"]');
  check('기본값으로 되돌리기 → 직급 기준 3 / 6 / 10, 직급도 다시 계산', await g(() => window.__solo.ranks().map((r) => r.need).join('/')) === '0/3/6/10' && await rankOf('불주먹') === '솔로 인턴');
  await tv.click('[data-act="start-game"][data-v="talk"]');
  await waitPhase('talk-deck');
  check('토크를 다시 시작하면 하던 카드 더미가 이어진다', await tv.locator('.deck-card.used').count() === 1);
  await next(); // 아무거나 뽑기
  await waitPhase('talk-card');
  await tv.click('.tk-name:has-text("민지")');
  await waitPhase('talk-speak');
  await next();
  await waitPhase('talk-vote');
  check('기준이 과반이면 4명 중 3명', (await tv.textContent('.tk-need')).replace(/\s/g, '').includes('과반(3명)'));
  await A.waitForSelector('[data-act="tvote"]');
  await A.click('[data-act="tvote"][data-v="y"]');
  await B.click('[data-act="tvote"][data-v="y"]');
  await C.click('[data-act="tvote"][data-v="n"]');
  await E.click('[data-act="tvote"][data-v="n"]');
  await waitPhase('talk-result');
  check('과반 기준: 4명 중 2명 인정은 과반이 아니다 → "아쉽…"', (await tv.textContent('.tk-stamp')).includes('아쉽'));
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');

  // ───────── 6. ③ 솔로 밸런스 게임 ─────────
  step('6. ③ 솔로 밸런스 게임');
  const before3 = await stickers();
  await tv.click('[data-act="start-game"][data-v="bal"]');
  await waitPhase('bal-pick');
  await A.waitForSelector('[data-act="bpick"]');
  check('밸런스 문항 1/7(추가한 문항 포함)', (await tv.textContent('.q-no')).includes('1/7') && (await tv.textContent('.bal')).includes('커플 가득한 명동 크리스마스'));
  await shot(tv, '06-tv-bal-pick');
  for (const p of [A, B, C]) await p.click('[data-act="bpick"][data-v="a"]');
  for (const p of [D, E]) await p.click('[data-act="bpick"][data-v="b"]');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.bal.picks).length === 5);
  check('고르는 동안 TV에는 몇 명이 골랐는지만 보인다(표 수는 비공개)', (await tv.textContent('.q-count')).replace(/\s/g, '').includes('5/5') && await tv.locator('.bal-n').count() === 0);
  await C.click('[data-act="bpick"][data-v="b"]'); // 공개 전에는 바꿀 수 있다
  await tv.waitForFunction(() => Object.values(window.__solo.G.bal.picks).filter((v) => v === 'b').length === 3);
  await shot(A, '06-phone-bal-pick');
  await next();
  await waitPhase('bal-show');
  const nA = (await tv.textContent('.bal-card.a .bal-n')).trim();
  const nB = (await tv.textContent('.bal-card.b .bal-n')).trim();
  check('결과 공개: 문항별 표 수(A 2표 · B 3표)', nA === '2표' && nB === '3표', `${nA} / ${nB}`);
  check('누가 골랐는지는 버튼을 눌러야 보인다', await tv.locator('.bal-who .achip').count() === 0);
  await pWait(A, 'bal-show');
  check('휴대폰에도 표 수와 내 선택', (await A.textContent('.bar.a')).includes('2') && (await A.textContent('.bar.a')).includes('내 선택'));
  await shot(tv, '06-tv-bal-show');
  await tv.keyboard.press('Enter');
  await tv.waitForSelector('.bal-who .achip');
  check('이름 보기 → 고른 사람 이름과 −1 / +1 버튼', await tv.locator('.bal-card.a .achip').count() === 2 && await tv.locator('.bal-card.b .achip').count() === 3 && await tv.locator('.bal-who .adj.plus').count() === 5);
  await shot(tv, '06-tv-bal-names');
  await shot(A, '06-phone-bal-show');
  await next();
  await waitPhase('bal-best');
  await A.waitForSelector('[data-act="bbest"]');
  const candA = await A.locator('.names .choice').allTextContents();
  check('베스트 답변 투표: 자기 자신은 후보에 없다', candA.length === 4 && !candA.some((t) => t.includes('불주먹')), candA.join(' | '));
  const myId = await A.evaluate(() => window.__play.S.you.id);
  await A.evaluate((id) => window.__play.send({ t: 'bbest', id }), myId);
  await sleep(500);
  check('자기 자신에게 보낸 표는 TV가 받지 않는다', await g((id) => window.__solo.G.bal.best[id] === undefined, myId));
  await shot(A, '06-phone-bal-best');
  const vote = (page, name) => page.click(`.names .choice:has-text("${name}")`);
  await vote(A, '혼밥왕');
  await vote(B, '불주먹');
  await vote(C, '불주먹');
  await vote(D, '불주먹');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.bal.best).length === 4);
  check('투표하는 동안 TV에는 투표한 인원만 보인다(4/5명)', (await tv.textContent('.q-count')).replace(/\s/g, '').includes('4/5'));
  await shot(tv, '06-tv-bal-best');
  await vote(E, '혼밥왕');
  await waitPhase('bal-bestres');
  const rows = await tv.locator('.best-row').evaluateAll((els) => els.map((e) => `${e.querySelector('.achip b').textContent}:${parseInt(e.querySelector('.sum-bar b').textContent, 10)}${e.classList.contains('win') ? '*' : ''}`));
  check('득표 결과: 불주먹 3표(1등) · 혼밥왕 2표', rows[0] === '불주먹:3*' && rows[1] === '혼밥왕:2', rows.join());
  check('베스트 답변 득표로 스티커가 자동 지급되지 않는다', JSON.stringify(await stickers()) === JSON.stringify(before3));
  await pWait(A, 'bal-bestres');
  check('1등 휴대폰에 "내가 베스트 답변"', (await A.textContent('.mine')).includes('베스트'));
  await tv.click('.best-row.win .achip .adj.plus');
  check('득표 결과 화면의 +1 로 1등에게 스티커 지급', (await stickers())['불주먹'] === before3['불주먹'] + 1);
  await shot(tv, '06-tv-bal-bestres');
  await shot(A, '06-phone-bal-bestres');
  await next();
  await waitPhase('bal-pick');
  check('다음 문항(2/7), 고른 답은 비워진다', (await tv.textContent('.q-no')).includes('2/7') && await g(() => Object.keys(window.__solo.G.bal.picks).length) === 0);
  // 동점
  await A.waitForFunction(() => window.__play.S.q.n === 2);
  for (const p of [A, B, C]) await p.click('[data-act="bpick"][data-v="a"]');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.bal.picks).length === 3);
  await next();
  await waitPhase('bal-show');
  await next();
  await waitPhase('bal-best');
  await A.waitForSelector('[data-act="bbest"]');
  await vote(A, '혼밥왕');
  await vote(B, '불주먹');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.bal.best).length === 2);
  await next(); // 진행자가 마감
  await waitPhase('bal-bestres');
  check('동점이면 동점자 모두 1등 표시', await tv.locator('.best-row.win').count() === 2);
  await next();
  await waitPhase('bal-pick');
  await A.waitForFunction(() => window.__play.S.q.n === 3);
  await A.click('[data-act="bpick"][data-v="b"]');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.bal.picks).length === 1);
  await next();
  await waitPhase('bal-show');
  await tv.click('[data-act="bal-skip"]');
  await waitPhase('bal-pick');
  check('투표 없이 다음 문항으로 넘어갈 수 있다(4/7)', (await tv.textContent('.q-no')).includes('4/7'));
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');
  check('로비의 게임 버튼에 진행 상황 표시', (await tv.textContent('[data-act="start-game"][data-v="bal"]')).replace(/\s/g, '').includes('3/7'));
  await tv.click('[data-act="start-game"][data-v="bal"]');
  await waitPhase('bal-pick');
  check('밸런스를 다시 시작하면 하던 문항부터 이어진다(4/7)', (await tv.textContent('.q-no')).includes('4/7'));
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');

  // ───────── 7. 승진 여러 단계 ─────────
  step('7. 승진: 대리 → 부장 → 명예회장');
  const logBefore = await promoCount();
  // 불주먹은 밸런스 득표 화면의 +1 로 이미 3장이 됐다(기준 3 / 6 / 10)
  const myPromos = () => g(() => window.__solo.promoLog.filter((x) => x.name === '불주먹').map((x) => x.to));
  check('3장 → 💼 솔로 대리', (await stickers())['불주먹'] === 3 && await rankOf('불주먹') === '솔로 대리' && (await myPromos()).pop() === '솔로 대리');
  for (let i = 3; i < 6; i++) await boardBtn('불주먹', 'plus').click();
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('6장 → 🎩 솔로 부장', (await tv.textContent('#promo .promo-to')).includes('솔로 부장') && await rankOf('불주먹') === '솔로 부장');
  await closePromo();
  for (let i = 6; i < 10; i++) await boardBtn('불주먹', 'plus').click();
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('10장 → 👑 솔로 명예회장', (await tv.textContent('#promo .promo-to')).includes('솔로 명예회장') && await rankOf('불주먹') === '솔로 명예회장');
  await shot(tv, '07-tv-promo-top');
  await closePromo();
  check('승진은 직급이 오를 때마다 한 번씩', await promoCount() === logBefore + 2 && (await myPromos()).slice(-2).join() === '솔로 부장,솔로 명예회장');
  // 두 명이 거의 동시에 승진하면 한 화면에 같이 보여 준다
  await g(() => { for (const n of ['혼밥왕', '민지']) { const p = window.__solo.G.players.find((x) => x.name === n); while (p.stickers < 3) window.__solo.adjust(p.id, 1); } });
  await tv.waitForSelector('#promo .promo-box.many', { timeout: 5000 });
  check('여러 명이 함께 승진하면 한 화면에 함께 축하', await tv.locator('#promo .promo-row').count() === 2);
  await shot(tv, '07-tv-promo-many');
  await closePromo();
  await A.waitForFunction(() => window.__play.S.you.rank === 3);
  await A.click('#promo').catch(() => {});
  check('휴대폰 직급 카드: 솔로 명예회장 · 10장', (await A.textContent('.rank-title')).includes('명예회장') && (await A.textContent('.rank-stk')).includes('10'));
  await shot(tv, '07-tv-lobby-ranks');
  await shot(A, '07-phone-lobby-top');

  // ───────── 8. 재접속 ─────────
  step('8. 새로고침 · 재접속');
  const beforeReload = await stickers();
  await C.reload();
  await C.waitForSelector('.rank-card', { timeout: 30000 });
  check('휴대폰을 새로고침해도 이름을 다시 묻지 않고 스티커가 그대로', (await C.textContent('.rank-name')).includes('루돌프') && (await C.textContent('.rank-stk')).includes(String(beforeReload['루돌프'])));
  await tv.reload();
  await tv.waitForFunction(() => window.__solo && window.__solo.G.players.filter((p) => p.connected).length === 5, null, { timeout: 60000 });
  check('TV를 새로고침해도 참가자·스티커·방 코드가 그대로이고 휴대폰이 다시 붙는다', JSON.stringify(await stickers()) === JSON.stringify(beforeReload) && await g(() => window.__solo.G.code) === code);
  check('TV를 새로고침해도 고친 문항이 남아 있다', await g(() => window.__solo.itemsOf('check').length) === 12);

  // ───────── 9. 시상식 ─────────
  step('9. 시상식');
  await tv.click('[data-act="start-game"][data-v="award"]');
  await waitPhase('award-ready');
  check('시상식 버튼 → 발표 전 화면(1등은 아직 안 보인다)', (await tv.textContent('#dynView')).includes('시상식') && await tv.locator('.award-name').count() === 0);
  await shot(tv, '09-tv-award-ready');
  await next();
  await waitPhase('award-drum');
  check('발표하기 → 드럼롤', (await tv.textContent('.drum-text')).includes('두구두구') && await tv.locator('.award-name').count() === 0);
  await pWait(B, 'award-drum');
  await shot(tv, '09-tv-award-drum');
  await waitPhase('award-show');
  await sleep(900);
  check('드럼롤 뒤 스티커 1등 한 명을 크게 공개', (await tv.textContent('.award-name')).trim() === '불주먹' && (await tv.textContent('.award-label')).includes('1등') && (await tv.textContent('.award-sub')).includes('10'));
  const big = await tv.evaluate(() => document.querySelector('.award-name').getBoundingClientRect().height / innerHeight);
  check('1등 이름이 화면에 크게 나온다', big > 0.12, `화면 높이의 ${(big * 100).toFixed(0)}%`);
  await pWait(A, 'award-show');
  check('1등 휴대폰에 축하, 다른 휴대폰에 1등 이름', (await A.textContent('#app')).includes('내가 1등') && (await B.textContent('.winner')).includes('불주먹') && !(await B.textContent('#app')).includes('내가 1등'));
  await shot(tv, '09-tv-award-show');
  await shot(A, '09-phone-award-winner');
  await next();
  await waitPhase('lobby');
  // 동점
  for (let i = (await stickers())['혼밥왕']; i < 10; i++) await boardBtn('혼밥왕', 'plus').click();
  await sleep(900);
  await closePromo();
  await sleep(300);
  await closePromo();
  await tv.click('[data-act="start-game"][data-v="award"]');
  await waitPhase('award-ready');
  const awardBtn = await surveyBtn();
  check('시상식 화면에서도 설문 버튼이 맨 오른쪽 위에 보인다', btnOk(awardBtn), JSON.stringify(awardBtn));
  await next();
  await waitPhase('award-drum');
  await tv.click('#surveyBtn'); // 드럼롤 도중 설문 창을 띄운다
  await tv.waitForSelector('#survey:not([hidden])');
  await waitPhase('award-show');
  check('설문 창이 떠 있어도 드럼롤 타이머가 흘러 1등이 발표된다', await surveyOpen() && await tv.locator('.award-name').count() === 1);
  await tv.keyboard.press('Escape');
  check('설문 창을 닫으면 발표 화면이 그대로 보인다', !(await surveyOpen()) && await g(() => window.__solo.G.phase) === 'award-show');
  await sleep(900);
  const tie = await tv.textContent('.award-name');
  check('동점이면 동점자 모두 공개(공동 1등)', tie.includes('불주먹') && tie.includes('혼밥왕') && (await tv.textContent('.award-label')).includes('공동 1등'), tie);
  await shot(tv, '09-tv-award-tie');
  await next();
  await waitPhase('lobby');

  // ───────── 10. 참가자 전체 리셋 ─────────
  step('10. 참가자 전체 리셋');
  // 산타는 리셋 순간에 휴대폰이 꺼져 있었다고 치자
  const eState = await phones[4].ctx.storageState();
  await E.close();
  await tv.waitForFunction(() => window.__solo.G.players.filter((p) => p.connected).length === 4, null, { timeout: 30000 });
  const epoch = await g(() => window.__solo.G.epoch);
  await tv.click('[data-act="reset"]');
  await tv.waitForSelector('#confirm:not([hidden])');
  check('리셋 전에 확인 창이 뜬다', (await tv.textContent('#confirm')).includes('5명'));
  await shot(tv, '10-tv-reset-confirm');
  await tv.click('[data-act="cf-no"]');
  check('취소하면 그대로', await g(() => window.__solo.G.players.length) === 5);
  await tv.click('[data-act="reset"]');
  await tv.click('[data-act="cf-yes"]');
  await tv.waitForFunction(() => window.__solo.G.players.length === 0);
  check('리셋 → 참가자·스티커·게임 기록이 모두 지워진다', await g(() => !window.__solo.G.check && !window.__solo.G.talk && !window.__solo.G.bal && window.__solo.G.phase === 'lobby') && await tv.locator('#boardList li[data-pid]').count() === 0);
  check('방 코드와 고친 문항은 그대로', await g(() => window.__solo.G.code) === code && await g(() => window.__solo.itemsOf('check').length) === 12 && await g(() => window.__solo.G.epoch) !== epoch);
  await A.waitForSelector('#nameForm', { timeout: 20000 });
  await A.waitForSelector('.reset-note');
  check('휴대폰은 첫 화면(이름 입력)으로 돌아가고 안내가 뜬다', (await A.textContent('.reset-note')).includes('새로 시작') && await A.inputValue('#nameInput') === '');
  await shot(A, '10-phone-after-reset');
  await A.fill('#nameInput', '불주먹');
  await A.click('#nameForm button');
  await A.waitForSelector('.rank-card', { timeout: 30000 });
  check('리셋 후 같은 이름으로 들어와도 스티커 0장 · 솔로 인턴부터', (await A.textContent('.rank-title')).includes('솔로 인턴') && (await stickers())['불주먹'] === 0);
  // 꺼져 있던 휴대폰이 예전 기록으로 다시 붙으려 하면 첫 화면으로 보낸다
  const lateCtx = await T.browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', storageState: eState });
  const late = await lateCtx.newPage();
  await late.goto(`${BASE}/play.html?room=${code}`);
  await late.waitForSelector('.reset-note', { timeout: 30000 });
  check('리셋 때 꺼져 있던 휴대폰도 다시 켜면 첫 화면에서 새로 입장', await late.locator('#nameForm').count() === 1 && await g(() => window.__solo.G.players.length) === 1);
  await lateCtx.close();
  await shot(tv, '10-tv-after-reset');

  // 화면이 깨지지 않았는지(가로 스크롤)
  const of = await overflow(A, '#app > *');
  check('휴대폰 화면에 가로 넘침 없음', of.length === 0, of.join('; '));

  await T.finish();
} catch (e) {
  await T.finish(e);
}

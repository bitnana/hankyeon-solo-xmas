// 8명 기준 화면 점검: TV(가로) 3가지 크기, 휴대폰(세로) 2가지 크기에서
// 이름·문항이 가장 길 때도 글자나 버튼이 칸 밖으로 나가거나 잘리지 않는지 본다.
import { setup, sleep, join } from './lib.mjs';

const T = await setup({ port: 8793, shots: 'docs/shots', base: process.env.BASE_URL });
const { check, step, shot, BASE } = T;
const NAMES = ['가정동불주먹임', '케이크혼자다먹음', '루돌프', '크리스마스솔로왕', 'Kim', '솔로13년차부장', '민지', '산타할아버지친구'];
const TV_SIZES = [[1920, 1080], [1366, 768], [1280, 800]];
const PHONE_SIZES = [[390, 844], [360, 640]];
const LONG = {
  check: '혼자 새벽 첫차 타고 정동진 해돋이 보고 당일로 돌아옴', // 30자
  talk: '지금까지 혼자 보낸 기념일 중에서 가장 화려했던 날과 가장 초라했던 날을 하나씩 솔직하게 말해 보기', // 60자 안쪽
  bal: '연말 회식 자리에서 갑자기 받은 질문: 십 년째 솔로인 이유를 삼 분 동안 진지하게 발표하기 vs 전 애인 결혼식에서 축가를 끝까지 혼자 부르고 박수받기',
};

/** TV 화면: 칸 밖으로 나간 것, 잘린 글자, 겹친 것을 찾는다. */
function tvProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const W = innerWidth;
    const H = innerHeight;
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const name = (el) => (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : el.id ? '#' + el.id : el.tagName.toLowerCase()) + (el.textContent ? `"${el.textContent.trim().slice(0, 12)}"` : '');
    const root = document.documentElement;
    if (root.scrollWidth > W + 1 || root.scrollHeight > H + 1) out.push(`화면 스크롤 ${root.scrollWidth}x${root.scrollHeight}`);
    const within = (el, box, why) => {
      const r = el.getBoundingClientRect();
      if (r.left < box.left - 1.5 || r.right > box.right + 1.5 || r.top < box.top - 1.5 || r.bottom > box.bottom + 1.5) out.push(`${why}: ${name(el)}`);
    };
    // 1) 화면 안에 있어야 하는 것
    const screen = { left: 0, top: 0, right: W, bottom: H };
    for (const el of document.querySelectorAll('#topbar > *:not(#sky), #side, #controls .btn, .promo-box, .cf-box, .ed-box, .sv-box, .nx-box')) if (vis(el)) within(el, screen, '화면 밖');
    const nxBox = document.querySelector('.nx-box');
    if (nxBox && vis(nxBox) && nxBox.scrollHeight > nxBox.clientHeight + 1) out.push(`2차 안내 창 안에 스크롤 ${nxBox.scrollHeight}>${nxBox.clientHeight}`);
    // 2) 본문 칸(#main) 안에 있어야 하는 것
    const view = document.querySelector('#lobbyView:not([hidden]), #dynView:not([hidden])');
    const main = document.querySelector('#main').getBoundingClientRect();
    if (view) for (const el of view.querySelectorAll('.q-head > *, .view-btns > *, .foot-hint, .achip, .chip, .btn, .deck-card, .bal-card, .vs, .bal-mini > *, .tk-card, .tk-panel > *, .chk-card, .collect > *, .sum-row, .best-row, .best-wait, .end-card > *, .end-list > *, .award > *:not(.award-rays), .award-rest span, .lobby-left, .lobby-right > *, .btn-game')) if (vis(el)) within(el, main, '본문 칸 밖');
    // 3) 부모 칸 안에 있어야 하는 것
    const pairs = [
      ['#boardList li', '#boardList'], ['#boardList li > *:not(.bd-kick):not(.bd-gain)', '#boardList li'], ['#side > *', '#side'],
      ['.bal-card > *:not(.bal-tag)', '.bal-card'], ['.bal-who .achip', '.bal-card'], ['.chk-card > *', '.chk-card'], ['.chk-names > *', '.chk-card'],
      ['.tk-card p', '.tk-card'], ['.tk-panel *', '.tk-panel'], ['.sum-row > *', '.sum-row'], ['.best-row > *', '.best-row'], ['.best-wait > *', '.best-wait'], ['.best-wait .chip', '.best-wait'],
      ['.collect-items li', '.collect-items'], ['.collect-who .chip', '.collect-side'], ['.deck-card > *', '.deck-card'],
      ['.promo-box > *', '.promo-box'], ['.promo-row > *', '.promo-box'], ['.btn-game > *', '.btn-game'], ['.bg-text > *', '.btn-game'],
      ['.lobby-left > *', '.lobby-left'], ['.ed-box > *', '.ed-box'], ['.sv-box > *', '.sv-box'], ['.achip > *', '.achip'], ['.rule-row > *', '.rule-group'],
      ['.tk-queue > *', '.tk-panel'], ['#scoreGuide > *', '#side'], ['.nx-body > *', '.nx-box'], ['.nx-list li > *', '.nx-list'], ['.nx-actions .btn', '.nx-box'], ['.nx-col > *', '.nx-col'], ['.nx-head > *', '.nx-col'], ['.nx-col .chip', '.nx-col'],
    ];
    for (const [c, p] of pairs) for (const el of document.querySelectorAll(c)) {
      const box = el.closest(p);
      if (!box || !vis(el) || !vis(box)) continue;
      if (c === '.promo-box > *' && el.classList.contains('promo-medal')) continue; // 메달은 일부러 상자 위로 올라와 있다
      within(el, box.getBoundingClientRect(), `${p} 밖`);
    }
    // 4) 말줄임(…)으로 잘리면 안 되는 글자
    for (const el of document.querySelectorAll('.bd-name, .bd-rank, .bg-text b, .q-title, .bal-mini span, .achip b, .tk-name')) if (vis(el) && el.scrollWidth > el.clientWidth + 1) out.push(`잘린 글자: ${name(el)}`);
    // 5) 겹치면 안 되는 것
    const hit = (a, b) => { const x = a.getBoundingClientRect(); const y = b.getBoundingClientRect(); return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; };
    const groups = [['#topbar > *:not(#sky)', '#topbar > *:not(#sky)'], ['.sv-box > *', '.sv-box > *'], ['.nx-body > *', '.nx-body > *'], ['.nx-head > *', '.nx-head > *'], ['.nx-col .chip', '.nx-col .chip'], ['.nx-box > .sv-x', '.nx-body > *'], ['#boardList li', '#rankKey, #controls'], ['.award > *:not(.award-rays), .award-rest span', '#controls'], ['.view-btns > *', '.view-btns > *'], ['.q-head > *', '.q-head > *'], ['.tk-row > *, .tk-result > .achip', '.tk-row > *, .tk-result > .achip'], ['.chk-card > *', '.chk-card > *'], ['.bal-card > *:not(.bal-tag)', '.bal-tag']];
    for (const [a, b] of groups) for (const x of document.querySelectorAll(a)) for (const y of document.querySelectorAll(b)) {
      if (x === y || x.contains(y) || y.contains(x) || !vis(x) || !vis(y)) continue;
      if (hit(x, y)) out.push(`겹침: ${name(x)} × ${name(y)}`);
    }
    return [...new Set(out)];
  });
}

/** 휴대폰 화면: 가로로 넘치거나 잘린 것을 찾는다. */
function phoneProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const W = innerWidth;
    if (document.documentElement.scrollWidth > W + 1) out.push(`가로 스크롤 ${document.documentElement.scrollWidth}>${W}`);
    for (const el of document.querySelectorAll('#app *, #top *, #promo .promo-box')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.closest('svg')) continue;
      if (r.left < -1 || r.right > W + 1) out.push(`가로 밖: ${el.className || el.tagName} "${(el.textContent || '').trim().slice(0, 10)}"`);
    }
    // 2차 참여 투표 화면은 한 화면에 다 들어와야 한다(버튼을 찾으려고 내리지 않게)
    if (document.querySelector('.next2') && document.documentElement.scrollHeight > innerHeight + 1) out.push(`2차 투표 화면 세로 스크롤 ${document.documentElement.scrollHeight}>${innerHeight}`);
    for (const el of document.querySelectorAll('#topName, .choice, .chk-item span, .bar-text, .card-text, .rank-name')) if (el.scrollWidth > el.clientWidth + 1 && el.id !== 'topName') out.push(`잘린 글자: ${el.className} "${el.textContent.trim().slice(0, 10)}"`);
    return [...new Set(out)];
  });
}

try {
  const host = await T.newHost();
  const tv = host.page;
  await tv.goto(BASE + '/host.html?new=1');
  await tv.waitForFunction(() => window.__solo && document.querySelector('#code').textContent !== '----');
  const code = await tv.evaluate(() => window.__solo.G.code);
  const g = (fn, arg) => tv.evaluate(fn, arg);
  const waitPhase = (ph) => tv.waitForFunction((x) => window.__solo.G.phase === x, ph, { timeout: 15000 });
  const next = async () => { await sleep(420); await tv.keyboard.press('Space'); await sleep(200); };

  step('8명 입장');
  const phones = [];
  for (const n of NAMES) { const p = await T.newPhone(n); await join(p.page, BASE, code, n); phones.push(p.page); }
  await tv.waitForFunction(() => window.__solo.G.players.filter((p) => p.connected).length === 8);
  check('8명 접속(최대 인원)', true);
  const ninth = await T.newPhone('아홉째');
  await ninth.page.goto(`${BASE}/play.html?room=${code}`);
  await ninth.page.fill('#nameInput', '아홉째');
  await ninth.page.click('#nameForm button');
  await ninth.page.waitForSelector('.err', { timeout: 20000 });
  check('9번째 사람은 "꽉 찼어요" 안내', (await ninth.page.textContent('.err')).includes('꽉 찼'));
  await ninth.ctx.close();

  // 가장 긴 문항을 하나씩 넣는다
  await tv.click('[data-act="ed-open"]');
  for (const [tab, extra] of [['check', LONG.check], ['talk', LONG.talk], ['bal', LONG.bal]]) {
    if (tab !== 'check') await tv.click(`[data-act="ed-tab"][data-v="${tab}"]`);
    await tv.fill('#edText', (await tv.inputValue('#edText')) + '\n' + extra);
    await tv.click('[data-act="ed-save"]');
  }
  check('가장 긴 문항(체크 30자 · 토크 60자 · 밸런스 한쪽 30자 + 상황 설명)이 저장된다', await g(() => [window.__solo.itemsOf('check').length, window.__solo.itemsOf('talk').length, window.__solo.itemsOf('bal').length].join()) === '13,10,7');

  /** 지금 화면을 TV 크기 3가지 + 휴대폰 크기 2가지로 점검한다. */
  async function scene(label, file, { phone = phones[0], phoneFile = null, tvOnly = false } = {}) {
    for (const [w, h] of TV_SIZES) {
      await tv.setViewportSize({ width: w, height: h });
      await sleep(250);
      const bad = await tvProblems(tv);
      check(`TV ${w}×${h} · ${label}`, bad.length === 0, bad.slice(0, 4).join(' / '));
    }
    await tv.setViewportSize({ width: 1920, height: 1080 });
    if (file) await shot(tv, file);
    if (tvOnly) return;
    for (const [w, h] of PHONE_SIZES) {
      await phone.setViewportSize({ width: w, height: h });
      await sleep(200);
      const bad = await phoneProblems(phone);
      check(`휴대폰 ${w}×${h} · ${label}`, bad.length === 0, bad.slice(0, 4).join(' / '));
    }
    await phone.setViewportSize({ width: 390, height: 844 });
    if (phoneFile) await shot(phone, phoneFile);
  }

  step('로비 · 편집 창');
  await scene('문항 편집 창', '8p-tv-editor', { tvOnly: true });
  await tv.click('[data-act="ed-tab"][data-v="rules"]');
  await scene('직급·투표 기준 편집', null, { tvOnly: true });
  await tv.click('[data-act="ed-close"]');
  await scene('로비(8명)', '8p-tv-lobby', { phoneFile: '8p-phone-lobby' });
  await tv.click('#surveyBtn');
  await tv.waitForSelector('#survey:not([hidden])');
  await scene('설문 QR 창', '8p-tv-survey', { tvOnly: true });
  await tv.keyboard.press('Escape');

  step('next? · 2차 안내 창과 2차 참여 투표');
  await tv.click('#nextBtn');
  await tv.waitForSelector('#next2:not([hidden])');
  await scene('2차 안내 창', '8p-tv-next-info', { tvOnly: true });
  await tv.click('[data-act="next-vote"]');
  await phones[0].waitForSelector('.next2');
  await scene('2차 투표 중(위쪽 버튼에 "투표 중 0/8")', null, { phoneFile: '8p-phone-next-vote' });
  await tv.click('[data-act="next-view"]');
  await scene('투표 결과: 8명 모두 미응답', null, { tvOnly: true });
  for (const p of phones) { await p.waitForSelector('.next2'); await p.click('.next-choice.yes'); }
  await tv.waitForFunction(() => Object.values(window.__solo.G.next.votes).filter((v) => v === 'yes').length === 8);
  await scene('투표 결과: 8명 모두 참여(한 칸에 긴 이름 8개)', '8p-tv-next-result-8', { phoneFile: '8p-phone-next-voted' });
  for (const p of phones.slice(0, 3)) await p.click('.next-choice.no');
  await tv.waitForFunction(() => Object.values(window.__solo.G.next.votes).filter((v) => v === 'no').length === 3);
  await scene('투표 결과: 참여 5 · 불참 3', '8p-tv-next-result');
  await tv.click('[data-act="next-vote"]');
  await tv.keyboard.press('Escape');
  await phones[0].waitForSelector('.rank-card');

  step('① 혼자 어디까지 해봤어?');
  await tv.click('[data-act="start-game"][data-v="check"]');
  await waitPhase('chk-collect');
  await phones[0].waitForSelector('.chk-item');
  await scene('체크하는 화면', null, { phoneFile: '8p-phone-check' });
  for (const p of phones) {
    for (let i = 0; i < 13; i++) await p.click(`.chk-item[data-i="${i}"]`);
    await p.click('[data-act="chk-send"]');
  }
  await tv.waitForFunction(() => Object.keys(window.__solo.G.check.answers).length === 8);
  await scene('8명 제출', '8p-tv-check-collect');
  await next();
  await waitPhase('chk-reveal');
  await tv.keyboard.press('Enter');
  await tv.waitForFunction(() => document.querySelectorAll('.chk-names .achip').length === 8);
  await scene('문항 공개 · 이름 8명', '8p-tv-check-names', { phoneFile: '8p-phone-check-reveal' });
  await g(() => { window.__solo.G.check.idx = 12; window.__solo.G.check.named[12] = true; window.__solo.sync(); });
  await scene('가장 긴 문항(30자) · 이름 8명', '8p-tv-check-long', { phoneFile: '8p-phone-check-long' });
  await next();
  await waitPhase('chk-sum');
  await scene('혼자력 순위 8명', '8p-tv-check-sum');

  step('승진 연출(8명 동시)');
  await g(() => { for (const p of window.__solo.G.players) for (let i = 0; i < 2; i++) window.__solo.adjust(p.id, 10); });
  await tv.waitForSelector('#promo .promo-box.many', { timeout: 5000 });
  await phones[0].waitForSelector('#promo:not([hidden])');
  await scene('8명이 한꺼번에 승진', '8p-tv-promo-all', { phoneFile: '8p-phone-promo' });
  await tv.keyboard.press('Escape');
  await phones[0].click('#promo');
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');

  step('② 솔로력 뽐내는 토크');
  await tv.click('[data-act="start-game"][data-v="talk"]');
  await waitPhase('talk-deck');
  await scene('카드 더미(10장)', '8p-tv-talk-deck');
  await tv.click('.deck-card[data-i="9"]');
  await waitPhase('talk-card');
  await scene('가장 긴 토크 카드 · 지원자 없음', '8p-tv-talk-card-empty', { phoneFile: '8p-phone-talk-card' });
  await tv.click('[data-act="talk-manual"]');
  await scene('직접 지정 목록(8명)', '8p-tv-talk-manual', { tvOnly: true });
  await tv.click('[data-act="talk-manual"]');
  for (const p of phones) { await p.waitForSelector('[data-act="tvol"][data-on="1"]'); await p.click('[data-act="tvol"][data-on="1"]'); }
  await tv.waitForFunction(() => document.querySelectorAll('.tk-names .tk-name').length === 8);
  await scene('가장 긴 토크 카드 · 지원자 8명', '8p-tv-talk-card', { phone: phones[7], phoneFile: '8p-phone-talk-volunteered' });
  await tv.click('[data-act="talk-manual"]');
  await scene('지원자 8명 + 직접 지정 펼침', null, { tvOnly: true });
  await tv.click('[data-act="talk-manual"]');
  await tv.click(`.tk-names .tk-name:has-text("${NAMES[1]}")`);
  await waitPhase('talk-speak');
  await scene('이야기하는 중 · 다음 지원자 7명', '8p-tv-talk-speak', { phone: phones[1], phoneFile: '8p-phone-talk-speaker' });
  await scene('이야기하는 중(듣는 사람 휴대폰)', null, { phone: phones[0], phoneFile: '8p-phone-talk-listening' });
  await next();
  await waitPhase('talk-vote');
  await phones[0].waitForSelector('[data-act="tvote"]');
  for (const [i, p] of phones.entries()) if (i !== 1 && i < 6) await p.click('[data-act="tvote"][data-v="y"]');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.talk.votes).length === 5);
  await scene('인정 투표 중', '8p-tv-talk-vote', { phoneFile: '8p-phone-talk-vote' });
  for (const p of phones.slice(6)) await p.click('[data-act="tvote"][data-v="n"]');
  await waitPhase('talk-result');
  await scene('인정 결과', '8p-tv-talk-result', { phoneFile: '8p-phone-talk-result' });
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');

  step('③ 솔로 밸런스 게임');
  await tv.click('[data-act="start-game"][data-v="bal"]');
  await waitPhase('bal-pick');
  await g(() => { window.__solo.G.bal.idx = 6; window.__solo.sync(); });
  await phones[0].waitForFunction(() => window.__play.S.q.n === 7);
  await scene('가장 긴 밸런스 문항', '8p-tv-bal-long', { phoneFile: '8p-phone-bal-long' });
  for (const p of phones) await p.click('[data-act="bpick"][data-v="a"]');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.bal.picks).length === 8);
  await next();
  await waitPhase('bal-show');
  await tv.keyboard.press('Enter');
  await tv.waitForFunction(() => document.querySelectorAll('.bal-who .achip').length === 8);
  await scene('한쪽에 8명 몰림 · 이름 공개', '8p-tv-bal-names-8', { phoneFile: '8p-phone-bal-show' });
  await next();
  await waitPhase('bal-best');
  await phones[0].waitForSelector('[data-act="bbest"]');
  await scene('베스트 답변 투표(후보 7명)', '8p-tv-bal-best', { phoneFile: '8p-phone-bal-best' });
  for (const [i, p] of phones.entries()) await p.click(`.names .choice >> nth=${i % 3}`);
  await waitPhase('bal-bestres');
  await scene('베스트 답변 득표 결과(8명)', '8p-tv-bal-bestres', { phoneFile: '8p-phone-bal-bestres' });
  await next();
  await waitPhase('bal-sum');
  await scene('밸런스 마무리', '8p-tv-bal-sum');
  await next();
  await waitPhase('lobby');
  await tv.click('[data-act="start-game"][data-v="bal"]');
  await waitPhase('bal-pick');
  await phones[0].waitForFunction(() => window.__play.S.q.n === 1);
  for (const [i, p] of phones.entries()) await p.click(`[data-act="bpick"][data-v="${i < 5 ? 'a' : 'b'}"]`);
  await tv.waitForFunction(() => Object.keys(window.__solo.G.bal.picks).length === 8);
  await scene('밸런스 고르는 중', '8p-tv-bal-pick', { phoneFile: '8p-phone-bal-pick' });
  await next();
  await waitPhase('bal-show');
  await tv.keyboard.press('Enter');
  await tv.waitForFunction(() => document.querySelectorAll('.bal-who .achip').length === 8);
  await scene('5 대 3 · 이름 공개', '8p-tv-bal-names');
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');

  step('시상식');
  await tv.click('[data-act="start-game"][data-v="award"]');
  await waitPhase('award-ready');
  await scene('시상식 시작 전', '8p-tv-award-ready', { phoneFile: '8p-phone-award-ready' });
  await next();
  await waitPhase('award-show');
  await sleep(900);
  await scene('8명 모두 동점(공동 1등)', '8p-tv-award-tie8', { phoneFile: '8p-phone-award-tie8' });
  await next();
  await waitPhase('lobby');
  await g(() => { const p = window.__solo.G.players[3]; for (let i = 0; i < 6; i++) window.__solo.adjust(p.id, 15); });
  await sleep(1000);
  await tv.keyboard.press('Escape');
  await sleep(300);
  await tv.keyboard.press('Escape');
  await phones[3].click('#promo').catch(() => {});
  await scene('점수가 쌓인 로비(110점 · 명예회장)', '8p-tv-lobby-ranks', { phone: phones[3], phoneFile: '8p-phone-lobby-top' });
  await tv.click('[data-act="start-game"][data-v="award"]');
  await waitPhase('award-ready');
  await next();
  await waitPhase('award-show');
  await sleep(900);
  await scene('1등 한 명(이름 8자)', '8p-tv-award-show', { phone: phones[3], phoneFile: '8p-phone-award-winner' });
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');
  await tv.click('[data-act="reset"]');
  await scene('리셋 확인 창', null, { tvOnly: true });

  await T.finish();
} catch (e) {
  await T.finish(e);
}

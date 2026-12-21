// 솔로 크리스마스 기능 테스트: TV 1대 + 휴대폰 5대(실제 PeerJS 연결)
// 입장 → 관리자 편집 → 솔로력 점수(+5/+10/+15/−5)·승진 → ①②(지원자 토크)③ → 재접속 → 시상식 → 전체 리셋 → 예전(v1) 저장값 이어받기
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
  const scores = () => g(() => Object.fromEntries(window.__solo.G.players.map((p) => [p.name, p.score])));
  const rankOf = (name) => g((n) => { const p = window.__solo.G.players.find((x) => x.name === n); return window.__solo.ranks()[p.rank].title; }, name);
  const waitPhase = (ph) => tv.waitForFunction((x) => window.__solo.G.phase === x, ph, { timeout: 15000 });
  const closePromo = async () => { if (await tv.locator('#promo:not([hidden])').count()) await tv.keyboard.press('Escape'); };
  const next = async () => { await closePromo(); await sleep(420); await tv.keyboard.press('Space'); await sleep(200); };
  /** 순위판에서 그 사람의 점수 버튼(d: −5 / 5 / 10 / 15) */
  const boardBtn = (name, d) => tv.locator(`#boardList li:has(.bd-name:text-is("${name}")) .adj[data-d="${d}"]`);
  const boardRow = (name) => tv.locator(`#boardList li:has(.bd-name:text-is("${name}"))`);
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
  check('모두 🌱 솔로 인턴, 솔로력 0점으로 시작', await g(() => window.__solo.G.players.every((p) => p.rank === 0 && p.score === 0)));
  const myCard = (await A.textContent('.rank-stk')).replace(/\s+/g, ' ').trim();
  check('휴대폰에 내 직급 "솔로 인턴"과 "솔로력 0점" 표시', (await A.textContent('.rank-title')).includes('솔로 인턴') && myCard === '솔로력 0점' && (await A.textContent('.rank-next')).includes('솔로 대리까지 20점'), myCard);
  const rankTexts = await tv.locator('#boardList .bd-rank').allTextContents();
  check('TV 솔로력 순위판에 5명 · 직급 · 다음 직급까지 남은 점수("대리까지 20점") · 진행 바', await tv.locator('#boardList li[data-pid]').count() === 5 && rankTexts.every((t) => t.includes('솔로 인턴') && t.includes('대리까지 20점')) && await tv.locator('#boardList .bd-bar').count() === 5 && (await tv.textContent('.side-h')).trim() === '솔로력 순위', rankTexts[0]);
  const btnTexts = await boardRow('불주먹').locator('.adj').allTextContents();
  check('TV(관리자)에는 사람마다 −5 / +5 / +10 / +15 버튼이 있다', btnTexts.join(' ') === '−5 +5 +10 +15' && await tv.locator('#boardList .adj').count() === 20, btnTexts.join(' '));
  const guide = (await tv.textContent('#scoreGuide')).replace(/\s+/g, ' ').trim();
  check('점수 버튼 근처(순위판 아래)에 점수 기준이 한 줄로 보인다', guide.includes('① 문항 5·10·15') && guide.includes('② 썰 +10 · 인정! +10') && guide.includes('③ 베스트 +10') && await tv.locator('#scoreGuide').isVisible(), guide);
  check('직급 기준 표시: 🌱0 › 💼20 › 🎩50 › 👑100점', (await tv.textContent('#rankKey')).replace(/\s/g, '') === '🌱0›💼20›🎩50›👑100점', (await tv.textContent('#rankKey')).replace(/\s/g, ''));
  check('휴대폰에는 점수 버튼이 없다', await A.locator('.adj, [data-act="adj"]').count() === 0);
  check('어디에도 "스티커"라는 말이 남아 있지 않다(TV · 휴대폰)', !(await tv.textContent('body')).includes('스티커') && !(await A.textContent('body')).includes('스티커'));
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

  // ───────── 1-3. next? 버튼 · 2차 안내 · 2차 참여 투표 ─────────
  step('1-3. "next?" 버튼: 2차 안내 창 · 2차 참여 투표');
  const NEXT_LINES = ['🍻 2차 안내', '원하는 분만 참여해요!', '2차는 게임 없이, 도란도란 이야기 나누는 시간이에요.', '장소|지금 이 공간, 한켠에서 그대로', '시간|2시간', '공간 이용료|1인 5,000원', '배달 음식|먹고 싶은 걸 시켜서 n분의 1', '음료·술|각자 준비'];
  const nextOpen = () => tv.evaluate(() => !document.querySelector('#next2').hidden);
  const nextBtn = await tv.evaluate(() => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
    const n = document.querySelector('#nextBtn');
    const s = document.querySelector('#surveyBtn');
    const nb = box(n);
    const sb = box(s);
    const bar = box(document.querySelector('#topbar'));
    return {
      text: n.textContent.trim(), left: nb.r <= sb.l, gap: Math.round(sb.l - nb.r), inBar: nb.t >= bar.t && nb.b <= bar.b,
      hit: document.elementFromPoint(nb.l + nb.w / 2, nb.t + nb.h / 2) === n,
      font: parseFloat(getComputedStyle(n).fontSize), surveyFont: parseFloat(getComputedStyle(s).fontSize),
    };
  });
  check('설문 버튼 바로 왼쪽에 "next?" 버튼(겹치지 않고, 설문 버튼보다 큰 글자)', nextBtn.text === 'next?' && nextBtn.left && nextBtn.gap >= 4 && nextBtn.gap < 60 && nextBtn.inBar && nextBtn.hit && nextBtn.font > nextBtn.surveyFont, JSON.stringify(nextBtn));
  check('휴대폰(참가자) 화면에는 next? 버튼이 없다', await A.locator('#nextBtn, #next2, [data-act="next-open"]').count() === 0);
  await tv.click('#nextBtn');
  await tv.waitForSelector('#next2:not([hidden])');
  const nx = await tv.evaluate(() => {
    const t = (sel) => [...document.querySelectorAll(sel)].map((el) => el.textContent.trim());
    const px = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize);
    const el = document.querySelector('.nx-box');
    const box = el.getBoundingClientRect();
    return {
      lines: [t('#nxTitle')[0], t('.nx-sub')[0], t('.nx-note')[0], ...[...document.querySelectorAll('.nx-list li')].map((li) => li.querySelector('b').textContent.trim() + '|' + li.querySelector('span').textContent.trim())],
      font: { h2: px('#nxTitle'), sub: px('.nx-sub'), note: px('.nx-note'), li: px('.nx-list li') },
      fits: box.top >= 0 && box.bottom <= innerHeight && el.scrollHeight <= el.clientHeight + 1,
      btns: t('.nx-actions .btn'),
    };
  });
  check('2차 안내 글이 정한 문구 그대로(제목·부제·한 줄 설명·5개 항목)', nx.lines.join('\n') === NEXT_LINES.join('\n'), nx.lines.join(' / '));
  check('TV에서 멀리서도 읽히는 크기(1920×1080에서 항목 45px 이상), 창이 화면 안에 다 들어온다', nx.font.li >= 45 && nx.font.note >= 38 && nx.font.sub >= 48 && nx.font.h2 >= 70 && nx.fits, JSON.stringify(nx.font));
  check('창에 "투표 시작" · "결과 보기" 버튼', nx.btns.join('|') === '📱 투표 시작|📊 결과 보기', nx.btns.join(' | '));
  await shot(tv, '01-tv-next-info');
  await tv.keyboard.press('Escape');
  const nc1 = !(await nextOpen());
  await tv.click('#nextBtn');
  await tv.mouse.click(20, 600); // 창 바깥(어두운 배경)
  const nc2 = !(await nextOpen());
  await tv.click('#nextBtn');
  await tv.click('#nxClose');
  const nc3 = !(await nextOpen());
  check('닫기: Esc · 창 바깥 누르기 · ✕ (설문 창과 같은 방식)', nc1 && nc2 && nc3, `${nc1}/${nc2}/${nc3}`);
  check('투표를 시작하기 전에는 휴대폰에 2차 화면이 뜨지 않는다', await A.locator('.next2').count() === 0 && await B.locator('.next2').count() === 0);

  await tv.click('#nextBtn');
  await tv.click('[data-act="next-vote"]');
  for (const p of phones) await p.page.waitForSelector('.next2', { timeout: 15000 });
  const pv = await A.evaluate(() => ({
    h1: document.querySelector('.next2 h1').textContent.trim(), text: document.querySelector('.next2').textContent,
    btns: [...document.querySelectorAll('.next-choice')].map((b) => b.textContent.trim()), items: document.querySelectorAll('.next-info li').length,
    noScroll: document.documentElement.scrollHeight <= innerHeight + 1,
  }));
  check('투표 시작 → 입장해 있는 휴대폰 5대 모두에 "2차 참여하시겠어요?"', pv.h1 === '2차 참여하시겠어요?' && await g(() => window.__solo.G.next.open));
  check('휴대폰: 안내 요약("게임 없이 도란도란 이야기" + 5개 항목)과 버튼 2개', pv.text.includes('게임 없이 도란도란 이야기') && pv.text.includes('원하는 분만 참여해요!') && pv.items === 5 && pv.text.includes('1인 5,000원') && pv.text.includes('n분의 1') && pv.btns.join('|') === '참여할게요 🙋|오늘은 여기까지 👋', pv.btns.join(' | '));
  check('휴대폰 한 화면에 다 들어온다(스크롤 없음)', pv.noScroll);
  await shot(A, '01-phone-next-vote');
  const live = await tv.evaluate(() => ({ btn: document.querySelector('#nextBtn').textContent.trim(), status: document.querySelector('.nx-status').textContent.trim(), vote: document.querySelector('[data-act="next-vote"]').textContent.trim() }));
  check('TV: 투표 중 표시(위쪽 버튼 · 창)', live.btn.includes('투표 중 0/5') && live.status.includes('0/5명') && live.vote.includes('투표 마감'), JSON.stringify(live));
  await shot(tv, '01-tv-next-voting');

  await tv.click('[data-act="next-view"]');
  const nres = () => tv.evaluate(() => {
    const col = (k) => ({ label: document.querySelector(`.nx-col.${k} .nx-label`).textContent.trim(), n: document.querySelector(`.nx-col.${k} .nx-n`).textContent.trim(), names: [...document.querySelectorAll(`.nx-col.${k} .chip`)].map((c) => c.textContent.trim()) });
    return { yes: col('yes'), no: col('no'), wait: col('wait') };
  });
  let nr = await nres();
  check('결과 보기: 참여 0명 / 불참 0명 / 미응답 5명(이름)', nr.yes.n === '0명' && nr.no.n === '0명' && nr.wait.n === '5명' && nr.wait.names.join() === NAMES.join() && nr.yes.label.includes('참여') && nr.no.label.includes('불참') && nr.wait.label === '미응답', JSON.stringify(nr));
  await A.click('.next-choice.yes');
  await A.waitForSelector('.next-choice.yes.picked');
  await B.click('.next-choice.no');
  await C.click('.next-choice.yes');
  await tv.waitForFunction(() => document.querySelector('.nx-col.yes .nx-n').textContent.trim() === '2명' && document.querySelector('.nx-col.no .nx-n').textContent.trim() === '1명');
  nr = await nres();
  check('휴대폰에서 고르면 창을 열어 둔 채로 결과가 바로 바뀐다(참여 2 · 불참 1 · 미응답 2, 이름)', nr.yes.names.join() === '불주먹,루돌프' && nr.no.names.join() === '혼밥왕' && nr.wait.names.join() === '민지,산타', JSON.stringify(nr));
  const picked = await A.evaluate(() => ({ em: document.querySelector('.next-choice.yes em').textContent.trim(), dim: document.querySelector('.next-choice.no').classList.contains('dim'), guide: document.querySelector('.next2 .guide').textContent.trim() }));
  check('휴대폰: 고른 뒤 내가 고른 답이 보인다', picked.em === '내가 고른 답' && picked.dim && picked.guide.includes('참여할게요'), picked.guide);
  await shot(A, '01-phone-next-voted');
  await B.click('.next-choice.yes');
  await tv.waitForFunction(() => document.querySelector('.nx-col.yes .nx-n').textContent.trim() === '3명');
  nr = await nres();
  check('다시 고를 수 있다(혼밥왕: 불참 → 참여)', nr.yes.names.join() === '불주먹,혼밥왕,루돌프' && nr.no.n === '0명', JSON.stringify(nr));
  await B.click('.next-choice.no');
  await tv.waitForFunction(() => document.querySelector('.nx-col.no .nx-n').textContent.trim() === '1명');
  await shot(tv, '01-tv-next-result');
  await A.reload();
  await A.waitForSelector('.next-choice.yes.picked', { timeout: 30000 });
  check('휴대폰을 새로고침해도 투표 화면과 내가 고른 답 그대로', true);
  await tv.click('[data-act="next-vote"]'); // 투표 마감
  for (const p of phones) await p.page.waitForSelector('.rank-card', { timeout: 15000 });
  const closed = { phones: await A.locator('.next2').count() + await D.locator('.next2').count(), status: (await tv.textContent('.nx-status')).trim(), btn: (await tv.textContent('#nextBtn')).trim(), again: (await tv.textContent('[data-act="next-vote"]')).trim() };
  nr = await nres();
  check('투표 마감 → 휴대폰은 원래 화면(대기)으로, TV 결과는 그대로 남는다', closed.phones === 0 && closed.status.includes('참여 2명') && closed.status.includes('불참 1명') && closed.btn === 'next?' && closed.again.includes('다시 열기') && nr.yes.names.join() === '불주먹,루돌프' && nr.wait.n === '2명', JSON.stringify(closed));
  await tv.click('#nxClose');
  check('next? 창을 여닫고 투표해도 방·참가자·점수는 그대로', await g(() => window.__solo.G.phase) === 'lobby' && await g(() => window.__solo.G.code) === code && await g(() => window.__solo.G.players.filter((p) => p.connected && p.score === 0).length) === 5);

  // ───────── 2. 관리자: 문항·기준 편집 ─────────
  step('2. 관리자 모드: 문항·직급 기준 편집');
  await tv.click('[data-act="ed-open"]');
  await tv.waitForSelector('#editor:not([hidden])');
  const checkText = await tv.inputValue('#edText');
  const checkLines = checkText.split('\n');
  check('체크리스트 기본 문항 12개, "항목 | 점수" 형식(여행은 당일치기 10점 · 1박 이상 15점 두 줄)', checkLines.length === 12 && checkLines.includes('고깃집 혼밥 | 10') && checkLines.includes('혼자 영화관 | 5') && checkLines.includes('혼자 당일치기 여행 | 10') && checkLines.includes('혼자 1박 이상 여행 | 15') && !checkText.includes('당일치기 /'), checkLines.slice(0, 2).join(' / '));
  const PTS = { 5: ['혼자 영화관', '혼자 코인노래방', '케이크 1인분 사서 혼자 축하', '생일을 혼자 셀프 축하'], 10: ['고깃집 혼밥', '혼자 놀이공원·전시', '혼술집 (바·포차)', '혼자 당일치기 여행', '크리스마스에 혼자 외출'], 15: ['혼자 1박 이상 여행', '혼자 캠핑', '혼자 뷔페·오마카세'] };
  const defPts = await g(() => Object.fromEntries(window.__solo.itemsOf('check').map((x, i) => [x, window.__solo.checkPts()[i]])));
  check('기본 문항 점수: 5점 4개 · 10점 5개 · 15점 3개', Object.entries(PTS).every(([pt, list]) => list.every((x) => defPts[x] === Number(pt))) && Object.keys(defPts).length === 12, JSON.stringify(defPts));
  await tv.fill('#edText', checkText + '\n혼자 볼링 | 7');
  await tv.click('[data-act="ed-save"]');
  check('점수가 틀린 줄(5점 단위가 아님)은 저장되지 않는다', await tv.locator('#edStatus.bad').count() === 1 && await g(() => window.__solo.itemsOf('check').length) === 12, (await tv.textContent('#edStatus')).trim());
  await tv.fill('#edText', checkText.replace('혼자 캠핑 | 15', '혼자 캠핑 | 10') + '\n혼자 노래방에서 100점');
  check('편집 창 아래에 문항 수와 합계 점수', (await tv.textContent('#edStatus')).includes('13개') && (await tv.textContent('#edStatus')).includes('115점'), (await tv.textContent('#edStatus')).trim());
  await shot(tv, '02-tv-editor-check');
  await tv.click('[data-act="ed-save"]');
  check('체크리스트 문항 추가 저장 → 13개 · 점수를 안 적은 줄은 5점 · 고친 점수(캠핑 15 → 10) 반영', await g(() => window.__solo.itemsOf('check').length) === 13 && await g(() => { const i = window.__solo.itemsOf('check'); const p = window.__solo.checkPts(); return p[i.indexOf('혼자 노래방에서 100점')] === 5 && p[i.indexOf('혼자 캠핑')] === 10; }));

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
  check('직급 기준 기본값 20 / 50 / 100점', (await tv.locator('#edRules [data-rank]').evaluateAll((els) => els.map((e) => e.value))).join('/') === '20/50/100' && (await tv.textContent('#edRules')).includes('필요한 솔로력 점수'));
  await tv.fill('[data-rank="0"]', '50');
  await tv.fill('[data-rank="1"]', '40');
  await tv.click('[data-act="ed-save"]');
  check('순서가 안 맞는 직급 기준(50 → 40)은 저장되지 않는다', await tv.locator('#edStatus.bad').count() === 1 && await g(() => window.__solo.ranks().map((r) => r.need).join('/')) === '0/20/50/100');
  await tv.fill('[data-rank="0"]', '10');
  await tv.fill('[data-rank="1"]', '20');
  await tv.fill('[data-rank="2"]', '35');
  await tv.selectOption('#talkNeed', '2');
  await shot(tv, '02-tv-editor-rules');
  await tv.click('[data-act="ed-save"]');
  check('직급 기준을 10 / 20 / 35점으로 수정', await g(() => window.__solo.ranks().map((r) => r.need).join('/')) === '0/10/20/35');
  check('토크 "인정!" 기준을 2명 이상으로 수정', await g(() => window.__solo.needFor(4)) === 2 && await g(() => window.__solo.needFor(7)) === 2);
  await tv.click('[data-act="ed-close"]');
  check('순위판의 직급 기준 표시가 바뀐다', (await tv.textContent('#rankKey')).replace(/\s/g, '').includes('💼10›🎩20›👑35점') && (await boardRow('불주먹').locator('.bd-rank').textContent()).includes('대리까지 10점'));
  await A.waitForFunction(() => window.__play.S.ranks[1].need === 10);
  check('휴대폰의 다음 승진 안내도 바뀐다(대리까지 10점)', (await A.textContent('.rank-next')).includes('10점'));

  // ───────── 3. 솔로력 점수 버튼 · 승진 ─────────
  step('3. 솔로력 점수 +5 / +10 / +15 / −5 (관리자) 와 승진 연출 — 기준을 10 / 20 / 35점으로 고친 상태');
  await boardBtn('불주먹', 5).click();
  check('순위판의 +5 → 솔로력 5점', (await scores())['불주먹'] === 5 && (await boardRow('불주먹').locator('.bd-n').textContent()).trim() === '5점');
  check('+5 표시가 순위판에 뜬다', await tv.locator('#boardList .bd-gain.up').count() === 1 && (await tv.textContent('#boardList .bd-gain.up')).trim() === '+5');
  const half = await boardRow('불주먹').evaluate((li) => ({ text: li.querySelector('.bd-rank').textContent.trim(), bar: li.querySelector('.bd-bar i').style.width }));
  check('남은 점수와 진행 바가 바뀐다("대리까지 5점" · 바 50%)', half.text.includes('대리까지 5점') && half.bar === '50%', JSON.stringify(half));
  await sleep(900);
  check('기준에 못 미치면 승진 없음', await promoCount() === 0 && await rankOf('불주먹') === '솔로 인턴');
  await boardBtn('불주먹', 5).click();
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  const promoText = await tv.textContent('#promo');
  check('기준(10점)을 넘으면 TV에 "승진!" 연출', promoText.includes('승진!') && promoText.includes('불주먹') && promoText.includes('솔로 대리'), promoText.replace(/\s+/g, ' ').trim().slice(0, 60));
  await A.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('승진한 사람 휴대폰에도 승진 알림', (await A.textContent('#promo')).includes('솔로 대리'));
  check('다른 사람 휴대폰에는 승진 알림이 없다', await B.locator('#promo:not([hidden])').count() === 0);
  await shot(tv, '03-tv-promo');
  await shot(A, '03-phone-promo');
  check('순위판·휴대폰의 직급이 솔로 대리로 바뀐다', await rankOf('불주먹') === '솔로 대리' && (await tv.textContent('#boardList li.lead .bd-rank')).includes('솔로 대리') && (await A.textContent('#topRank')).replace(/\s+/g, ' ').includes('솔로 대리') && (await A.textContent('#topRank')).includes('10점'));
  await tv.keyboard.press('Space');
  check('승진 연출 중 스페이스바는 연출만 닫는다(게임은 그대로)', await tv.locator('#promo[hidden]').count() === 1 && await g(() => window.__solo.G.phase) === 'lobby');
  await boardBtn('불주먹', -5).click();
  await sleep(900);
  check('−5 → 5점, 직급은 다시 인턴(연출 없음)', (await scores())['불주먹'] === 5 && await rankOf('불주먹') === '솔로 인턴' && await promoCount() === 1);
  await boardBtn('혼밥왕', -5).click();
  check('0점에서 −5 를 눌러도 0점(0 아래로 내려가지 않는다)', (await scores())['혼밥왕'] === 0);
  // 잘못 눌렀다 바로 되돌리면 승진 연출이 뜨지 않는다
  await boardBtn('불주먹', 5).click();
  await boardBtn('불주먹', -5).click();
  await sleep(1100);
  check('+5 를 잘못 눌렀다 바로 −5 하면 승진 연출이 뜨지 않는다', await promoCount() === 1 && await tv.locator('#promo[hidden]').count() === 1);
  // +10 · +15 버튼(산타는 뒤 순서에 영향이 없게 다시 0점으로 돌려 둔다)
  const tenFifteen = await g(() => { const s = window.__solo; const p = s.G.players.find((x) => x.name === '산타'); const b = (d) => document.querySelector(`#boardList li[data-pid="${p.id}"] .adj[data-d="${d}"]`); b(10).click(); const a = p.score; b(-5).click(); b(-5).click(); b(15).click(); const c = p.score; b(-5).click(); b(-5).click(); b(-5).click(); return [a, c, p.score]; });
  await sleep(1100);
  check('+10 은 10점, +15 는 15점씩 오른다(산타: 10 → 0 → 15 → 0)', tenFifteen.join() === '10,15,0' && await promoCount() === 1, tenFifteen.join());
  await B.waitForFunction(() => window.__play.S.players.find((p) => p.name === '불주먹').score === 5);
  check('휴대폰에도 점수가 전달된다', true);

  // ───────── 4. ① 혼자 어디까지 해봤어? ─────────
  step('4. ① 혼자 어디까지 해봤어?');
  const before1 = await scores();
  await tv.click('[data-act="start-game"][data-v="check"]');
  await waitPhase('chk-collect');
  await A.waitForSelector('.chk-item');
  check('휴대폰에 체크리스트 13문항(추가한 문항 포함)', await A.locator('.chk-item').count() === 13 && (await A.textContent('.chk-list')).includes('혼자 노래방에서 100점'));
  await shot(A, '04-phone-check');
  const picks = { 0: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 1: [0, 1, 2], 2: [0], 3: [] };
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
  // 게임 도중에 2차 투표를 열었다 닫아도 게임은 그대로 이어진다
  await tv.click('#nextBtn');
  await tv.click('[data-act="next-vote"]');
  await E.waitForSelector('.next2', { timeout: 15000 });
  await tv.keyboard.press('Space');
  await sleep(300);
  check('게임 도중 투표를 열면 휴대폰에 2차 화면이 뜨고, 창이 떠 있는 동안 스페이스바로 게임이 넘어가지 않는다', await g(() => window.__solo.G.phase) === 'chk-collect' && await g(() => window.__solo.G.next.open));
  await tv.click('[data-act="next-vote"]');
  await tv.keyboard.press('Escape');
  await E.waitForSelector('.chk-item', { timeout: 15000 }); // 산타는 아직 체크를 제출하지 않았다
  check('투표를 마감하면 휴대폰은 하던 게임 화면으로 돌아오고 제출한 체크도 그대로', await B.locator('[data-act="chk-edit"]').count() === 1 && await g(() => Object.keys(window.__solo.G.check.answers).length) === 4 && !(await g(() => window.__solo.G.next.open)));
  await shot(tv, '04-tv-check-collect');
  await shot(B, '04-phone-check-sent');
  await next();
  await waitPhase('chk-reveal');
  check('문항을 한 개씩 보여 준다(1/13)', (await tv.textContent('.q-no')).includes('1/13') && (await tv.textContent('.chk-text')).includes('혼자 영화관'));
  check('TV 문항 옆에 그 문항의 점수("해 봤다면 +5점")', (await tv.textContent('.q-count.pt')).replace(/\s+/g, ' ').trim() === '해 봤다면 +5점', (await tv.textContent('.q-count.pt')).trim());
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
  check('체크 결과로 점수가 자동 지급되지 않는다', JSON.stringify(await scores()) === JSON.stringify(before1));
  const chipBtns = await tv.locator('.chk-names .achip:has(b:text-is("루돌프")) .adj').evaluateAll((els) => els.map((e) => e.textContent.trim() + (e.classList.contains('rec') ? '*' : '')));
  check('이름 옆에 그 문항 점수 버튼(+5, 강조)과 −5 버튼', chipBtns.join(' ') === '−5 +5*' && await tv.locator('.chk-names .achip .adj.plus').count() === 3, chipBtns.join(' '));
  check('화면 아래에 점수 주는 방법 안내', (await tv.textContent('.adj-hint')).includes('+5') && (await tv.textContent('.adj-hint')).includes('−5'));
  await tv.click('.chk-names .achip:has(b:text-is("루돌프")) .adj.plus');
  check('게임 화면의 +5 로 바로 점수 지급 → 순위판에 반영', (await scores())['루돌프'] === 5 && (await boardRow('루돌프').locator('.bd-n').textContent()).trim() === '5점');
  await shot(tv, '04-tv-check-names');
  await shot(C, '04-phone-check-reveal');
  await next();
  check('다음 문항으로 넘어간다(2/13)', (await tv.textContent('.q-no')).includes('2/13') && (await tv.textContent('.chk-count b')).trim() === '2');
  await tv.keyboard.press('ArrowLeft');
  await sleep(200);
  check('← 키로 이전 문항', (await tv.textContent('.q-no')).includes('1/13'));
  for (let i = 0; i < 9; i++) await next();
  await tv.keyboard.press('Enter');
  await tv.waitForSelector('.chk-names .achip');
  const fifteen = { text: (await tv.textContent('.chk-text')).trim(), pt: (await tv.textContent('.q-count.pt')).replace(/\s+/g, ' ').trim(), btns: (await tv.locator('.chk-names .achip .adj').allTextContents()).join(' ') };
  await C.waitForFunction(() => window.__play.S.q.n === 10);
  check('15점 문항: TV에 "+15점", 이름 옆 버튼도 +15, 휴대폰에도 점수 표시', fifteen.text === '혼자 1박 이상 여행' && fifteen.pt === '해 봤다면 +15점' && fifteen.btns === '−5 +15' && (await C.textContent('.qno')).includes('15점'), JSON.stringify(fifteen));
  await shot(tv, '04-tv-check-15');
  for (let i = 0; i < 4; i++) await next();
  await waitPhase('chk-sum');
  const sumRows = await tv.locator('.sum-row').evaluateAll((els) => els.map((e) => `${e.querySelector('.achip b').textContent}:${e.querySelector('.sum-bar em').textContent.trim()}:${e.querySelector('.sum-bar b').textContent.trim()}`));
  check('마지막에 혼자력 순위(체크한 문항 점수 합계 순, 개수도 표시)', sumRows.join() === '불주먹:13개:115점,혼밥왕:4개:20점,루돌프:1개:5점,민지:0개:0점', sumRows.join());
  await shot(tv, '04-tv-check-sum');
  await next();
  await waitPhase('lobby');
  const after1 = await scores();
  check('① 이 끝나도 자동 지급 없음(관리자가 준 5점만 늘었다)', after1['루돌프'] === before1['루돌프'] + 5 && Object.keys(after1).filter((k) => k !== '루돌프').every((k) => after1[k] === before1[k]), JSON.stringify(after1));

  // ───────── 5. ② 솔로력 뽐내는 토크 ─────────
  step('5. ② 솔로력 뽐내는 토크: 지원자가 이야기 (패스·랜덤 없음)');
  const before2 = await scores();
  const volNames = () => tv.locator('.tk-names .tk-name, .tk-queue .tk-name').evaluateAll((els) => els.map((e) => `${e.querySelector('i') ? e.querySelector('i').textContent.trim() + '.' : ''}${[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('')}`));
  const noTrace = async (page) => { const t = await page.textContent('body'); return !/랜덤|패스|지목|🎲/.test(t) && await page.locator('[data-act="tpass"], [data-act="talk-pass"]').count() === 0; };
  await tv.click('[data-act="start-game"][data-v="talk"]');
  await waitPhase('talk-deck');
  check('토크 카드 10장(추가한 카드 포함)이 뒤집혀 있다', await tv.locator('button.deck-card').count() === 10);
  await shot(tv, '05-tv-talk-deck');
  await tv.click('.deck-card[data-i="2"]');
  await waitPhase('talk-card');
  check('카드를 뽑으면 TV에 토크 주제가 보인다', (await tv.textContent('.tk-card')).includes('커플 사이에 끼어서 제일 민망했던 순간'));
  await pWait(B, 'talk-card');
  check('휴대폰에도 토크 주제와 "🙋 제가 얘기할게요" 버튼', (await B.textContent('.card-text')).includes('커플 사이에 끼어서') && (await B.textContent('[data-act="tvol"][data-on="1"]')).trim() === '🙋 제가 얘기할게요');
  check('지원자가 없으면 TV에 이름 버튼이 없고 안내만 보인다', await tv.locator('.tk-name').count() === 0 && (await tv.textContent('.tk-panel')).includes('아직 지원자가 없어요') && (await tv.textContent('#nextLabel')).includes('지원자 기다리는 중'));
  check('패스·랜덤 흔적 없음(TV 카드 화면 · 휴대폰)', await noTrace(tv) && await noTrace(B));
  await next(); // 지원자가 없을 때 스페이스바
  check('지원자가 없으면 스페이스바를 눌러도 아무도 지정되지 않는다(랜덤 없음)', await g(() => window.__solo.G.phase) === 'talk-card' && await g(() => window.__solo.G.talk.speaker) === null);
  await shot(tv, '05-tv-talk-card-empty');
  await shot(B, '05-phone-talk-card');
  // 지원: 혼밥왕 → 민지 → 불주먹 순서
  for (const p of [B, D, A]) { await p.click('[data-act="tvol"][data-on="1"]'); await tv.waitForFunction((n) => document.querySelectorAll('.tk-names .tk-name').length === n, [B, D, A].indexOf(p) + 1); }
  check('TV에 지원한 순서대로 이름이 보인다(1.혼밥왕 2.민지 3.불주먹)', (await volNames()).join() === '1.혼밥왕,2.민지,3.불주먹', (await volNames()).join());
  await A.waitForSelector('.mine.yes');
  check('지원한 휴대폰: "지원 완료! 3번째" + 지원 취소 버튼', (await A.textContent('.mine')).includes('지원 완료') && (await A.textContent('.mine')).includes('3번째') && await A.locator('[data-act="tvol"][data-on="0"]').count() === 1);
  check('지원하지 않은 휴대폰에는 지원자 수가 보인다', (await C.textContent('.sub')).includes('3명 지원'));
  await D.click('[data-act="tvol"][data-on="0"]');
  await tv.waitForFunction(() => document.querySelectorAll('.tk-names .tk-name').length === 2);
  await A.waitForFunction(() => window.__play.S.q.vol === 2);
  check('지원 취소 → TV 목록에서 빠지고 뒤 사람 순서가 당겨진다(1.혼밥왕 2.불주먹)', (await volNames()).join() === '1.혼밥왕,2.불주먹' && (await A.textContent('.mine')).includes('2번째'), (await volNames()).join());
  check('TV 진행 버튼이 "첫 지원자부터"로 바뀐다', (await tv.textContent('#nextLabel')).includes('첫 지원자부터'));
  await shot(tv, '05-tv-talk-card');
  await shot(A, '05-phone-talk-volunteered');
  // 관리자가 이름을 눌러 지정(순서와 상관없이 고를 수 있다)
  await tv.click('.tk-names .tk-name:has-text("불주먹")');
  await waitPhase('talk-speak');
  check('관리자가 이름을 누르면 "지금 이야기하는 사람"으로 지정', (await tv.textContent('.tk-speaker b')).trim() === '불주먹' && (await volNames()).join() === '1.혼밥왕' && (await tv.textContent('.tk-queue')).includes('다음 지원자'));
  await A.waitForFunction(() => window.__play.S.q.isSpeaker);
  check('지정된 사람 휴대폰에 "내 차례"', (await A.textContent('.mine')).includes('내 차례'));
  check('다른 사람 휴대폰에는 누가 이야기하는지 + 다음 차례 지원 버튼', (await C.textContent('.sub')).includes('불주먹') && await C.locator('[data-act="tvol"][data-on="1"]').count() === 1 && (await B.textContent('.mine')).includes('1번째'));
  check('패스·랜덤 흔적 없음(TV 이야기 화면 · 말하는 사람 휴대폰)', await noTrace(tv) && await noTrace(A));
  const spBtns = (await tv.locator('.tk-panel > .achip .adj').allTextContents()).join(' ');
  check('이야기하는 사람 옆에 점수 버튼 4개, 아래에 기준 안내(썰 +10 · 인정! +10)', spBtns === '−5 +5 +10 +15' && (await tv.textContent('.adj-hint')).includes('썰 하나 이야기하면 +10'), spBtns);
  await shot(tv, '05-tv-talk-speak');
  await shot(A, '05-phone-talk-speaker');
  await shot(C, '05-phone-talk-listening');
  await tv.click('[data-act="talk-unpick"]');
  await waitPhase('talk-card');
  check('지정 취소 → 그 사람은 지원 목록 맨 앞으로 돌아간다', (await volNames()).join() === '1.불주먹,2.혼밥왕', (await volNames()).join());
  await next(); // 첫 지원자부터
  await waitPhase('talk-speak');
  check('스페이스바(첫 지원자부터) → 맨 앞 지원자가 이야기', (await tv.textContent('.tk-speaker b')).trim() === '불주먹');
  await tv.click('.tk-panel > .achip .adj[data-d="10"]');
  check('썰 하나 +10 (이야기 화면의 버튼)', (await scores())['불주먹'] === before2['불주먹'] + 10);
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('게임 화면에서 준 점수로도 승진 연출(불주먹 15점 → 솔로 대리)', (await tv.textContent('#promo')).includes('불주먹') && await rankOf('불주먹') === '솔로 대리');
  await closePromo();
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
  check('토크 인정 결과로 점수가 자동 지급되지 않는다', (await scores())['불주먹'] === before2['불주먹'] + 10);
  await pWait(B, 'talk-result');
  check('휴대폰에도 인정 수 결과', (await B.textContent('.count-line')).includes('2') && (await B.textContent('.stamp')).includes('인정'));
  await shot(tv, '05-tv-talk-result');
  await shot(B, '05-phone-talk-result');
  check('"인정!"이면 결과 화면의 +10 버튼이 강조된다', await tv.locator('.tk-result .achip .adj.rec').count() === 1 && (await tv.textContent('.tk-result .achip .adj.rec')).trim() === '+10');
  await tv.click('.tk-result .achip .adj[data-d="10"]');
  check('"인정!" +10 추가 (결과 화면의 버튼)', (await scores())['불주먹'] === before2['불주먹'] + 20);
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('25점 → 🎩 솔로 부장(기준 20점)', (await tv.textContent('#promo .promo-to')).includes('솔로 부장'));
  await closePromo();
  // 결과 화면에서 다음 사람이 지원 → 같은 카드로 이어서
  await C.click('[data-act="tvol"][data-on="1"]');
  await tv.waitForFunction(() => window.__solo.G.talk.queue.length === 2);
  check('결과 화면에서도 지원할 수 있고, TV 진행 버튼이 "다음 지원자"가 된다', (await tv.textContent('#nextLabel')).includes('다음 지원자'));
  await next();
  await waitPhase('talk-card');
  check('끝나면 다음 사람: 같은 카드 · 남은 지원자(1.혼밥왕 2.루돌프)', (await tv.textContent('.tk-card')).includes('커플 사이에 끼어서') && (await volNames()).join() === '1.혼밥왕,2.루돌프', (await volNames()).join());
  await next();
  await waitPhase('talk-speak');
  check('다음 지원자(혼밥왕)가 이야기', (await tv.textContent('.tk-speaker b')).trim() === '혼밥왕');
  await tv.click('[data-act="talk-done"]');
  await waitPhase('talk-card');
  check('투표 없이 이야기 끝 → 다음 지원자를 기다린다', (await volNames()).join() === '1.루돌프' && await g(() => window.__solo.G.talk.spoke[window.__solo.G.players.find((p) => p.name === '혼밥왕').id]) === 1);
  await tv.click('.tk-names .tk-name:has-text("루돌프")');
  await waitPhase('talk-speak');
  await next();
  await waitPhase('talk-vote');
  await A.waitForSelector('[data-act="tvote"]');
  await A.click('[data-act="tvote"][data-v="y"]');
  await B.click('[data-act="tvote"][data-v="n"]');
  await tv.waitForFunction(() => Object.keys(window.__solo.G.talk.votes).length === 2);
  await next(); // 다 안 눌렀어도 진행자가 마감
  await waitPhase('talk-result');
  check('진행자가 직접 마감 · 인정 1명 < 기준 2명 → "아쉽…"(+10 강조 없음)', (await tv.textContent('.tk-stamp')).includes('아쉽') && (await tv.textContent('.tk-score b')).trim() === '1' && await tv.locator('.tk-result .achip .adj.rec').count() === 0);
  await next(); // 지원자가 더 없으면 다음 카드
  await waitPhase('talk-deck');
  check('쓴 카드는 다시 뽑을 수 없다(남은 카드 9/10)', await tv.locator('button.deck-card').count() === 9 && await tv.locator('.deck-card.used').count() === 1 && (await tv.textContent('.q-count')).replace(/\s/g, '').includes('9/10'));
  // 휴대폰 대신 말로 지원한 사람은 관리자가 직접 지정할 수 있다
  await next(); // 아무거나 뽑기(카드만 고른다)
  await waitPhase('talk-card');
  check('카드를 새로 뽑으면 지원 목록은 비어 있다', await tv.locator('.tk-name').count() === 0 && await g(() => window.__solo.G.talk.speaker) === null);
  await tv.click('[data-act="talk-manual"]');
  check('"직접 지정"을 펼치면 연결된 5명 이름이 나온다', await tv.locator('.tk-name.manual').count() === 5);
  await shot(tv, '05-tv-talk-manual');
  await tv.click('.tk-name.manual:has-text("민지")');
  await waitPhase('talk-speak');
  check('말로 지원한 사람을 직접 지정', (await tv.textContent('.tk-speaker b')).trim() === '민지');
  await tv.click('[data-act="talk-done"]');
  await waitPhase('talk-card');
  await tv.click('[data-act="talk-next"]');
  await waitPhase('talk-deck');
  await tv.click('[data-act="lobby"]');
  await waitPhase('lobby');
  // 직급·인정 기준을 기본값으로 되돌린다 → 인정 기준은 과반
  await tv.click('[data-act="ed-open"]');
  await tv.click('[data-act="ed-tab"][data-v="rules"]');
  await tv.click('[data-act="ed-reset"]');
  await tv.click('[data-act="ed-close"]');
  check('기본값으로 되돌리기 → 직급 기준 20 / 50 / 100점, 직급도 다시 계산(불주먹 25점 → 솔로 대리)', await g(() => window.__solo.ranks().map((r) => r.need).join('/')) === '0/20/50/100' && await rankOf('불주먹') === '솔로 대리' && (await scores())['불주먹'] === 25);
  await tv.click('[data-act="start-game"][data-v="talk"]');
  await waitPhase('talk-deck');
  check('토크를 다시 시작하면 하던 카드 더미가 이어진다', await tv.locator('.deck-card.used').count() === 2);
  await next(); // 아무거나 뽑기
  await waitPhase('talk-card');
  await D.waitForSelector('[data-act="tvol"][data-on="1"]');
  await D.click('[data-act="tvol"][data-on="1"]');
  await tv.waitForSelector('.tk-names .tk-name');
  await tv.click('.tk-names .tk-name:has-text("민지")');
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
  const before3 = await scores();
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
  check('이름 보기 → 고른 사람 이름과 −5 / +10 버튼', await tv.locator('.bal-card.a .achip').count() === 2 && await tv.locator('.bal-card.b .achip').count() === 3 && (await tv.locator('.bal-card.a .achip >> nth=0').locator('.adj').allTextContents()).join(' ') === '−5 +10' && await tv.locator('.bal-who .adj.plus').count() === 5);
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
  check('베스트 답변 득표로 점수가 자동 지급되지 않는다', JSON.stringify(await scores()) === JSON.stringify(before3));
  check('1등 이름 옆 +10 버튼이 강조되고, 아래에 기준 안내(베스트 답변 +10)', await tv.locator('.best-row.win .achip .adj.rec').count() === 1 && await tv.locator('.best-row:not(.win) .achip .adj.rec').count() === 0 && (await tv.textContent('.adj-hint')).includes('베스트 답변 +10'));
  await pWait(A, 'bal-bestres');
  check('1등 휴대폰에 "내가 베스트 답변"', (await A.textContent('.mine')).includes('베스트'));
  await tv.click('.best-row.win .achip .adj.plus');
  check('득표 결과 화면의 +10 으로 베스트 답변에게 점수 지급', (await scores())['불주먹'] === before3['불주먹'] + 10);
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
  step('7. 승진: 20점 대리 → 50점 부장 → 100점 명예회장 (100점을 넘어도 계속 쌓인다)');
  const logBefore = await promoCount();
  const myPromos = () => g(() => window.__solo.promoLog.filter((x) => x.name === '불주먹').map((x) => x.to));
  const row = (name) => boardRow(name).evaluate((li) => ({ n: li.querySelector('.bd-n').textContent.trim(), text: li.querySelector('.bd-rank').textContent.replace(/\s+/g, ' ').trim(), bar: li.querySelector('.bd-bar i').style.width, max: li.querySelector('.bd-bar').classList.contains('max') }));
  // 불주먹은 밸런스 득표 화면의 +10 으로 35점이 됐다(기준 20 / 50 / 100)
  let r1 = await row('불주먹');
  check('35점 = 💼 솔로 대리 · "부장까지 15점" · 진행 바 50%', (await scores())['불주먹'] === 35 && await rankOf('불주먹') === '솔로 대리' && r1.n === '35점' && r1.text === '솔로 대리 · 부장까지 15점' && r1.bar === '50%', JSON.stringify(r1));
  await boardBtn('불주먹', 10).click();
  await sleep(900);
  check('45점은 아직 대리(승진 없음)', await rankOf('불주먹') === '솔로 대리' && await promoCount() === logBefore);
  await boardBtn('불주먹', 5).click();
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('50점 → 🎩 솔로 부장', (await tv.textContent('#promo .promo-to')).includes('솔로 부장') && await rankOf('불주먹') === '솔로 부장' && (await scores())['불주먹'] === 50);
  await closePromo();
  for (const d of [15, 15, 15]) await boardBtn('불주먹', d).click();
  await sleep(900);
  r1 = await row('불주먹');
  check('95점은 아직 부장 · "명예회장까지 5점"', await rankOf('불주먹') === '솔로 부장' && r1.text === '솔로 부장 · 명예회장까지 5점' && r1.bar === '90%', JSON.stringify(r1));
  await boardBtn('불주먹', 5).click();
  await tv.waitForSelector('#promo:not([hidden])', { timeout: 5000 });
  check('100점 → 👑 솔로 명예회장', (await tv.textContent('#promo .promo-to')).includes('솔로 명예회장') && await rankOf('불주먹') === '솔로 명예회장' && (await scores())['불주먹'] === 100);
  await shot(tv, '07-tv-promo-top');
  await closePromo();
  check('승진은 직급이 오를 때마다 한 번씩', await promoCount() === logBefore + 2 && (await myPromos()).slice(-2).join() === '솔로 부장,솔로 명예회장');
  await boardBtn('불주먹', 15).click();
  await sleep(900);
  r1 = await row('불주먹');
  check('100점을 넘어도 계속 쌓인다(115점 · 명예회장 그대로 · 승진 연출 없음)', (await scores())['불주먹'] === 115 && r1.n === '115점' && r1.text.includes('최고 직급') && r1.max && r1.bar === '100%' && await promoCount() === logBefore + 2, JSON.stringify(r1));
  // 두 명이 거의 동시에 승진하면 한 화면에 같이 보여 준다
  await g(() => { for (const n of ['혼밥왕', '민지']) { const p = window.__solo.G.players.find((x) => x.name === n); while (p.score < 20) window.__solo.adjust(p.id, 10); } });
  await tv.waitForSelector('#promo .promo-box.many', { timeout: 5000 });
  check('여러 명이 함께 승진하면 한 화면에 함께 축하', await tv.locator('#promo .promo-row').count() === 2);
  await shot(tv, '07-tv-promo-many');
  await closePromo();
  const order = await tv.locator('#boardList .bd-name').allTextContents();
  check('순위판은 점수 높은 순(100점을 넘은 점수도 순위에 반영)', order[0] === '불주먹' && order.slice(1, 3).sort().join() === '민지,혼밥왕' && order[3] === '루돌프', order.join());
  await A.waitForFunction(() => window.__play.S.you.rank === 3 && window.__play.S.you.score === 115);
  await A.click('#promo').catch(() => {});
  check('휴대폰 직급 카드: 솔로 명예회장 · 솔로력 115점', (await A.textContent('.rank-title')).includes('명예회장') && (await A.textContent('.rank-stk')).replace(/\s+/g, ' ').trim() === '솔로력 115점' && (await A.textContent('.rank-next')).includes('최고 직급'));
  await C.waitForFunction(() => window.__play.S.you.score === 5);
  check('다른 휴대폰: 솔로 인턴 · 솔로력 5점 · "솔로 대리까지 15점"', (await C.textContent('.rank-stk')).replace(/\s+/g, ' ').trim() === '솔로력 5점' && (await C.textContent('.rank-next')).includes('솔로 대리까지 15점'));
  await shot(tv, '07-tv-lobby-ranks');
  await shot(A, '07-phone-lobby-top');
  await shot(C, '07-phone-lobby-intern');

  // ───────── 8. 재접속 ─────────
  step('8. 새로고침 · 재접속');
  const beforeReload = await scores();
  await C.reload();
  await C.waitForSelector('.rank-card', { timeout: 30000 });
  check('휴대폰을 새로고침해도 이름을 다시 묻지 않고 점수가 그대로', (await C.textContent('.rank-name')).includes('루돌프') && (await C.textContent('.rank-stk')).includes(String(beforeReload['루돌프'])));
  // 예전 버전이 저장해 둔 상태(2차 투표 칸이 없는 저장값)로 열려도 깨지지 않는지 함께 본다
  const votesBefore = await g(() => JSON.stringify(window.__solo.G.next.votes));
  await tv.evaluate(() => { const s = JSON.parse(localStorage.getItem('solo-xmas-host-v2')); delete s.next; localStorage.setItem('solo-xmas-host-v2', JSON.stringify(s)); });
  await tv.reload();
  await tv.waitForFunction(() => window.__solo && window.__solo.G.players.filter((p) => p.connected).length === 5, null, { timeout: 60000 });
  check('TV를 새로고침해도 참가자·점수·방 코드가 그대로이고 휴대폰이 다시 붙는다', JSON.stringify(await scores()) === JSON.stringify(beforeReload) && await g(() => window.__solo.G.code) === code);
  check('TV를 새로고침해도 고친 문항이 남아 있다', await g(() => window.__solo.itemsOf('check').length) === 13);
  check('2차 투표 칸이 없는 예전 저장값으로 열려도 정상(투표는 비어 있고 닫힌 상태)', votesBefore !== '{}' && await g(() => JSON.stringify(window.__solo.G.next)) === '{"open":false,"votes":{}}' && (await tv.textContent('#nextBtn')).trim() === 'next?');
  // 투표를 열어 둔 채 새 게임을 시작하면 자동으로 마감된다
  await tv.click('#nextBtn');
  await tv.click('[data-act="next-vote"]');
  await A.waitForSelector('.next2', { timeout: 15000 });
  await A.click('.next-choice.yes');
  await tv.waitForFunction(() => Object.values(window.__solo.G.next.votes).length === 1);
  check('새로고침 뒤에도 next? 투표가 된다(시작 → 휴대폰에서 고르기 → TV에 도착)', (await tv.textContent('#nextBtn')).includes('투표 중 1/5'));
  await tv.keyboard.press('Escape');

  // ───────── 9. 시상식 ─────────
  step('9. 시상식');
  await tv.click('[data-act="start-game"][data-v="award"]');
  await waitPhase('award-ready');
  await pWait(A, 'award-ready');
  await A.waitForFunction(() => !document.querySelector('.next2'), null, { timeout: 15000 });
  check('투표를 열어 둔 채 새 게임을 시작하면 투표가 자동으로 마감된다(결과는 남음)', !(await g(() => window.__solo.G.next.open)) && await g(() => Object.values(window.__solo.G.next.votes).join()) === 'yes' && (await tv.textContent('#nextBtn')).trim() === 'next?');
  check('시상식 버튼 → 발표 전 화면(1등은 아직 안 보인다)', (await tv.textContent('#dynView')).includes('시상식') && await tv.locator('.award-name').count() === 0);
  await shot(tv, '09-tv-award-ready');
  await next();
  await waitPhase('award-drum');
  check('발표하기 → 드럼롤', (await tv.textContent('.drum-text')).includes('두구두구') && await tv.locator('.award-name').count() === 0);
  await pWait(B, 'award-drum');
  await shot(tv, '09-tv-award-drum');
  await waitPhase('award-show');
  await sleep(900);
  check('드럼롤 뒤 솔로력 1등 한 명을 크게 공개(솔로력 115점)', (await tv.textContent('.award-name')).trim() === '불주먹' && (await tv.textContent('.award-label')).includes('1등') && (await tv.textContent('.award-sub')).replace(/\s+/g, ' ').includes('솔로력 115점'), (await tv.textContent('.award-sub')).replace(/\s+/g, ' ').trim());
  const big = await tv.evaluate(() => document.querySelector('.award-name').getBoundingClientRect().height / innerHeight);
  check('1등 이름이 화면에 크게 나온다', big > 0.12, `화면 높이의 ${(big * 100).toFixed(0)}%`);
  await pWait(A, 'award-show');
  check('1등 휴대폰에 축하와 점수, 다른 휴대폰에 1등 이름', (await A.textContent('#app')).includes('내가 1등') && (await A.textContent('.count-line')).replace(/\s+/g, ' ').includes('솔로력 115점') && (await B.textContent('.winner')).includes('불주먹') && !(await B.textContent('#app')).includes('내가 1등'));
  await shot(tv, '09-tv-award-show');
  await shot(A, '09-phone-award-winner');
  await next();
  await waitPhase('lobby');
  // 동점
  await g(() => { const s = window.__solo; const p = s.G.players.find((x) => x.name === '혼밥왕'); let left = 115 - p.score; while (left > 0) { const d = left >= 15 ? 15 : left >= 10 ? 10 : 5; s.adjust(p.id, d); left -= d; } });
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
  check('리셋 → 참가자·점수·게임 기록이 모두 지워진다', await g(() => !window.__solo.G.check && !window.__solo.G.talk && !window.__solo.G.bal && window.__solo.G.phase === 'lobby') && await tv.locator('#boardList li[data-pid]').count() === 0);
  check('리셋하면 2차 투표 결과도 지워진다', await g(() => JSON.stringify(window.__solo.G.next)) === '{"open":false,"votes":{}}');
  check('방 코드와 고친 문항은 그대로', await g(() => window.__solo.G.code) === code && await g(() => window.__solo.itemsOf('check').length) === 13 && await g(() => window.__solo.G.epoch) !== epoch);
  await A.waitForSelector('#nameForm', { timeout: 20000 });
  await A.waitForSelector('.reset-note');
  check('휴대폰은 첫 화면(이름 입력)으로 돌아가고 안내가 뜬다', (await A.textContent('.reset-note')).includes('새로 시작') && await A.inputValue('#nameInput') === '');
  await shot(A, '10-phone-after-reset');
  await A.fill('#nameInput', '불주먹');
  await A.click('#nameForm button');
  await A.waitForSelector('.rank-card', { timeout: 30000 });
  check('리셋 후 같은 이름으로 들어와도 솔로력 0점 · 솔로 인턴부터', (await A.textContent('.rank-title')).includes('솔로 인턴') && (await scores())['불주먹'] === 0);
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

  // ───────── 11. 예전(v1, 스티커 개수) 저장값으로 열렸을 때 ─────────
  step('11. 스티커 시절(v1) 저장값이 남은 TV 브라우저에서 새 버전을 열었을 때');
  await boardBtn('불주먹', 10).click(); // 10점(예전 값으로 치면 스티커가 남아 있는 참가자)
  await g(() => { window.__solo.G.started = true; window.__solo.sync(); });
  const talkCustom = await g(() => window.__solo.itemsOf('talk').length);
  await tv.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('solo-xmas-host-v2'));
    const c = JSON.parse(localStorage.getItem('solo-xmas-content-v2'));
    // 예전 버전이 남겼을 모양으로 되돌려 적는다: v1 · 스티커 수 · 패스 횟수 · 3/6/10장 기준 · 점수 없는 체크리스트
    const old = { ...s, v: 1, players: s.players.map((p) => ({ id: p.id, key: p.key, name: p.name, stickers: 7, rank: 2, connected: true, pass: 1 })) };
    localStorage.setItem('solo-xmas-host-v1', JSON.stringify(old));
    localStorage.setItem('solo-xmas-content-v1', JSON.stringify({ check: '고깃집 혼밥\n혼자 여행 (당일치기 / 1박 이상)', talk: c.talk, bal: c.bal, ranks: [3, 6, 10], talkNeed: 3 }));
    localStorage.removeItem('solo-xmas-host-v2');
    localStorage.removeItem('solo-xmas-content-v2');
  });
  await tv.reload();
  await tv.waitForFunction(() => window.__solo && window.__solo.G.players.filter((p) => p.connected).length === 1, null, { timeout: 60000 });
  const mig = await g(() => ({ code: window.__solo.G.code, v: window.__solo.G.v, needs: window.__solo.ranks().map((r) => r.need).join('/'), players: window.__solo.G.players.map((p) => `${p.name}:${p.score}:${p.rank}`).join(), check: window.__solo.itemsOf('check').length, pts: window.__solo.checkPts().join(), talk: window.__solo.itemsOf('talk').length, need3: window.__solo.needFor(7), keys: Object.keys(localStorage).filter((k) => k.startsWith('solo-xmas-host') || k.startsWith('solo-xmas-content')).sort().join() }));
  check('예전에 저장된 3 / 6 / 10 기준 대신 새 기본값 20 / 50 / 100점을 쓴다', mig.needs === '0/20/50/100', mig.needs);
  check('체크리스트도 새 기본 문항 12개(문항별 점수)로 바뀐다', mig.check === 12 && mig.pts === '5,5,5,5,10,10,10,10,10,15,15,15', `${mig.check}개 ${mig.pts}`);
  check('방 코드와 이미 입장한 참가자는 그대로(이름을 다시 묻지 않고 다시 붙는다), 점수는 0점부터', mig.code === code && mig.v === 2 && mig.players === '불주먹:0:0' && await A.locator('#nameForm').count() === 0, JSON.stringify(mig));
  check('고쳐 둔 토크 카드·"인정!" 기준은 이어받는다', mig.talk === talkCustom && mig.need3 === 3, `${mig.talk}장 · 인정 기준 ${mig.need3}명`);
  check('저장값은 새 키(v2)로만 남는다', mig.keys === 'solo-xmas-content-v2,solo-xmas-host-v2', mig.keys);
  await A.waitForFunction(() => window.__play.online && window.__play.S && window.__play.S.you.score === 0, null, { timeout: 30000 });
  check('휴대폰은 끊김 없이 0점 · 솔로 인턴으로 이어진다', (await A.textContent('.rank-stk')).replace(/\s+/g, ' ').trim() === '솔로력 0점' && (await A.textContent('.rank-title')).includes('솔로 인턴'));

  await T.finish();
} catch (e) {
  await T.finish(e);
}

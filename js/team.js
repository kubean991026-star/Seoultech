// 조 화면
import {
  db, signIn, configured, isDenied,
  doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, serverTimestamp,
} from './fb.js?v=20261223c';
import { $, el, toast, confirmBox, readHash, clearHash, normalizeCode, timeText, vibrate, charImg, normAnswer, compressImage } from './common.js?v=20261223c';
import { STATIONS, LANDMARKS, MAP_W, MAP_H, stationById, BEFORE_SCAN } from './stations.js?v=20261223c';
import { OPS, evaluate, renderValue, toText, cardLabel, autoArrange } from './expr.js?v=20261223c';
import { openScanner } from './scanner.js?v=20261223c';
import { openStoryViewer } from './storyview.js?v=20261223c';

const app = $('#app');
const S = {
  uid: null,
  teamId: null,
  teamName: '',
  progress: {},          // 장소ID → 진행 기록
  missions: {},          // 장소ID → 미션
  game: { finalOpen: false, allowConcat: false, notice: '', finalMode: 'auto' },
  final: null,
  view: 'map',           // 'map' | 'list'
  sheetSid: null,
  justStamped: null,
  revealSid: null,
  progressReady: null,
};

const STORY_KEY = 'technyong-story-seen';
const storySeen = () => { try { return localStorage.getItem(STORY_KEY) === '1'; } catch { return false; } };
const markStorySeen = () => { try { localStorage.setItem(STORY_KEY, '1'); } catch { /* 저장이 안 되는 브라우저 */ } };

boot();

// 인터넷이 끊기면 위에 알려주기 (다시 연결되면 저장이 자동으로 이어짐)
const offlineBar = el('div', { class: 'offline-bar', role: 'status', hidden: navigator.onLine },
  '인터넷 연결이 끊겼어요. 다시 연결되면 자동으로 이어져요.');
document.body.append(offlineBar);
addEventListener('online', () => { offlineBar.hidden = true; });
addEventListener('offline', () => { offlineBar.hidden = false; });

// 버튼을 누르면 바로 "보내는 중"으로 바꾸고, 실패하면 되돌리기 (두 번 누르기 방지)
async function busy(btn, text, fn) {
  const before = btn.textContent;
  btn.disabled = true;
  btn.textContent = text;
  try { await fn(); } catch (e) { btn.disabled = false; btn.textContent = before; throw e; }
}

// ---------------------------------------------------------------- 시작
async function boot() {
  if (!configured) { showMessage('아직 서버가 연결되지 않았어요. js/firebase-config.js에 Firebase 설정값을 넣어주세요.'); return; }
  const hash = readHash();
  clearHash();
  if (hash.s) sessionStorage.setItem('pendingScan', hash.s);
  try {
    S.uid = (await signIn()).uid;
  } catch {
    showMessage('인터넷 연결을 확인한 뒤 새로고침해 주세요.', true);
    return;
  }
  if (hash.j) await joinWithCheck(hash.j, false);
  if (hash.demo) { await enterDemoFromLink(hash.demo); return; }
  if (hash.k) toast('멘토용 링크예요. 멘토 화면은 mentor.html에서 열려요.');
  if (hash.fake) setTimeout(() => toast('앗, 가짜 QR이에요! 진짜 QR을 다시 찾아보세요.', 'error'), 600);

  let member = null;
  try { member = await getDoc(doc(db, 'members', S.uid)); } catch { /* 아래에서 처리 */ }
  if (!member?.exists()) { renderJoin(); return; }
  await enterTeam(member.data().teamId);
}

function showMessage(text, reload = false) {
  app.replaceChildren(el('div', { class: 'intro' }, el('h1', {}, '테크뇽의 전설'), el('p', { class: 'lead' }, text),
    reload ? el('button', { class: 'btn primary', onclick: () => location.reload() }, '새로고침') : null));
}

async function teamNameOf(id) {
  try { const t = await getDoc(doc(db, 'teams', id)); return t.exists() ? t.data().name : id; } catch { return id; }
}

// 이미 다른 조로 들어와 있으면 바꿀지 먼저 묻기 (다른 조 카드를 잘못 찍는 실수 막기)
async function joinWithCheck(payload, reload) {
  const newTeam = payload.slice(0, payload.indexOf('.'));
  let cur = null;
  try { cur = await getDoc(doc(db, 'members', S.uid)); } catch { /* 처음 들어오는 폰 */ }
  const curTeam = cur?.exists() ? cur.data().teamId : null;
  if (curTeam === newTeam) { toast(`이미 ${await teamNameOf(newTeam)}로 들어와 있어요.`); return; }
  if (curTeam) {
    const [a, b] = await Promise.all([teamNameOf(curTeam), teamNameOf(newTeam)]);
    const ok = await confirmBox({ title: `${b}로 바꿀까요?`, body: `지금 이 휴대폰은 ${a}예요. 다른 조의 카드를 잘못 찍었다면 취소하세요.`, ok: '바꾸기' });
    if (!ok) return;
  }
  await joinTeam(payload, reload);
}

async function joinTeam(payload, reload = true) {
  const dot = payload.indexOf('.');
  const teamId = payload.slice(0, dot);
  const secret = payload.slice(dot + 1);
  try {
    await setDoc(doc(db, 'members', S.uid), { teamId, secret, joinedAt: serverTimestamp() });
    if (reload) location.reload();
  } catch (e) {
    toast(isDenied(e) ? '조 QR이 올바르지 않아요. 운영진에게 알려주세요.' : '연결이 불안정해요. 다시 찍어주세요.', 'error');
  }
}

// ---------------------------------------------------------------- 입장 화면
function renderJoin() {
  app.replaceChildren(el('div', { class: 'intro' },
    charImg('c01', 'intro-art', '과잠을 입은 테크뇽'),
    el('h1', {}, '테크뇽의 전설'),
    el('p', { class: 'lead' }, '조 QR 카드를 찍으면 시작돼요.'),
    el('button', { class: 'btn primary block', onclick: () => scan('조 QR 카드 찍기', '조 QR 카드를 네모 안에 맞춰주세요') }, '조 QR 카드 찍기'),
    joinCodeBox(),
    el('ol', { class: 'steps3', 'aria-label': '진행 방법' },
      el('li', {}, '건물에 가서 QR 찍기'),
      el('li', {}, '미션하고 도장 받기'),
      el('li', {}, '조각으로 가장 큰 수 만들기')),
    el('button', { class: 'btn ghost', onclick: () => openStoryViewer({ doneLabel: '닫기' }) }, '전설 읽기'),
  ));
  if (!storySeen()) openStoryViewer({ doneLabel: '시작하기', onDone: markStorySeen });
}

// 체험 코드: 이 휴대폰만의 체험 조로 들어가기
async function joinDemo(code) {
  const teamId = `demo_${S.uid}`;
  try {
    await setDoc(doc(db, 'members', S.uid), { teamId, secret: code, joinedAt: serverTimestamp() });
  } catch { return false; }
  try { await setDoc(doc(db, 'teams', teamId), { name: '체험 조', no: 1000, demo: true }); } catch { /* 이미 있으면 그대로 */ }
  location.reload();
  return true;
}
// 운영진이 받은 체험 링크(#demo=코드)로 들어왔을 때
async function enterDemoFromLink(raw) {
  const code = normalizeCode(raw);
  let cur = null;
  try { cur = await getDoc(doc(db, 'members', S.uid)); } catch { /* 처음 들어오는 폰 */ }
  const curTeam = cur?.exists() ? cur.data().teamId : null;
  if (curTeam === `demo_${S.uid}`) { await enterTeam(curTeam); return; }
  if (curTeam) {
    const ok = await confirmBox({ title: '체험 화면으로 바꿀까요?', body: `지금 이 휴대폰은 ${await teamNameOf(curTeam)}로 들어와 있어요.`, ok: '체험하기' });
    if (!ok) { await enterTeam(curTeam); return; }
  }
  if (!(await joinDemo(code))) {
    toast('체험 링크가 맞지 않거나 체험 모드가 꺼져 있어요.', 'error');
    if (curTeam) await enterTeam(curTeam); else renderJoin();
  }
}

const isDemo = () => Boolean(S.teamId) && S.teamId === `demo_${S.uid}`;
const canFinal = () => S.game.finalOpen || isDemo();

function joinCodeBox() {
  const input = el('input', { type: 'text', autocomplete: 'off', maxlength: '8', placeholder: '입장 코드 6자리', 'aria-label': '입장 코드' });
  const go = el('button', { class: 'btn' }, '입장');
  go.addEventListener('click', async () => {
    const code = normalizeCode(input.value);
    if (!code) return;
    go.disabled = true; go.textContent = '확인 중…';
    try {
      const d = await getDoc(doc(db, 'joinCodes', code));
      if (d.exists()) { await joinWithCheck(`${d.data().teamId}.${d.data().secret}`, true); return; }
      if (await joinDemo(code)) return;
      toast('입장 코드가 맞지 않아요. 조 카드에 적힌 코드를 확인하세요.', 'error');
    } catch {
      toast('연결이 불안정해요. 다시 눌러주세요.', 'error');
    } finally { go.disabled = false; go.textContent = '입장'; }
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
  return el('details', { class: 'more' }, el('summary', {}, 'QR이 안 찍히나요? 코드로 들어가기'),
    el('div', { class: 'code-row', style: 'margin-top:8px' }, input, go));
}

// ---------------------------------------------------------------- 조 입장
async function enterTeam(teamId) {
  S.teamId = teamId;
  try {
    const t = await getDoc(doc(db, 'teams', teamId));
    S.teamName = t.exists() ? t.data().name : teamId;
  } catch { S.teamName = teamId; }
  renderShell();
  if (!storySeen()) openStoryViewer({ doneLabel: '지도 펼치기', onDone: markStorySeen });

  let resolveReady;
  S.progressReady = new Promise((r) => { resolveReady = r; });

  onSnapshot(query(collection(db, 'progress'), where('teamId', '==', teamId)), (snap) => {
    let stamped = null;
    let touchedOpen = false;
    for (const ch of snap.docChanges()) {
      const d = ch.doc.data({ serverTimestamps: 'estimate' });
      const sid = d.stationId;
      const before = S.progress[sid];
      if (sid === S.sheetSid) touchedOpen = true;
      if (ch.type === 'removed') { delete S.progress[sid]; continue; }
      S.progress[sid] = d;
      if (!S.missions[sid]) loadMission(sid);
      if (before && before.status !== 'approved' && d.status === 'approved') stamped = sid;
      if (before && before.status === 'requested' && d.status === 'scanned') {
        toast('멘토가 다시 해보라고 했어요.', 'error');
      }
    }
    resolveReady();
    refresh();
    if (stamped) {
      S.justStamped = stamped;
      vibrate([80, 60, 160]);
      openStation(stamped);
    } else if (touchedOpen && sheetEl) {
      renderSheet();
    }
  }, () => toast('기록을 불러오지 못했어요. 새로고침해 주세요.', 'error'));

  onSnapshot(doc(db, 'config', 'game'), (d) => {
    const wasOpen = S.game.finalOpen;
    S.game = { finalOpen: false, allowConcat: false, notice: '', finalMode: 'auto', ...(d.data() || {}) };
    if (!wasOpen && S.game.finalOpen && ui.bottom) toast('소원의 수식이 열렸어요. 아래 버튼을 눌러 만들어보세요.');
    refresh();
    if (finalView) renderFinal();
  });

  onSnapshot(doc(db, 'finals', teamId), (d) => {
    S.final = d.exists() ? d.data() : null;
    if (finalView) renderFinal();
  }, () => {});

  await S.progressReady;
  const pending = sessionStorage.getItem('pendingScan');
  if (pending) {
    sessionStorage.removeItem('pendingScan');
    handleStationPayload(pending);
  }
}

async function loadMission(sid, retry = 2) {
  try {
    const m = await getDoc(doc(db, 'missions', sid));
    if (m.exists()) {
      S.missions[sid] = m.data();
      refresh();
      if (S.sheetSid === sid && sheetEl) renderSheet();
      maybeAutoQr(sid);
    }
  } catch {
    // QR 기록이 서버에 막 저장되는 중이면 잠깐 뒤 다시 시도
    if (retry > 0 && S.progress[sid]) setTimeout(() => { if (!S.missions[sid]) loadMission(sid, retry - 1); }, 900);
  }
}

// ---------------------------------------------------------------- 상태 계산
const statusOf = (sid) => S.progress[sid]?.status || 'locked';

// 장소 하나의 단계: 0 QR 전, 1 미션 중, 2 확인 대기, 3 조각 고르기, 4 끝
function stepOf(sid) {
  const p = S.progress[sid];
  if (!p) return 0;
  if (p.status === 'scanned') return 1;
  if (p.status === 'requested') return 2;
  if (p.status === 'approved' && !p.choice) return 3;
  return 4;
}

function pieceOf(sid) {
  const p = S.progress[sid];
  const m = S.missions[sid];
  if (!p?.choice || !m) return null;
  const t = (p.chosenAt || p.approvedAt)?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  return p.choice === 'number'
    ? { sid, kind: 'num', value: String(m.number), t }
    : { sid, kind: 'op', value: m.op, t };
}

// 얻은 순서대로 정렬한 조각
function piecesInOrder() {
  return STATIONS.map((s) => pieceOf(s.id)).filter(Boolean).sort((a, b) => a.t - b.t);
}

const pieceName = (c) => (c.kind === 'num' ? `숫자 ${c.value}` : `기호 ${cardLabel(c)}`);

function chipOf(sid) {
  const step = stepOf(sid);
  if (step === 0) return { cls: 'todo', text: '아직' };
  if (step === 1) return { cls: 'active', text: '미션 중' };
  if (step === 2) return { cls: 'active', text: '확인 대기' };
  if (step === 3) return { cls: 'choose', text: '조각 고르기' };
  const c = pieceOf(sid);
  return { cls: 'done', text: c ? pieceName(c) : '완료' };
}

// 지도 번호 색: 조각을 얻은 곳은 숫자 조각이면 빨강, 기호 조각이면 파랑
function markerClass(sid) {
  const step = stepOf(sid);
  if (step === 0) return '';
  if (step < 4) return 'active';
  return S.progress[sid]?.choice === 'op' ? 'done op' : 'done num';
}

// ---------------------------------------------------------------- 메인 화면
const ui = {};
// 화면 구성: 얇은 머리(조, 진행, 범례) / 지도(화면을 꽉 채움, 한 곳만 스크롤) / 얇은 바닥(목록, QR, 조각)
// 장소 목록과 내 조각은 아래에서 올라오는 시트로 열려서 지도를 가리지 않아요.
function renderShell() {
  ui.teamTag = el('div', { class: 'tags' });
  ui.count = el('span', { class: 'count' });
  ui.bar = el('span');
  ui.notice = el('div', { class: 'notice-bar', hidden: true, role: 'status' });

  ui.markers = el('div');
  const canvas = el('div', { class: 'map-canvas', style: `aspect-ratio:${MAP_W} / ${MAP_H}` },
    el('img', { src: 'assets/map.webp', alt: '서울과기대 캠퍼스 고지도', draggable: 'false' }),
    ...LANDMARKS.map((l) => el('div', { class: 'landmark', style: pos(l) }, l.note)),
    ui.markers);
  ui.canvas = canvas;
  ui.mapScroll = el('div', { class: 'map-scroll', 'aria-label': '캠퍼스 지도. 밀어서 움직이고, 두 손가락으로 확대하거나 축소할 수 있어요' }, canvas);
  const zoomBtn = (label, aria, fn) => el('button', { 'aria-label': aria, onclick: fn }, label);
  ui.zoom = el('div', { class: 'zoom float' },
    zoomBtn('−', '지도 축소', () => zoomBy(1 / 1.4)),
    zoomBtn('+', '지도 확대', () => zoomBy(1.4)),
    zoomBtn('전체', '지도 전체 보기', () => zoomTo(fitWidth())));
  ui.nowBanner = el('button', { class: 'now-banner', hidden: true });
  ui.mapView = el('div', { class: 'view map-view' }, ui.mapScroll, ui.nowBanner, ui.zoom);

  ui.listBtn = el('button', { class: 'btn nav-btn', onclick: () => openDrawer('list') }, '장소 목록');
  ui.qrBtn = el('button', { class: 'btn primary qr-btn', onclick: () => scan() }, 'QR 찍기');
  ui.pieceBtn = el('button', { class: 'btn nav-btn piece-btn' });
  ui.bottom = el('nav', { class: 'bottom', 'aria-label': '주요 버튼' }, ui.listBtn, ui.qrBtn, ui.pieceBtn);

  app.replaceChildren(el('div', { class: 'team-app' },
    el('header', { class: 'topbar' },
      el('div', { class: 'top-row' },
        el('div', { class: 'who' }, el('strong', { class: 'team-name' }, S.teamName), ui.teamTag),
        el('button', { class: 'btn ghost small story-btn', onclick: () => openStoryViewer({ doneLabel: '닫기' }) }, '전설')),
      el('div', { class: 'progress-row' },
        ui.count,
        el('div', { class: 'bar', role: 'progressbar', 'aria-label': '찾은 조각' }, ui.bar),
        el('span', { class: 'legend', 'aria-hidden': 'true' },
          el('span', {}, el('i', { class: 'l-todo' }), '아직'),
          el('span', {}, el('i', { class: 'l-active' }), '진행'),
          el('span', {}, el('i', { class: 'l-num' }), '숫자'),
          el('span', {}, el('i', { class: 'l-op' }), '기호')))),
    ui.notice,
    ui.mapView,
    ui.bottom));

  setupPinch();
  requestAnimationFrame(() => {
    ui.mapScroll.scrollLeft = (ui.mapScroll.scrollWidth - ui.mapScroll.clientWidth) / 2;
    ui.mapScroll.scrollTop = (ui.mapScroll.scrollHeight - ui.mapScroll.clientHeight) / 2;
  });
  refresh();
}

// ---------------------------------------------------------------- 아래에서 올라오는 시트 (장소 목록, 내 조각)
let drawer = null;
let drawerKind = null;
function openDrawer(kind) {
  drawerKind = kind;
  if (!drawer) {
    drawer = el('div', { class: 'drawer', role: 'dialog', 'aria-modal': 'true' });
    const wrap = el('div', { class: 'drawer-wrap', onclick: (e) => { if (e.target === wrap) closeDrawer(); } }, drawer);
    document.body.append(wrap);
  }
  renderDrawer();
}
function closeDrawer() {
  drawer?.parentElement.remove();
  drawer = null;
  drawerKind = null;
}
function renderDrawer() {
  if (!drawer) return;
  const head = (title) => el('div', { class: 'drawer-head' }, el('span', { class: 'grip', 'aria-hidden': 'true' }),
    el('h2', {}, title), el('button', { class: 'close-x drawer-close', 'aria-label': '닫기', onclick: closeDrawer }, '×'));
  if (drawerKind === 'list') {
    drawer.replaceChildren(
      head('장소 목록'),
      el('p', { class: 'help' }, '돌아보는 순서는 자유예요. 장소를 누르면 할 일이 나와요.'),
      isDemo() ? el('div', { class: 'demo-row' }, el('span', {}, '체험 모드: QR 없이 열고 직접 승인할 수 있어요.'),
        el('button', { class: 'btn small ghost', onclick: demoReset }, '처음부터')) : '',
      el('ol', { class: 'journey' }, ...STATIONS.map((s) => {
        const chip = chipOf(s.id);
        const step = stepOf(s.id);
        return el('li', { class: step === 4 ? 'done' : step > 0 ? 'active' : '' },
          el('button', { onclick: () => { closeDrawer(); openStation(s.id); } },
            el('span', { class: 'num' }, String(s.no)),
            el('span', {}, el('span', { class: 'name' }, s.name), el('span', { class: 'place' }, s.place)),
            el('span', { class: `chip ${chip.cls}` }, chip.text)));
      })));
    return;
  }
  // 내 조각: 얻은 순서대로, 자동 방식이면 지금까지의 수식도 미리 보여줌
  const pieces = piecesInOrder();
  const preview = S.game.finalMode !== 'free' && pieces.length ? autoArrange(pieces) : null;
  drawer.replaceChildren(
    head('내 조각'),
    el('p', { class: 'help' }, pieces.length ? '얻은 순서대로 놓여 있어요.' : '도장을 받으면 여기에 조각이 모여요.'),
    el('div', { class: 'hand' }, ...pieces.map((c) => el('span', { class: `card ${c.kind === 'op' ? 'op' : ''}` }, cardLabel(c),
      el('span', { class: 'from' }, stationById[c.sid].name)))),
    preview && preview.used.length ? el('p', { class: 'help', style: 'margin-top:14px' },
      `지금까지 이어지는 수식: ${preview.used.map(cardLabel).join(' ')}`) : '',
    canFinal() ? el('button', { class: 'btn seal block', style: 'margin-top:12px', onclick: () => { closeDrawer(); openFinal(); } }, '소원의 수식 만들기') : '');
}

// ---------------------------------------------------------------- 지도 확대/축소
// 지도 그림 너비(px)를 바꾸는 방식이라 도장 표시는 항상 같은 크기로 보여요.
const MAX_W = 2400;
let mapW = 1000;
const fitWidth = () => {
  const sc = ui.mapScroll;
  return Math.min(sc.clientWidth, sc.clientHeight * MAP_W / MAP_H);
};
function zoomTo(w, fx, fy) {
  const sc = ui.mapScroll;
  const next = Math.max(fitWidth(), Math.min(MAX_W, w));
  // 손가락 사이(없으면 화면 가운데)를 기준으로 확대
  if (fx == null) { fx = sc.clientWidth / 2; fy = sc.clientHeight / 2; }
  const offX = ui.canvas.offsetLeft;
  const offY = ui.canvas.offsetTop;
  const cx = (sc.scrollLeft + fx - offX) / mapW;
  const cy = (sc.scrollTop + fy - offY) / mapW;
  mapW = next;
  ui.canvas.style.width = `${next}px`;
  sc.scrollLeft = cx * next + ui.canvas.offsetLeft - fx;
  sc.scrollTop = cy * next + ui.canvas.offsetTop - fy;
}
const zoomBy = (k) => zoomTo(mapW * k);

function setupPinch() {
  const sc = ui.mapScroll;
  let start = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = (t) => {
    const r = sc.getBoundingClientRect();
    return [(t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top];
  };
  sc.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) start = { d: dist(e.touches), w: mapW };
  }, { passive: true });
  sc.addEventListener('touchmove', (e) => {
    if (!start || e.touches.length !== 2) return;
    e.preventDefault();
    const [x, y] = mid(e.touches);
    zoomTo(start.w * dist(e.touches) / start.d, x, y);
  }, { passive: false });
  sc.addEventListener('touchend', (e) => { if (e.touches.length < 2) start = null; });
  // 아이폰 사파리: 페이지 전체가 확대되지 않게
  sc.addEventListener('gesturestart', (e) => e.preventDefault());
  // 노트북 트랙패드 핀치(Ctrl+휠)
  sc.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const r = sc.getBoundingClientRect();
    zoomTo(mapW * Math.exp(-e.deltaY / 200), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
}

// 운영진이 정한 집결 시각까지 남은 시간
function gatherText() {
  const t = S.game.gatherAt;
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return '';
  const [h, m] = t.split(':').map(Number);
  const target = new Date(); target.setHours(h, m, 0, 0);
  const min = Math.ceil((target - Date.now()) / 60000);
  if (min <= 0) return '집결 시간이에요. 어의관으로 오세요';
  if (min >= 60) return `${t}까지 어의관 집결`;
  return `어의관 집결까지 ${min}분`;
}
setInterval(() => { if (ui.count) refresh(); }, 30000);

async function demoReset() {
  const ok = await confirmBox({ title: '체험을 처음부터 할까요?', body: '이 휴대폰의 체험 기록(도장, 조각, 제출한 수식)이 모두 지워져요.', ok: '처음부터', danger: true });
  if (!ok) return;
  try {
    await Promise.all([
      ...Object.keys(S.progress).map((sid) => deleteDoc(doc(db, 'progress', `${S.teamId}_${sid}`))),
      S.final ? deleteDoc(doc(db, 'finals', S.teamId)) : null,
    ]);
    toast('처음부터 다시 시작해요');
  } catch { toast('지우지 못했어요. 다시 눌러주세요.', 'error'); }
}


function pos(p) {
  return `left:${(p.x / MAP_W * 100).toFixed(2)}%;top:${(p.y / MAP_H * 100).toFixed(2)}%`;
}

function refresh() {
  if (!ui.markers) return;
  const done = STATIONS.filter((s) => stepOf(s.id) === 4).length;
  ui.count.replaceChildren('찾은 조각 ', el('b', {}, String(done)), ` / ${STATIONS.length}`);
  ui.bar.style.width = `${(done / STATIONS.length) * 100}%`;
  const clock = done === STATIONS.length ? '모두 찾았어요, 어의관으로' : gatherText();
  ui.teamTag.replaceChildren(
    isDemo() ? el('span', { class: 'tag demo', title: '운영진 화면에서는 이 글자로 구분돼요' }, `체험 ${S.uid.slice(-4).toUpperCase()}`) : '',
    clock ? el('span', { class: 'tag clock' }, clock) : '');

  ui.notice.hidden = !S.game.notice;
  ui.notice.textContent = S.game.notice || '';

  ui.markers.replaceChildren(...STATIONS.flatMap((s) => s.spots.map((p) => el('button', {
    class: `marker ${markerClass(s.id)}`, style: pos(p),
    'aria-label': `${s.no}번 ${s.name}, ${chipOf(s.id).text}`,
    onclick: () => openStation(s.id),
  }, el('span', { class: 'disc' }, String(s.no)), p.label ? el('span', { class: 'label' }, p.label) : null))));

  // 하다 만 장소가 있으면 지도 위에 바로가기
  const current = STATIONS.find((s) => [1, 2, 3].includes(stepOf(s.id)));
  ui.nowBanner.hidden = !current;
  if (current) {
    const msg = { 1: '미션 중이에요', 2: '확인을 기다려요', 3: '조각을 골라주세요' }[stepOf(current.id)];
    ui.nowBanner.replaceChildren(el('span', {}, el('b', {}, current.name), ` ${msg}`), el('span', { 'aria-hidden': 'true' }, '열기'));
    ui.nowBanner.onclick = () => openStation(current.id);
  }

  const n = piecesInOrder().length;
  if (canFinal()) {
    ui.pieceBtn.className = 'btn seal nav-btn piece-btn';
    ui.pieceBtn.replaceChildren('소원의 수식');
    ui.pieceBtn.onclick = openFinal;
  } else {
    ui.pieceBtn.className = 'btn nav-btn piece-btn';
    ui.pieceBtn.replaceChildren('내 조각 ', el('b', { class: 'piece-count' }, String(n)));
    ui.pieceBtn.onclick = () => openDrawer('pieces');
  }
  if (drawer) renderDrawer();
}

// ---------------------------------------------------------------- QR
function scan(title = '건물 QR 찍기', hint = '건물에 붙은 QR을 네모 안에 맞춰주세요') {
  openScanner({ title, hint, onResult: handleQrText });
}

async function handleQrText(text) {
  const h = readHash(text);
  if (h.j) { await joinWithCheck(h.j, true); return; }
  if (h.s) {
    if (!S.teamId) { toast('먼저 조 QR 카드를 찍어주세요.', 'error'); return; }
    handleStationPayload(h.s);
    return;
  }
  if (h.k) { toast('멘토용 QR이에요. 건물 QR을 찍어주세요.', 'error'); return; }
  if (h.fake) { vibrate([60, 40, 60]); toast('앗, 가짜 QR이에요! 진짜 QR을 다시 찾아보세요.', 'error'); return; }
  toast('테크뇽의 전설 QR이 아니에요.', 'error');
}

function handleStationPayload(payload) {
  const dot = payload.indexOf('.');
  scanStation(payload.slice(0, dot), payload.slice(dot + 1));
}

async function scanStation(sid, code) {
  if (!stationById[sid]) { toast('이 QR은 투어 장소가 아니에요.', 'error'); return; }
  await S.progressReady;
  if (S.progress[sid]) { openStation(sid); return; }
  try {
    await setDoc(doc(db, 'progress', `${S.teamId}_${sid}`), {
      teamId: S.teamId, stationId: sid, status: 'scanned',
      scanCode: normalizeCode(code), scannedAt: serverTimestamp(),
    });
    vibrate(60);
    S.revealSid = sid;
    await loadMission(sid);
    openStation(sid);
    maybeAutoQr(sid);
  } catch (e) {
    try {
      const existing = await getDoc(doc(db, 'progress', `${S.teamId}_${sid}`));
      if (existing.exists()) { S.progress[sid] = existing.data(); refresh(); openStation(sid); return; }
    } catch { /* 무시 */ }
    toast(isDenied(e) ? '코드가 맞지 않아요. 다시 확인해 주세요.' : '연결이 불안정해요. 잠시 후 다시 시도하세요.', 'error');
  }
}

// ---------------------------------------------------------------- 장소 시트
let sheetEl = null;
let captchaState = null;
let pick = null; // 조각 고르기에서 누른 것

function openStation(sid) {
  if (S.sheetSid !== sid) { captchaState = null; pick = null; }
  S.sheetSid = sid;
  if (!sheetEl) {
    sheetEl = el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' });
    const wrap = el('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === wrap) closeSheet(); } }, sheetEl);
    document.body.append(wrap);
  }
  renderSheet();
}

function closeSheet() {
  sheetEl?.parentElement.remove();
  sheetEl = null;
  S.sheetSid = null;
  captchaState = null;
  pick = null;
}

function stepper(step) {
  // 0 QR 찍기 → 1 미션 → 2 도장(멘토 확인) → 3 조각 고르기 → 4 끝
  const names = ['QR 찍기', '미션', '도장', '조각'];
  return el('ol', { class: 'stepper', 'aria-label': '진행 단계' }, ...names.map((n, i) => el('li', {
    class: i < step ? 'done' : i === step ? 'now' : '',
    'aria-current': i === step ? 'step' : null,
  }, n)));
}

function renderSheet() {
  const sid = S.sheetSid;
  const s = stationById[sid];
  const p = S.progress[sid];
  const m = S.missions[sid];
  const step = stepOf(sid);
  const parts = [
    el('div', { class: 'sheet-head' },
      el('div', {}, el('div', { class: 'route' }, `${s.no}번 장소`), el('h2', {}, s.name), el('div', { class: 'help' }, s.place)),
      el('button', { class: 'close-x', 'aria-label': '닫기', onclick: closeSheet }, '×')),
    stepper(step),
  ];

  if (step === 0) {
    const input = el('input', { type: 'text', autocomplete: 'off', maxlength: '8', placeholder: '코드 6자리', 'aria-label': 'QR 아래 코드' });
    parts.push(
      el('p', {}, BEFORE_SCAN[sid] || '이 장소에 도착하면 건물에 붙은 QR을 찍으세요. 미션이 열려요.'),
      isDemo() ? el('button', { class: 'btn seal block', onclick: (e) => demoOpen(sid, e.currentTarget) }, 'QR 없이 열기 (체험)') : null,
      el('button', { class: `btn ${isDemo() ? '' : 'primary '}block`, onclick: () => { closeSheet(); scan(); } }, 'QR 찍기'),
      el('details', { class: 'more' }, el('summary', {}, '카메라가 안 되나요?'),
        el('p', { class: 'help', style: 'margin:6px 0 8px' }, 'QR 아래에 적힌 코드 6자리를 입력하세요.'),
        el('div', { class: 'code-row' }, input,
          el('button', { class: 'btn', onclick: async (e) => {
            const btn = e.currentTarget;
            if (!input.value.trim()) return;
            btn.disabled = true; btn.textContent = '확인 중…';
            await scanStation(sid, input.value);
            btn.disabled = false; btn.textContent = '확인';
          } }, '확인'))),
    );
  }

  if (step === 1) {
    if (p.rejectedAt) parts.push(el('p', { class: 'alert', role: 'alert' }, m?.type === 'photo' ? '사진이 미션과 맞지 않아요. 다시 찍어서 올려주세요.' : '멘토가 다시 해보라고 했어요. 미션을 한 번 더 확인하세요.'));
    parts.push(missionBox(sid, m));
    const type = m?.type || 'mentor';
    if (type === 'captcha') parts.push(captchaBox(sid, m), fallbackRequest(sid));
    else if (type === 'quiz') parts.push(quizBox(sid), fallbackRequest(sid));
    else if (type === 'photo') parts.push(photoBox(sid));
    else if (type === 'scan') parts.push(el('button', { class: 'btn seal block', onclick: (e) => approveByQr(sid, e.currentTarget) }, '도장 받기'));
    else {
      parts.push(
        el('button', { class: 'btn seal block', onclick: (e) => requestApproval(sid, e.currentTarget) }, '멘토에게 확인 요청'),
        el('p', { class: 'help' }, '미션을 마쳤으면 누르고, 멘토에게 화면을 보여주세요.'),
        isDemo() ? el('button', { class: 'btn block', onclick: (e) => demoApprove(sid, e.currentTarget) }, '멘토 대신 승인하기 (체험)') : null,
      );
    }
    if (isDemo() && (type === 'captcha' || type === 'quiz')) parts.push(el('button', { class: 'btn block', onclick: (e) => demoApprove(sid, e.currentTarget) }, '정답 없이 승인하기 (체험)'));
  }

  if (step === 2) {
    const wait = m?.type === 'photo' ? '운영진이 사진을 확인하는 중이에요. 확인되면 도장이 찍혀요.'
      : m?.type === 'quiz' || m?.type === 'captcha' ? '운영진 확인을 기다리는 중이에요.'
        : '멘토 확인을 기다리는 중이에요. 멘토에게 이 화면을 보여주세요.';
    parts.push(missionBox(sid, m),
      m?.type === 'photo' ? sentPhoto(sid) : null,
      el('div', { class: 'status-box', role: 'status' }, el('span', { class: 'dot' }), wait),
      isDemo() ? el('button', { class: 'btn block', onclick: (e) => demoApprove(sid, e.currentTarget) }, '멘토 대신 승인하기 (체험)') : null);
  }

  if (step === 3) {
    const celebrate = S.justStamped === sid;
    S.justStamped = null;
    parts.push(el('div', { class: 'reveal-stage' }, bldgImg(sid),
      el('div', { class: 'stamp-stage' },
        celebrate ? charImg('b11', 'stamp-char', '기뻐하는 테크뇽') : null,
        el('div', { class: 'big-seal' + (celebrate ? ' stamp-in' : '') }, '통', el('br'), '과')),
      el('h3', { class: 'reveal-title' }, '뿔 조각이 모습을 드러냈어요')));
    parts.push(chooseBox(sid, m));
  }

  if (step === 4) {
    const c = pieceOf(sid);
    const flip = S.justPicked === sid;
    if (flip) S.justPicked = null;
    parts.push(
      el('div', { class: 'reveal-stage' }, bldgImg(sid), el('div', { class: 'stamp-stage' }, el('div', { class: 'big-seal' }, '통', el('br'), '과'))),
      el('div', { class: 'inline', style: 'display:flex;gap:12px;align-items:center;justify-content:center' },
        el('span', {}, '가져간 조각'),
        c ? el('span', { class: `card ${c.kind === 'op' ? 'op' : ''}${flip ? ' flip-in' : ''}` }, cardLabel(c)) : null),
      el('button', { class: 'btn block', onclick: closeSheet }, '지도로 돌아가기'),
    );
  }
  sheetEl.replaceChildren(...parts.filter(Boolean));
}

// 그 장소 건물 그림 (뒤에 흐리게)
function bldgImg(sid) {
  return el('img', { class: 'bldg-bg', src: `assets/bldg/${sid}.webp`, alt: '', 'aria-hidden': 'true' });
}

function missionBox(sid, m) {
  const reveal = S.revealSid === sid;
  S.revealSid = null;
  if (!m) return el('div', { class: 'mission' }, el('p', { class: 'help' }, '미션을 불러오는 중이에요…'));
  return el('div', { class: 'mission' + (reveal ? ' reveal' : '') },
    el('h3', {}, m.title || '미션'),
    m.text ? el('p', {}, m.text) : el('p', { class: 'help' }, '멘토의 안내를 따라주세요.'));
}

// QR 찾기 미션은 QR을 찍고 미션을 불러오는 순간 자동으로 도장 (한 번만 시도)
const autoQrTried = new Set();
function maybeAutoQr(sid) {
  if (autoQrTried.has(sid) || isDemo()) return;
  if (S.missions[sid]?.type !== 'scan' || S.progress[sid]?.status !== 'scanned') return;
  autoQrTried.add(sid);
  approveByQr(sid);
}

// QR 찾기 미션: 진짜 QR을 찍었으면 바로 도장
async function approveByQr(sid, btn) {
  const run = () => updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), { status: 'approved', approvedAt: serverTimestamp(), approvedBy: 'qr' });
  try {
    if (btn) await busy(btn, '도장 받는 중…', run); else await run();
    toast('진짜 QR을 찾았어요!');
  } catch { toast('도장을 받지 못했어요. 아래 "도장 받기"를 눌러주세요.', 'error'); }
}

async function demoOpen(sid, btn) {
  try {
    await busy(btn, '여는 중…', () => setDoc(doc(db, 'progress', `${S.teamId}_${sid}`), {
      teamId: S.teamId, stationId: sid, status: 'scanned', scannedAt: serverTimestamp(),
    }));
    S.revealSid = sid;
    await loadMission(sid);
  } catch { toast('열지 못했어요. 체험 모드가 꺼졌는지 운영진에게 물어보세요.', 'error'); }
}

async function demoApprove(sid, btn) {
  try {
    await busy(btn, '승인하는 중…', () => updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), {
      status: 'approved', approvedAt: serverTimestamp(), approvedBy: 'demo',
    }));
  } catch { toast('승인하지 못했어요. 다시 눌러주세요.', 'error'); }
}

async function requestApproval(sid, btn) {
  try {
    await busy(btn, '보내는 중…', () => updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), { status: 'requested', requestedAt: serverTimestamp() }));
  } catch {
    toast('요청을 보내지 못했어요. 다시 눌러주세요.', 'error');
  }
}

// 고르기 전에는 무엇이 나올지 보이지 않아요. 고른 뒤에 공개돼요.
function chooseBox(sid, m) {
  if (!m) return el('p', { class: 'help' }, '조각을 불러오는 중이에요…');
  const take = el('button', { class: 'btn primary block', disabled: !pick },
    pick === 'number' ? '숫자 조각 가져가기' : pick === 'op' ? '기호 조각 가져가기' : '조각을 하나 고르세요');
  take.addEventListener('click', async () => {
    if (!pick) return;
    try {
      S.justPicked = sid;
      await busy(take, '가져가는 중…', () => updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), { choice: pick, chosenAt: serverTimestamp() }));
    } catch {
      S.justPicked = null;
      toast('이미 다른 조원이 골랐거나 연결이 끊겼어요.', 'error');
    }
  });
  const option = (kind, label, cls) => el('button', {
    class: cls, 'aria-pressed': String(pick === kind),
    onclick: () => { pick = kind; renderSheet(); },
  }, el('span', { class: 'big' }, '?'), el('span', {}, label));
  return el('div', { style: 'display:grid;gap:12px' },
    el('p', {}, '숫자 조각과 기호 조각 중 하나만 가져갈 수 있어요. 무엇이 나올지는 고른 뒤에 공개되고, 바꿀 수 없어요.'),
    el('div', { class: 'choose' },
      option('number', '숫자 조각', 'num'),
      option('op', '기호 조각', 'op')),
    take);
}

// 자동 승인 미션이 안 될 때 운영진에게 넘기기
function fallbackRequest(sid) {
  return el('details', { class: 'more' }, el('summary', {}, '정답이 맞는데 안 되나요?'),
    el('p', { class: 'help', style: 'margin:6px 0 8px' }, '운영진에게 확인을 요청하면 직접 보고 승인해줘요.'),
    el('button', { class: 'btn block', onclick: (e) => requestApproval(sid, e.currentTarget) }, '운영진에게 확인 요청'));
}

// 퀴즈(단답형) 미션: 정답 목록 중 하나와 같으면 바로 도장
let quizLock = 0;
const quizDraft = {}; // 화면이 다시 그려져도 쓰던 답이 지워지지 않게
function quizBox(sid) {
  const input = el('input', { type: 'text', autocomplete: 'off', placeholder: '정답 입력', 'aria-label': '정답', value: quizDraft[sid] || '' });
  input.addEventListener('input', () => { quizDraft[sid] = input.value; });
  const left = Math.ceil((quizLock - Date.now()) / 1000);
  const go = el('button', { class: 'btn seal', disabled: left > 0 }, left > 0 ? `${left}초` : '정답 확인');
  const submit = async () => {
    const answer = normAnswer(input.value);
    if (!answer) return;
    try {
      await busy(go, '확인 중…', () => updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), {
        status: 'approved', approvedAt: serverTimestamp(), approvedBy: 'quiz', quizAnswer: answer,
      }));
    } catch (e) {
      if (isDenied(e)) {
        quizLock = Date.now() + 5000;
        toast('정답이 아니에요. 다시 생각해보세요.', 'error');
        const t = setInterval(() => { if (!sheetEl || Date.now() > quizLock) clearInterval(t); if (sheetEl) renderSheet(); }, 1000);
      } else toast('연결이 불안정해요. 다시 눌러주세요.', 'error');
    }
  };
  go.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  return el('div', { style: 'display:grid;gap:8px' },
    el('div', { class: 'code-row' }, input, go),
    el('p', { class: 'help' }, '띄어쓰기는 달라도 괜찮아요.'));
}

// 사진 미션: 찍어서 올리면 운영진이 확인하고 승인
let photoDraft = null;
function photoBox(sid) {
  const file = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
  file.addEventListener('change', async () => {
    if (!file.files[0]) return;
    try { photoDraft = { sid, data: await compressImage(file.files[0]) }; renderSheet(); }
    catch { toast('사진을 읽지 못했어요. 다시 찍어주세요.', 'error'); }
  });
  const draft = photoDraft?.sid === sid ? photoDraft.data : null;
  const send = el('button', { class: 'btn seal block' }, '운영진에게 보내기');
  send.addEventListener('click', async () => {
    try {
      await busy(send, '보내는 중…', async () => {
        await setDoc(doc(db, 'photos', `${S.teamId}_${sid}`), { teamId: S.teamId, stationId: sid, data: draft, at: serverTimestamp() });
        await updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), { status: 'requested', requestedAt: serverTimestamp() });
      });
      photoDraft = null;
    } catch { toast('사진을 보내지 못했어요. 다시 눌러주세요.', 'error'); }
  });
  return el('div', { style: 'display:grid;gap:10px' },
    file,
    draft ? el('img', { class: 'photo-preview', src: draft, alt: '올릴 사진' }) : null,
    el('button', { class: `btn ${draft ? '' : 'seal '}block`, onclick: () => file.click() }, draft ? '다시 찍기' : '사진 찍기'),
    draft ? send : el('p', { class: 'help' }, '미션 사진을 찍어서 보내면 운영진이 확인하고 도장을 찍어줘요.'),
    isDemo() ? el('button', { class: 'btn block', onclick: (e) => demoApprove(sid, e.currentTarget) }, '운영진 대신 승인하기 (체험)') : null);
}

function sentPhoto(sid) {
  const img = el('img', { class: 'photo-preview', alt: '보낸 사진' });
  getDoc(doc(db, 'photos', `${S.teamId}_${sid}`)).then((d) => { if (d.exists()) img.src = d.data().data; else img.remove(); }).catch(() => img.remove());
  return img;
}

// 그림 찾기 미션
function captchaBox(sid, m) {
  if (!captchaState) captchaState = { open: false, picked: new Set(), lockUntil: 0 };
  const cs = captchaState;
  if (!cs.open) {
    return el('button', { class: 'robot-check', onclick: () => { cs.open = true; renderSheet(); } },
      el('span', { class: 'box' }), '나는 테크뇽이 아닙니다');
  }
  const tiles = (m.captcha?.tiles || []).slice(0, 9);
  const left = Math.ceil((cs.lockUntil - Date.now()) / 1000);
  const submit = el('button', { class: 'btn water small', disabled: left > 0 || !cs.picked.size }, left > 0 ? `${left}초 뒤 다시` : '확인');
  submit.addEventListener('click', async () => {
    const answer = [...cs.picked].sort((a, b) => a - b).join(',');
    submit.disabled = true;
    try {
      await updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), {
        status: 'approved', approvedAt: serverTimestamp(), approvedBy: 'captcha', captchaAnswer: answer,
      });
    } catch (e) {
      if (isDenied(e)) {
        cs.picked.clear();
        cs.lockUntil = Date.now() + 15000;
        const t = setInterval(() => { if (!sheetEl || Date.now() > cs.lockUntil) clearInterval(t); if (sheetEl) renderSheet(); }, 1000);
      } else toast('연결이 불안정해요. 다시 눌러주세요.', 'error');
      renderSheet();
    }
  });
  return el('div', { class: 'captcha' },
    el('div', { class: 'prompt' }, m.captcha?.prompt || '알맞은 그림을 모두 고르세요'),
    el('div', { class: 'grid' }, ...tiles.map((src, i) => el('button', {
      class: 'tile' + (cs.picked.has(i) ? ' on' : ''), 'aria-pressed': String(cs.picked.has(i)), 'aria-label': `${i + 1}번 그림`,
      onclick: () => { cs.picked.has(i) ? cs.picked.delete(i) : cs.picked.add(i); renderSheet(); },
    }, el('img', { src, alt: '' })))),
    left > 0 ? el('p', { class: 'err', role: 'alert', style: 'padding:8px 12px 0' }, '틀렸어요. 그림을 다시 살펴보고 15초 뒤에 다시 골라주세요.') : null,
    el('div', { class: 'foot' }, el('small', {}, '해당하는 그림을 모두 고르고 확인을 누르세요.'), submit));
}

// ---------------------------------------------------------------- 소원의 수식
let finalView = null;
let order = null;

function ownedPieces() {
  return piecesInOrder();
}

function openFinal() {
  if (!canFinal()) return;
  const owned = new Set(ownedPieces().map((c) => c.sid));
  order = (S.final?.order || []).filter((sid) => owned.has(sid));
  finalView = el('div', { class: 'final', role: 'dialog', 'aria-modal': 'true', 'aria-label': '소원의 수식' });
  document.body.append(finalView);
  renderFinal();
}

function closeFinal() { finalView?.remove(); finalView = null; }

// 얻은 순서대로 자동으로 만들어지는 수식 (운영진 화면에서 방식을 고를 수 있어요)
function renderAutoFinal() {
  const pieces = ownedPieces();
  const { used, dropped } = autoArrange(pieces);
  const res = used.length ? evaluate(used, { allowConcat: false }) : null;
  const result = el('div', { class: 'result', 'aria-live': 'polite' });
  if (!res) result.append(el('span', { class: 'help' }, '숫자 조각이 하나도 없어서 수식을 만들 수 없어요.'));
  else if (res.ok) result.append(el('span', { class: 'help' }, '답'), renderValue(res.value));
  else result.append(el('span', { class: 'err' }, res.error));

  const submit = el('button', { class: 'btn seal block', disabled: !(res && res.ok) }, S.final ? '소원을 빌었어요' : '이 수식으로 소원 빌기');
  if (S.final) submit.disabled = true;
  submit.addEventListener('click', async () => {
    try {
      await busy(submit, '소원을 비는 중…', () => setDoc(doc(db, 'finals', S.teamId), { order: used.map((c) => c.sid), valueText: toText(res.value), submittedAt: serverTimestamp(), submittedBy: S.uid }));
      openStoryViewer({ epilogue: true, doneLabel: '닫기' });
    } catch (e) {
      toast(isDenied(e) ? '아직 소원의 수식이 열리지 않았어요.' : '연결이 불안정해요. 다시 눌러주세요.', 'error');
    }
  });
  const card = (c, cls = '') => el('span', { class: `card ${c.kind === 'op' ? 'op' : ''} ${cls}` }, cardLabel(c),
    el('span', { class: 'from' }, stationById[c.sid].name));
  finalView.replaceChildren(...[
    el('div', { class: 'row-head' }, el('h2', {}, '소원의 수식'), el('button', { class: 'close-x', 'aria-label': '닫기', onclick: closeFinal }, '×')),
    el('p', { class: 'quote-line' }, '"어떤 순서로 모으느냐에 따라 답이 완전히 달라진다는 걸."', el('span', {}, ' 왝슨')),
    el('p', { class: 'help' }, '조각을 얻은 순서대로 숫자와 기호가 번갈아 이어져요. 짝이 맞지 않아 남는 조각은 빠져요.'),
    el('div', { class: 'expr auto', 'aria-label': '소원의 수식' }, ...(used.length ? used.map((c) => card(c)) : [el('span', { class: 'placeholder' }, '아직 이을 조각이 없어요')])),
    result,
    dropped.length ? el('div', { style: 'display:grid;gap:8px' }, el('p', { class: 'help' }, '빠진 조각'),
      el('div', { class: 'hand', style: 'display:flex;flex-wrap:wrap;gap:8px;padding-bottom:18px' }, ...dropped.map((c) => card(c, 'used')))) : null,
    submit,
    S.final ? el('p', { class: 'submitted' }, `빈 소원의 답: ${S.final.valueText}`, S.final.submittedAt ? ` (${timeText(S.final.submittedAt)})` : '') : null,
    el('details', { class: 'more' }, el('summary', {}, '계산 규칙'),
      el('div', { class: 'rules', style: 'margin-top:6px' },
        el('p', {}, '^가 있으면 가장 먼저, 그다음 ×와 ÷, 마지막으로 +와 −를 계산해요. 괄호는 없어요.'),
        el('p', {}, '답이 같으면 마지막 조각을 먼저 얻은 조가 앞서요.'))),
  ].filter(Boolean));
}

function renderFinal() {
  if (!finalView) return;
  if (S.game.finalMode !== 'free') { renderAutoFinal(); return; }
  const pieces = ownedPieces();
  const bySid = Object.fromEntries(pieces.map((c) => [c.sid, c]));
  order = order.filter((sid) => bySid[sid]);
  const cards = order.map((sid) => bySid[sid]);
  const res = cards.length ? evaluate(cards, { allowConcat: S.game.allowConcat }) : null;

  const result = el('div', { class: 'result', 'aria-live': 'polite' });
  if (!res) result.append(el('span', { class: 'help' }, '아래 조각을 순서대로 누르면 수식이 만들어져요.'));
  else if (res.ok) result.append(el('span', { class: 'help' }, '답'), renderValue(res.value));
  else result.append(el('span', { class: 'err' }, res.error));

  const submit = el('button', { class: 'btn seal', disabled: !(res && res.ok) || !canFinal() }, '이 수식으로 제출');
  submit.addEventListener('click', async () => {
    const ok = await confirmBox({ title: '이 수식으로 제출할까요?', body: `답: ${toText(res.value)}. 마감 전까지는 다시 제출할 수 있어요.`, ok: '제출' });
    if (!ok) return;
    try {
      const first = !S.final;
      await busy(submit, '제출하는 중…', () => setDoc(doc(db, 'finals', S.teamId), { order, valueText: toText(res.value), submittedAt: serverTimestamp(), submittedBy: S.uid }));
      toast('제출했어요');
      if (first) openStoryViewer({ epilogue: true, doneLabel: '닫기' });
    } catch (e) {
      toast(isDenied(e) ? '제출 시간이 끝났어요.' : '연결이 불안정해요. 다시 눌러주세요.', 'error');
    }
  });

  finalView.replaceChildren(...[
    el('div', { class: 'row-head' }, el('h2', {}, '소원의 수식'), el('button', { class: 'close-x', 'aria-label': '닫기', onclick: closeFinal }, '×')),
    el('p', { class: 'quote-line' }, '"어떤 순서로 모으느냐에 따라 답이 완전히 달라진다는 걸."', el('span', {}, ' 왝슨')),
    el('p', { class: 'help' }, '모은 조각을 이어 가장 큰 수를 만드세요. 놓인 조각을 누르면 빠져요.'),
    el('div', { class: 'expr', 'aria-label': '만든 수식' }, ...(cards.length
      ? cards.map((c, i) => el('button', {
        class: `card ${c.kind === 'op' ? 'op' : ''}`, 'aria-label': `${pieceName(c)} 빼기`,
        onclick: () => { order.splice(i, 1); renderFinal(); },
      }, cardLabel(c)))
      : [el('span', { class: 'placeholder' }, '비어 있어요')])),
    result,
    el('div', { class: 'hand', style: 'display:flex;flex-wrap:wrap;gap:8px 8px;padding-bottom:18px' }, ...(pieces.length ? pieces.map((c) => el('button', {
      class: `card ${c.kind === 'op' ? 'op' : ''} ${order.includes(c.sid) ? 'used' : ''}`,
      disabled: order.includes(c.sid), 'aria-label': `${pieceName(c)} 넣기`,
      onclick: () => { order.push(c.sid); renderFinal(); },
    }, cardLabel(c), el('span', { class: 'from' }, stationById[c.sid].name))) : [el('span', { class: 'help' }, '가져간 조각이 없어요.')])),
    el('div', { class: 'actions' },
      el('button', { class: 'btn ghost', onclick: () => { order = []; renderFinal(); } }, '모두 빼기'),
      submit),
    S.final ? el('p', { class: 'submitted' }, `제출한 답: ${S.final.valueText}`, S.final.submittedAt ? ` (${timeText(S.final.submittedAt)})` : '') : null,
    el('details', { class: 'more' }, el('summary', {}, '계산 규칙'),
      el('div', { class: 'rules', style: 'margin-top:6px' },
        el('p', {}, S.game.allowConcat ? '숫자끼리 붙이면 이어 쓴 수가 돼요. 9 다음에 8을 놓으면 98이에요.' : '숫자와 숫자 사이에는 꼭 기호가 있어야 해요.'),
        el('p', {}, '^를 먼저, 그다음 ×와 ÷, 마지막으로 +와 −를 계산해요. 괄호는 없어요.'),
        el('p', {}, '모든 조각을 다 쓰지 않아도 돼요. 답이 같으면 먼저 제출한 조가 앞서요.'))),
  ].filter(Boolean));
}

// 조 화면
import {
  db, signIn, configured, isDenied,
  doc, getDoc, setDoc, updateDoc, onSnapshot, collection, query, where, serverTimestamp,
} from './fb.js';
import { $, el, toast, confirmBox, readHash, clearHash, normalizeCode, timeText, vibrate, charImg } from './common.js';
import { STATIONS, LANDMARKS, MAP_W, MAP_H, stationById } from './stations.js';
import { OPS, evaluate, renderValue, toText, cardLabel } from './expr.js';
import { openScanner } from './scanner.js';
import { HOW_TO } from './story.js';
import { openStoryViewer } from './storyview.js';

const app = $('#app');
const S = {
  uid: null,
  teamId: null,
  teamName: '',
  progress: {},          // 건물ID → 진행 기록
  missions: {},          // 건물ID → 미션
  game: { finalOpen: false, allowConcat: false, notice: '' },
  final: null,
  sheetSid: null,        // 열려 있는 장소 시트
  justStamped: null,     // 방금 도장이 찍힌 장소 (애니메이션용)
  progressReady: null,
};

// ---------------------------------------------------------------- 시작
boot();

async function boot() {
  if (!configured) {
    app.replaceChildren(el('div', { class: 'intro' },
      el('h1', {}, '테크뇽의 전설'),
      el('p', { class: 'lead' }, '아직 서버가 연결되지 않았어요. js/firebase-config.js에 Firebase 설정값을 넣어주세요.')));
    return;
  }
  const hash = readHash();
  clearHash();
  if (hash.s) sessionStorage.setItem('pendingScan', hash.s);

  try {
    S.uid = (await signIn()).uid;
  } catch {
    showFatal('인터넷 연결을 확인한 뒤 새로고침해 주세요.');
    return;
  }
  if (hash.j) await joinTeam(hash.j, false);
  if (hash.k) toast('멘토용 QR이에요. 멘토 화면은 mentor.html에서 열려요.');

  let member = null;
  try { member = await getDoc(doc(db, 'members', S.uid)); } catch { /* 아래에서 처리 */ }
  if (!member?.exists()) { renderIntro(); return; }
  await enterTeam(member.data().teamId);
}

function showFatal(text) {
  app.replaceChildren(el('div', { class: 'intro' }, el('h1', {}, '테크뇽의 전설'), el('p', { class: 'lead' }, text),
    el('button', { class: 'btn primary', onclick: () => location.reload() }, '새로고침')));
}

async function joinTeam(payload, reload = true) {
  const dot = payload.indexOf('.');
  const teamId = payload.slice(0, dot);
  const secret = payload.slice(dot + 1);
  try {
    await setDoc(doc(db, 'members', S.uid), { teamId, secret, joinedAt: serverTimestamp() });
    if (reload) { location.reload(); return; }
  } catch (e) {
    toast(isDenied(e) ? '조 QR이 올바르지 않아요. 운영진에게 알려주세요.' : '연결이 불안정해요. 다시 찍어주세요.', 'error');
  }
}

// ---------------------------------------------------------------- 처음 화면
function howToNode() {
  return el('ol', { class: 'howto' }, ...HOW_TO.map((t) => el('li', {}, t)));
}

const STORY_KEY = 'technyong-story-seen';
const storySeen = () => { try { return localStorage.getItem(STORY_KEY) === '1'; } catch { return false; } };
const markStorySeen = () => { try { localStorage.setItem(STORY_KEY, '1'); } catch { /* 저장이 안 되는 브라우저 */ } };

function renderIntro() {
  renderJoin();
  if (!storySeen()) openStoryViewer({ doneLabel: '모험 시작하기', onDone: markStorySeen });
}

function renderJoin() {
  app.replaceChildren(el('div', { class: 'intro' },
    charImg('c01', 'intro-art', '과잠을 입은 테크뇽'),
    el('h1', {}, '테크뇽의 전설'),
    el('p', { class: 'lead' }, '흩어진 뿔 조각을 찾아 소원의 수식을 완성하세요.'),
    el('section', { class: 'scroll-art' }, el('h2', {}, '이렇게 해요'), howToNode()),
    el('button', { class: 'btn primary block', onclick: () => scan('조 QR 카드 찍기', '조 QR 카드를 네모 안에 맞춰주세요') }, '조 QR 카드 찍기'),
    el('p', { class: 'note' }, '휴대폰 기본 카메라로 조 QR 카드를 찍어도 들어올 수 있어요.'),
    el('button', { class: 'btn ghost small', onclick: () => openStoryViewer({ doneLabel: '닫기' }) }, '전설 다시 보기'),
  ));
}

function openStory() {
  openStoryViewer({ doneLabel: '지도로 돌아가기' });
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
      const d = ch.doc.data();
      const sid = d.stationId;
      const before = S.progress[sid];
      if (sid === S.sheetSid) touchedOpen = true;
      if (ch.type === 'removed') { delete S.progress[sid]; continue; }
      S.progress[sid] = d;
      if (!S.missions[sid]) loadMission(sid);
      if (before && before.status !== 'approved' && d.status === 'approved') stamped = sid;
      if (before && before.status === 'requested' && d.status === 'scanned') {
        toast('멘토가 한 번 더 해보라고 했어요. 미션을 다시 확인하세요.', 'error');
      }
    }
    resolveReady();
    refresh();
    if (stamped) {
      S.justStamped = stamped;
      vibrate([80, 60, 160]);
      toast(`${stationById[stamped]?.name ?? ''}에서 뿔 조각을 찾았어요`);
      openStation(stamped);
    } else if (touchedOpen && sheetEl) {
      renderSheet();
    }
  }, () => toast('기록을 불러오지 못했어요. 새로고침해 주세요.', 'error'));

  onSnapshot(doc(db, 'config', 'game'), (d) => {
    S.game = { finalOpen: false, allowConcat: false, notice: '', ...(d.data() || {}) };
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

async function loadMission(sid) {
  try {
    const m = await getDoc(doc(db, 'missions', sid));
    if (m.exists()) {
      S.missions[sid] = m.data();
      refresh();
      if (S.sheetSid === sid && sheetEl) renderSheet();
    }
  } catch { /* QR을 찍기 전에는 볼 수 없음 */ }
}

// ---------------------------------------------------------------- 메인 화면
const ui = {};
function renderShell() {
  ui.count = el('div', { class: 'seal-count', 'aria-label': '받은 도장 수' });
  ui.notice = el('div', { class: 'submitted', hidden: true, style: 'margin:12px 16px 0' });
  ui.markers = el('div');
  const canvas = el('div', { class: 'map-canvas', style: `aspect-ratio:${MAP_W} / ${MAP_H}` },
    el('img', { src: 'assets/map.webp', alt: '서울과기대 캠퍼스 고지도', draggable: 'false' }),
    ...LANDMARKS.map((l) => el('div', { class: 'landmark', style: pos(l) }, l.note)),
    ui.markers,
  );
  ui.map = el('div', { class: 'map-scroll', 'aria-label': '캠퍼스 지도, 옆으로 밀어서 볼 수 있어요' }, canvas);
  ui.hand = el('div', { class: 'hand' });
  ui.journey = el('ol', { class: 'journey' });
  ui.finalBtn = el('button', { class: 'btn seal', onclick: openFinal }, '소원의 수식');

  app.replaceChildren(el('div', { class: 'team-app' },
    el('header', { class: 'topbar' },
      el('div', {}, el('h1', {}, '테크뇽의 전설'), el('div', { class: 'team-name' }, S.teamName)),
      ui.count),
    ui.notice,
    ui.map,
    el('section', { class: 'section' }, el('h2', {}, '모은 뿔 조각'), ui.hand),
    el('section', { class: 'section' }, el('h2', {}, '여정'),
      el('div', { class: 'free-route' }, charImg('i02', 'mini'), el('p', { class: 'note' }, '순서는 자유예요. 조원들과 동선을 정해서 돌아보세요.')),
      ui.journey,
      el('button', { class: 'btn ghost small', style: 'margin-top:14px', onclick: openStory }, '전설 다시 읽기')),
    el('div', { class: 'bottombar' },
      el('button', { class: 'btn primary', onclick: () => scan() }, 'QR 찍기'),
      ui.finalBtn),
  ));
  // 지도 가운데로 스크롤
  requestAnimationFrame(() => {
    ui.map.scrollLeft = (ui.map.scrollWidth - ui.map.clientWidth) / 2;
    ui.map.scrollTop = (ui.map.scrollHeight - ui.map.clientHeight) / 2;
  });
  refresh();
}

function pos(p) {
  return `left:${(p.x / MAP_W * 100).toFixed(2)}%;top:${(p.y / MAP_H * 100).toFixed(2)}%`;
}

const statusOf = (sid) => S.progress[sid]?.status || 'locked';

function pieceOf(sid) {
  const p = S.progress[sid];
  const m = S.missions[sid];
  if (!p?.choice || !m) return null;
  return p.choice === 'number'
    ? { sid, kind: 'num', value: String(m.number) }
    : { sid, kind: 'op', value: m.op };
}

function stateText(sid) {
  const p = S.progress[sid];
  switch (statusOf(sid)) {
    case 'scanned': return '미션 진행 중';
    case 'requested': return '승인 기다리는 중';
    case 'approved': {
      const piece = pieceOf(sid);
      if (!p.choice) return '조각을 고르세요';
      if (!piece) return '도장 완료';
      return piece.kind === 'num' ? `빨간 조각 ${piece.value}` : `파란 조각 ${cardLabel(piece)}`;
    }
    default: return '';
  }
}

function refresh() {
  if (!ui.markers) return;
  const done = STATIONS.filter((s) => statusOf(s.id) === 'approved').length;
  ui.count.replaceChildren(el('span', { class: 'mini-seal mini' }, '통'), `${done} / ${STATIONS.length}`);

  ui.notice.hidden = !S.game.notice;
  ui.notice.textContent = S.game.notice || '';

  ui.markers.replaceChildren(...STATIONS.flatMap((s) => {
    const st = statusOf(s.id);
    return s.spots.map((p) => el('button', {
      class: `marker ${st}`, style: pos(p),
      'aria-label': `${s.no}번 ${s.name} ${stateText(s.id)}`,
      onclick: () => openStation(s.id),
    }, el('span', { class: 'disc' }, String(s.no)), p.label ? el('span', { class: 'label' }, p.label) : null));
  }));

  const pieces = STATIONS.map((s) => pieceOf(s.id)).filter(Boolean);
  ui.hand.replaceChildren(...(pieces.length
    ? pieces.map((c) => el('span', { class: `card ${c.kind === 'op' ? 'op' : ''}`, title: stationById[c.sid].name }, cardLabel(c)))
    : [el('div', { class: 'sign-art small' }, charImg('c07', 'sign-img'), el('span', { class: 'sign-text' }, '도장을 받으면 여기에 뿔 조각이 쌓여요'))]));

  ui.journey.replaceChildren(...STATIONS.map((s) => {
    const st = statusOf(s.id);
    const cls = st === 'approved' ? 'done' : st === 'locked' ? '' : 'seen';
    return el('li', { class: cls },
      el('button', { onclick: () => openStation(s.id) },
        el('span', { class: 'num' }, String(s.no)),
        el('span', {}, el('span', { class: 'name' }, s.name), el('span', { class: 'place' }, s.place)),
        el('span', { class: 'state' }, stateText(s.id))));
  }));

  ui.finalBtn.classList.toggle('locked', !S.game.finalOpen);
}

// ---------------------------------------------------------------- QR
function scan(title = '건물 QR 찍기', hint = '건물에 붙은 QR을 네모 안에 맞춰주세요') {
  openScanner({ title, hint, onResult: handleQrText });
}

async function handleQrText(text) {
  const h = readHash(text);
  if (h.j) { await joinTeam(h.j, true); return; }
  if (h.s) {
    if (!S.teamId) { toast('먼저 조 QR 카드를 찍어주세요.', 'error'); return; }
    handleStationPayload(h.s);
    return;
  }
  if (h.k) { toast('멘토용 QR이에요. 건물 QR을 찍어주세요.', 'error'); return; }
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
  } catch (e) {
    // 이미 기록이 있는 경우일 수 있으니 한 번 확인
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

function openStation(sid) {
  if (S.sheetSid !== sid) captchaState = null;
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
}

function renderSheet() {
  const sid = S.sheetSid;
  const s = stationById[sid];
  const p = S.progress[sid];
  const m = S.missions[sid];
  const st = statusOf(sid);
  const parts = [
    el('div', { class: 'sheet-head' },
      el('div', {}, el('div', { class: 'route' }, `${s.no}번 장소`), el('h2', {}, s.name), el('div', { class: 'note' }, s.place)),
      el('button', { class: 'close-x', 'aria-label': '닫기', onclick: closeSheet }, '×')),
  ];

  if (st === 'locked') {
    const input = el('input', { type: 'text', inputmode: 'text', autocomplete: 'off', maxlength: '8', placeholder: '코드 6자리', 'aria-label': 'QR 아래 코드' });
    parts.push(
      el('div', { class: 'with-char' }, charImg('b14', 'side'), el('p', {}, '이 장소에 도착하면 건물에 붙은 QR을 찍어 시험을 확인하세요.')),
      el('button', { class: 'btn primary block', onclick: () => { closeSheet(); scan(); } }, 'QR 찍기'),
      el('p', { class: 'note' }, '카메라가 안 되면 QR 아래 적힌 코드를 입력하세요.'),
      el('div', { class: 'code-row' }, input,
        el('button', { class: 'btn', onclick: () => input.value.trim() && scanStation(sid, input.value) }, '확인')),
    );
  } else {
    parts.push(missionBox(sid, m));
  }

  if (st === 'scanned' && p.rejectedAt) {
    parts.push(el('div', { class: 'with-char' }, charImg('b07', 'side'), el('p', {}, '멘토가 한 번 더 해보래요. 시험을 다시 확인하고 승인 요청을 눌러주세요.')));
  }
  if (st === 'scanned' && m?.type === 'captcha') parts.push(captchaBox(sid, m));
  else if (st === 'scanned') {
    parts.push(
      el('button', { class: 'btn seal block', onclick: () => requestApproval(sid) }, '시험 통과, 승인 요청'),
      el('p', { class: 'note' }, '멘토에게 결과를 보여주고 버튼을 누르세요. 멘토가 확인하면 도장이 찍히고 뿔 조각이 나타나요.'),
    );
  }
  if (st === 'requested') {
    parts.push(el('div', { class: 'with-char' }, charImg('b10', 'side'), el('div', { class: 'waiting' }, '멘토 승인을 기다리는 중이에요')));
  }
  if (st === 'approved') {
    const seal = el('div', { class: 'big-seal' + (S.justStamped === sid ? ' stamp-in' : '') }, '통', el('br'), '과');
    S.justStamped = null;
    parts.push(el('div', { class: 'stamp-stage' }, charImg(p.choice ? 'b05' : 'b11', 'stamp-char'), seal));
    if (!p.choice) parts.push(chooseBox(sid, m));
    else {
      const piece = pieceOf(sid);
      parts.push(el('div', { class: 'inline', style: 'display:flex;gap:12px;align-items:center' },
        el('span', { class: 'note' }, '가져간 뿔 조각'),
        piece ? el('span', { class: `card ${piece.kind === 'op' ? 'op' : ''}` }, cardLabel(piece)) : null));
    }
  }
  sheetEl.replaceChildren(...parts);
}

function missionBox(sid, m) {
  const reveal = S.revealSid === sid;
  S.revealSid = null;
  if (!m) return el('div', { class: 'mission' }, el('p', { class: 'note' }, '시험을 불러오는 중이에요…'));
  return el('div', { class: 'mission' + (reveal ? ' reveal' : '') },
    el('h3', {}, m.title || '이 건물의 시험'),
    el('p', {}, m.text || '멘토의 안내를 따라주세요.'));
}

async function requestApproval(sid) {
  try {
    await updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), { status: 'requested', requestedAt: serverTimestamp() });
  } catch {
    toast('요청을 보내지 못했어요. 다시 눌러주세요.', 'error');
  }
}

function chooseBox(sid, m) {
  if (!m) return el('p', { class: 'note' }, '조각을 불러오는 중이에요…');
  const opLabel = OPS[m.op]?.label ?? m.op;
  const pick = async (choice) => {
    const label = choice === 'number' ? `빨간 조각 ${m.number}` : `파란 조각 ${opLabel}`;
    const ok = await confirmBox({ title: `${label}을 가져갈까요?`, body: '한 번 고르면 바꿀 수 없어요.', ok: '가져가기' });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'progress', `${S.teamId}_${sid}`), { choice, chosenAt: serverTimestamp() });
      toast(`${label}을 가져갔어요`);
    } catch {
      toast('이미 다른 조원이 골랐거나 연결이 끊겼어요.', 'error');
    }
  };
  return el('div', { style: 'display:grid;gap:12px' },
    el('p', {}, '이 건물의 뿔 조각을 빨간 조각과 파란 조각 중 하나로만 가져갈 수 있어요.'),
    el('div', { class: 'choose' },
      el('button', { class: 'num', onclick: () => pick('number') }, el('span', { class: 'big' }, String(m.number)), el('span', {}, '빨간 조각 (숫자)')),
      el('button', { class: 'op', onclick: () => pick('op') }, el('span', { class: 'big' }, opLabel), el('span', {}, `파란 조각 (${OPS[m.op]?.name ?? '기호'})`)),
    ));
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
        toast('아직 아니에요. 그림을 다시 살펴보세요.', 'error');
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
    left > 0 ? el('div', { class: 'with-char', style: 'padding:8px 12px 0' }, charImg('b07', 'side'), el('p', {}, '아직 아니에요. 그림을 다시 살펴보세요.')) : null,
    el('div', { class: 'foot' }, el('small', {}, '해당하는 그림을 모두 고른 뒤 확인을 누르세요.'), submit));
}

// ---------------------------------------------------------------- 최종 조합
let finalView = null;
let order = null;

function ownedPieces() {
  return STATIONS.map((s) => pieceOf(s.id)).filter(Boolean);
}

function openFinal() {
  if (!S.game.finalOpen) { toast('조각을 다 모아 어의관에 오면 소원의 수식이 열려요.'); return; }
  const owned = new Set(ownedPieces().map((c) => c.sid));
  order = (S.final?.order || []).filter((sid) => owned.has(sid));
  finalView = el('div', { class: 'final', role: 'dialog', 'aria-modal': 'true', 'aria-label': '소원의 수식' });
  document.body.append(finalView);
  renderFinal();
}

function closeFinal() { finalView?.remove(); finalView = null; }

function renderFinal() {
  if (!finalView) return;
  const pieces = ownedPieces();
  const bySid = Object.fromEntries(pieces.map((c) => [c.sid, c]));
  order = order.filter((sid) => bySid[sid]);
  const cards = order.map((sid) => bySid[sid]);
  const res = cards.length ? evaluate(cards, { allowConcat: S.game.allowConcat }) : null;

  const result = el('div', { class: 'result' });
  if (!res) result.append(el('span', { class: 'note' }, '아래 뿔 조각을 순서대로 눌러 수식을 이으세요.'));
  else if (res.ok) result.append(el('span', { class: 'note' }, '지금 수식의 답'), renderValue(res.value));
  else result.append(el('span', { class: 'err' }, res.error));

  const submit = el('button', { class: 'btn seal', disabled: !(res && res.ok) || !S.game.finalOpen }, '이 수식으로 제출');
  submit.addEventListener('click', async () => {
    const ok = await confirmBox({ title: '이 수식으로 제출할까요?', body: `답: ${toText(res.value)}. 마감 전까지는 다시 제출할 수 있어요.`, ok: '제출' });
    if (!ok) return;
    try {
      await setDoc(doc(db, 'finals', S.teamId), { order, valueText: toText(res.value), submittedAt: serverTimestamp(), submittedBy: S.uid });
      toast('제출했어요');
    } catch (e) {
      toast(isDenied(e) ? '제출 시간이 끝났어요.' : '연결이 불안정해요. 다시 눌러주세요.', 'error');
    }
  });

  const submitted = S.final ? el('div', { class: 'submitted with-char' }, charImg('b17', 'side'),
    el('span', {}, `제출한 수식의 답: ${S.final.valueText}`, S.final.submittedAt ? ` (${timeText(S.final.submittedAt)})` : '')) : null;

  finalView.replaceChildren(
    el('div', { class: 'row-head' }, el('div', { class: 'with-char' }, charImg('b18', 'side'), el('h2', {}, '소원의 수식')), el('button', { class: 'close-x', 'aria-label': '닫기', onclick: closeFinal }, '×')),
    el('div', { class: 'expr', 'aria-label': '이은 수식' }, ...(cards.length
      ? cards.map((c, i) => el('button', {
        class: `card ${c.kind === 'op' ? 'op' : ''}`, 'aria-label': `${cardLabel(c)} 빼기`,
        onclick: () => { order.splice(i, 1); renderFinal(); },
      }, cardLabel(c)))
      : [el('span', { class: 'placeholder' }, '아직 이은 조각이 없어요')])),
    result,
    el('div', {}, el('h3', { style: 'font-size:19px;margin-bottom:10px' }, '가진 뿔 조각'),
      el('div', { class: 'hand' }, ...(pieces.length ? pieces.map((c) => el('button', {
        class: `card ${c.kind === 'op' ? 'op' : ''} ${order.includes(c.sid) ? 'used' : ''}`,
        disabled: order.includes(c.sid), 'aria-label': `${cardLabel(c)} 넣기`,
        onclick: () => { order.push(c.sid); renderFinal(); },
      }, cardLabel(c), el('span', { class: 'from' }, stationById[c.sid].name))) : [el('span', { class: 'empty' }, '가져간 뿔 조각이 없어요.')]))),
    el('div', { class: 'rules', style: 'margin-top:12px' },
      el('p', {}, S.game.allowConcat ? '빨간 조각끼리 붙이면 이어 쓴 수가 돼요. 예를 들어 9 다음에 8을 놓으면 98이에요.' : '빨간 조각과 빨간 조각 사이에는 꼭 파란 조각이 있어야 해요.'),
      el('p', {}, '^를 먼저, 그다음 ×와 ÷, 마지막으로 +와 −를 계산해요. 괄호는 없어요.'),
      el('p', {}, '모든 조각을 다 쓰지 않아도 돼요. 수식에 놓인 조각을 누르면 빠져요.')),
    ...(submitted ? [submitted] : []),
    el('div', { class: 'actions' },
      el('button', { class: 'btn ghost', onclick: () => { order = []; renderFinal(); } }, '모두 빼기'),
      submit),
  );
}

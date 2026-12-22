// 운영진(관리자) 화면
import {
  db, signIn, configured, isDenied,
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, collection, writeBatch, serverTimestamp,
} from './fb.js';
import { $, el, toast, confirmBox, randomCode, timeText, charImg } from './common.js';
import { STATIONS, stationById } from './stations.js';
import { OPS, evaluate, compare, renderValue, cardLabel } from './expr.js';

const app = $('#app');
const S = {
  uid: null,
  tab: 'prep',
  teams: {}, missions: {}, progress: [], finals: {}, answers: {},
  game: { finalOpen: false, allowConcat: false, notice: '' },
  codesReady: 0,
  links: null, // 멘토 링크와 건물 코드 (불러온 뒤에만 채워짐)
  demoCode: undefined, // 체험 코드 (불러오기 전에는 undefined)
};
const isDemoTeam = (id) => String(id).startsWith('demo_');
const DEFAULT_TILES = Array.from({ length: 9 }, (_, i) => `assets/captcha/tile${i + 1}.svg`);
const BASE = new URL('.', location.href).href;
const links = {
  team: (id, secret) => `${BASE}#j=${id}.${secret}`,
  station: (sid, code) => `${BASE}#s=${sid}.${code}`,
  mentor: (sid, secret) => `${BASE}mentor.html#k=${sid}.${secret}`,
};

boot();

// ---------------------------------------------------------------- 로그인
async function boot() {
  if (!configured) {
    app.replaceChildren(el('header', {}, el('h1', {}, '운영진 화면')),
      el('div', { class: 'box' }, el('p', {}, 'js/firebase-config.js에 Firebase 설정값을 먼저 넣어주세요. 설치 안내.md를 참고하세요.')));
    return;
  }
  try { S.uid = (await signIn()).uid; } catch (e) {
    app.replaceChildren(el('div', { class: 'box' }, el('p', {}, '로그인하지 못했어요. Firebase 콘솔에서 익명 로그인을 켰는지 확인하세요.'), el('small', {}, String(e.message || e))));
    return;
  }
  const me = await getDoc(doc(db, 'admins', S.uid)).catch(() => null);
  if (me?.exists()) start(); else renderLogin();
}

function renderLogin() {
  const pw = el('input', { type: 'password', autocomplete: 'current-password', placeholder: '관리자 비밀번호' });
  const login = async () => {
    try {
      await setDoc(doc(db, 'admins', S.uid), { secret: pw.value, joinedAt: serverTimestamp() });
      start();
    } catch { toast('비밀번호가 맞지 않아요.', 'error'); }
  };
  pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') login(); });

  const np = el('input', { type: 'password', autocomplete: 'new-password', placeholder: '새 비밀번호 (6자 이상)' });
  const np2 = el('input', { type: 'password', autocomplete: 'new-password', placeholder: '한 번 더 입력' });
  const create = async () => {
    if (np.value.length < 6) { toast('6자 이상으로 정해주세요.', 'error'); return; }
    if (np.value !== np2.value) { toast('두 비밀번호가 달라요.', 'error'); return; }
    try {
      await setDoc(doc(db, 'adminSecret', 'main'), { secret: np.value });
      await setDoc(doc(db, 'admins', S.uid), { secret: np.value, joinedAt: serverTimestamp() });
      await setDoc(doc(db, 'config', 'game'), { finalOpen: false, allowConcat: false, notice: '' });
      toast('관리자 비밀번호를 만들었어요');
      start();
    } catch (e) {
      toast(isDenied(e) ? '이미 관리자 비밀번호가 있어요. 위에서 로그인하세요.' : '저장하지 못했어요. 규칙을 게시했는지 확인하세요.', 'error');
    }
  };

  app.replaceChildren(
    el('header', {}, el('h1', {}, '운영진 화면')),
    el('div', { class: 'box', style: 'max-width:460px' }, el('h2', {}, '로그인'), pw, el('button', { class: 'btn primary', onclick: login }, '로그인')),
    el('div', { class: 'box', style: 'max-width:460px' }, el('h2', {}, '처음 한 번만: 관리자 비밀번호 만들기'),
      el('p', { class: 'hint' }, '맨 처음 설정할 때 한 번만 해요. 이 비밀번호를 아는 사람은 누구나 운영진 화면에 들어올 수 있어요.'),
      np, np2, el('button', { class: 'btn', onclick: create }, '비밀번호 만들기')),
  );
}

// ---------------------------------------------------------------- 시작
const ui = {};
function start() {
  ui.tabs = el('div', { class: 'tabs', role: 'tablist' });
  ui.panel = el('div', { class: 'panel' });
  app.replaceChildren(
    el('header', {}, el('div', {}, el('h1', {}, '테크뇽의 전설'), el('p', { class: 'hint' }, '운영진 화면')),
      el('a', { href: BASE, target: '_blank', rel: 'noopener', class: 'btn small ghost' }, '조 화면 열기')),
    ui.tabs, ui.panel);

  // 미션 입력 중에는 입력칸이 지워지지 않도록 탭 표시만 새로 그립니다.
  const rerender = () => (S.tab === 'missions' ? renderTabs() : render());
  onSnapshot(collection(db, 'teams'), (s) => { S.teams = {}; s.forEach((d) => { S.teams[d.id] = d.data(); }); rerender(); });
  onSnapshot(collection(db, 'missions'), (s) => { S.missions = {}; s.forEach((d) => { S.missions[d.id] = d.data(); }); rerender(); });
  onSnapshot(collection(db, 'captchaAnswers'), (s) => { S.answers = {}; s.forEach((d) => { S.answers[d.id] = d.data().answer; }); });
  onSnapshot(collection(db, 'progress'), (s) => { S.progress = s.docs.map((d) => ({ id: d.id, ...d.data() })); rerender(); });
  onSnapshot(collection(db, 'finals'), (s) => { S.finals = {}; s.forEach((d) => { S.finals[d.id] = d.data(); }); rerender(); });
  onSnapshot(doc(db, 'config', 'game'), (d) => { S.game = { finalOpen: false, allowConcat: false, notice: '', ...(d.data() || {}) }; rerender(); });
  onSnapshot(collection(db, 'scanCodes'), (s) => { S.codesReady = s.size; rerender(); });
  render();
}

const TABS = [
  ['prep', '준비하기'],
  ['missions', '미션 입력'],
  ['live', '실시간 현황'],
  ['final', '최종 결과'],
];

function renderTabs() {
  const pending = S.progress.filter((p) => p.status === 'requested' && !isDemoTeam(p.teamId)).length;
  ui.tabs.replaceChildren(...TABS.map(([id, label]) => el('button', {
    role: 'tab', 'aria-selected': String(S.tab === id),
    onclick: () => { S.tab = id; render(); },
  }, label, id === 'live' && pending ? ` (${pending})` : '')));
}

function render() {
  renderTabs();
  if (S.tab === 'prep') renderPrep();
  if (S.tab === 'missions') renderMissions();
  if (S.tab === 'live') renderLive();
  if (S.tab === 'final') renderFinal();
}

// 보안 규칙이 요청 하나에서 확인할 수 있는 문서 수에 한도가 있어서 10개씩 나눠 저장합니다.
async function commitInChunks(writes) {
  for (let i = 0; i < writes.length; i += 10) {
    const batch = writeBatch(db);
    for (const [ref, data] of writes.slice(i, i + 10)) {
      if (data === null) batch.delete(ref); else batch.set(ref, data);
    }
    await batch.commit();
  }
}

// 체험 조는 목록, 현황, 순위에서 빼요
const teamList = () => Object.entries(S.teams).map(([id, t]) => ({ id, ...t }))
  .filter((t) => !isDemoTeam(t.id)).sort((a, b) => (a.no ?? 0) - (b.no ?? 0));

// 조마다 직접 입력하는 6자리 입장 코드 (QR이 안 찍힐 때)
async function ensureJoinCodes(ids) {
  const secrets = await readAll('teamSecrets');
  const writes = [];
  for (const id of ids) {
    const sec = secrets[id];
    if (!sec || sec.code) continue;
    const code = randomCode(6);
    writes.push([doc(db, 'joinCodes', code), { teamId: id, secret: sec.secret }]);
    writes.push([doc(db, 'teamSecrets', id), { ...sec, code }]);
  }
  if (writes.length) await commitInChunks(writes);
  return writes.length / 2;
}

// ---------------------------------------------------------------- 준비하기
function renderPrep() {
  const teams = teamList();
  const countInput = el('input', { type: 'number', min: '1', max: '60', value: String(teams.length || 20) });

  const makeTeams = async () => {
    const n = Math.max(1, Math.min(60, parseInt(countInput.value, 10) || 0));
    const writes = [];
    for (let i = 1; i <= n; i++) {
      const id = 't' + String(i).padStart(2, '0');
      if (S.teams[id]) continue;
      writes.push([doc(db, 'teams', id), { name: `${i}조`, no: i }]);
      writes.push([doc(db, 'teamSecrets', id), { secret: randomCode(12) }]);
    }
    const added = writes.length / 2;
    if (!added) { toast(n < teams.length ? '조를 줄이려면 아래 목록에서 지워주세요.' : '이미 다 있어요.'); return; }
    await commitInChunks(writes);
    await ensureJoinCodes(teamList().map((t) => t.id).concat(writes.filter(([r]) => r.path.startsWith('teams/')).map(([r]) => r.id)));
    toast(`${added}개 조를 만들었어요`);
  };

  const makeCodes = async (all) => {
    if (all && !(await confirmBox({ title: '모든 장소 코드를 새로 만들까요?', body: '이미 인쇄한 건물 QR과 멘토 QR은 더 이상 쓸 수 없게 돼요.', ok: '새로 만들기', danger: true }))) return;
    const existing = new Set((await getDocs(collection(db, 'scanCodes'))).docs.map((d) => d.id));
    const writes = [];
    for (const s of STATIONS) {
      if (!all && existing.has(s.id)) continue;
      writes.push([doc(db, 'scanCodes', s.id), { code: randomCode(6) }]);
      writes.push([doc(db, 'mentorSecrets', s.id), { secret: randomCode(12) }]);
    }
    const n = writes.length / 2;
    if (n) await commitInChunks(writes);
    const t = await ensureJoinCodes(teamList().map((x) => x.id));
    if (!n && !t) { toast('모든 코드가 이미 있어요.'); return; }
    toast(`장소 ${n}곳, 조 입장 코드 ${t}개를 만들었어요`);
  };

  const resetProgress = async () => {
    const ok = await confirmBox({ title: '진행 기록을 모두 지울까요?', body: '모든 조의 도장, 고른 조각, 최종 제출과 체험 조 기록이 지워져요. 조, 코드, 미션은 그대로 남아요. 리허설이 끝난 뒤에 쓰세요.', ok: '모두 지우기', danger: true });
    if (!ok) return;
    const docs = [...(await getDocs(collection(db, 'progress'))).docs, ...(await getDocs(collection(db, 'finals'))).docs];
    const demoTeams = (await getDocs(collection(db, 'teams'))).docs.filter((d) => isDemoTeam(d.id));
    const demoMembers = (await getDocs(collection(db, 'members'))).docs.filter((d) => isDemoTeam(d.data().teamId));
    await commitInChunks([...docs, ...demoTeams, ...demoMembers].map((d) => [d.ref, null]));
    await updateDoc(doc(db, 'config', 'game'), { finalOpen: false });
    toast(`기록 ${docs.length}건을 지웠어요`);
  };

  const teamRows = teams.map((t) => {
    const input = el('input', { type: 'text', value: t.name, 'aria-label': `${t.no}번 조 이름` });
    input.addEventListener('change', () => updateDoc(doc(db, 'teams', t.id), { name: input.value.trim() || `${t.no}조` }).then(() => toast('이름을 바꿨어요')));
    const del = el('button', { class: 'btn small ghost', 'aria-label': `${t.name} 지우기` }, '지우기');
    del.addEventListener('click', async () => {
      if (!(await confirmBox({ title: `${t.name}을 지울까요?`, body: '이 조의 QR 카드는 더 이상 쓸 수 없어요.', ok: '지우기', danger: true }))) return;
      await deleteDoc(doc(db, 'teams', t.id));
      await deleteDoc(doc(db, 'teamSecrets', t.id));
    });
    return el('div', { class: 'inline' }, el('span', { style: 'width:44px' }, t.id), el('span', { style: 'flex:1;min-width:140px' }, input), del);
  });

  ui.panel.replaceChildren(
    el('div', { class: 'box' },
      el('h2', {}, '1. 조 만들기'),
      el('p', { class: 'hint' }, '조마다 QR 카드가 하나씩 생겨요. 조원 여러 명이 같은 카드를 찍어도 돼요.'),
      el('div', { class: 'inline' }, el('label', {}, '조 수 '), countInput, el('button', { class: 'btn primary small', onclick: makeTeams }, '조 만들기')),
      teams.length ? el('details', {}, el('summary', {}, `만든 조 ${teams.length}개 (이름 바꾸기, 지우기)`), el('div', { style: 'display:grid;gap:6px;margin-top:10px' }, ...teamRows)) : null),
    el('div', { class: 'box' },
      el('h2', {}, '2. 장소 코드 만들기'),
      el('p', { class: 'hint' }, `장소마다 건물 QR 코드와 멘토 QR이 하나씩 생기고, 조마다 직접 입력하는 입장 코드도 생겨요. 지금 장소 ${S.codesReady} / ${STATIONS.length}곳 준비됨.`),
      el('div', { class: 'inline' },
        el('button', { class: 'btn primary small', onclick: () => makeCodes(false) }, '빠진 코드 만들기'),
        el('button', { class: 'btn small ghost', onclick: () => makeCodes(true) }, '모두 새로 만들기'))),
    el('div', { class: 'box' },
      el('h2', {}, '3. 미션 입력'),
      el('p', { class: 'hint' }, '미션 입력 탭에서 장소마다 미션 내용과 숫자, 기호를 넣어주세요.')),
    el('div', { class: 'box' },
      el('h2', {}, '4. 인쇄하기'),
      el('p', { class: 'hint' }, '인쇄 창에서 "배경 그래픽"을 켜면 색까지 나와요. PDF로 저장해서 인쇄소에 맡겨도 돼요.'),
      el('div', { class: 'inline' },
        el('button', { class: 'btn small', onclick: printTeams }, '조 QR 카드'),
        el('button', { class: 'btn small', onclick: printPosters }, '건물 QR 포스터'),
        el('button', { class: 'btn small', onclick: printMentors }, '멘토 QR 카드'))),
    demoBox(),
    linksBox(),
    el('div', { class: 'box' },
      el('h2', {}, '리허설이 끝나면'),
      el('p', { class: 'hint' }, '실제 행사 전에 테스트 기록을 지워요.'),
      el('div', { class: 'inline' }, el('button', { class: 'btn small danger', onclick: resetProgress }, '진행 기록 모두 지우기'))),
  );
}

// 체험 모드: 코드 하나로 누구나 자기만의 체험 조로 들어가요
function demoBox() {
  if (S.demoCode === undefined) {
    S.demoCode = null;
    getDoc(doc(db, 'demoSecret', 'main')).then((d) => { S.demoCode = d.exists() ? d.data().code : ''; render(); })
      .catch(() => { S.demoCode = ''; render(); });
  }
  const input = el('input', { type: 'text', maxlength: '12', placeholder: '예: ST27DEMO', value: S.demoCode || '', style: 'max-width:220px;text-transform:uppercase' });
  const save = async (code) => {
    const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c && c.length < 4) { toast('체험 코드는 4자 이상으로 정해주세요.', 'error'); return; }
    await setDoc(doc(db, 'demoSecret', 'main'), { code: c });
    S.demoCode = c;
    toast(c ? `체험 코드를 ${c}로 정했어요` : '체험 모드를 껐어요');
    render();
  };
  const on = Boolean(S.demoCode);
  const demoLink = `${BASE}#demo=${S.demoCode || ''}`;
  const guide = `테크뇽의 전설 학생 화면 체험\n아래 링크를 누르면 바로 체험할 수 있어요.\n${demoLink}`;
  return el('div', { class: 'box' },
    el('h2', {}, '체험 모드 (컨펌용)'),
    el('p', { class: 'hint' }, '학생 화면을 그대로 체험하는 링크를 만들어요. 휴대폰마다 따로 "체험 조"가 생겨서 여러 명이 동시에 해봐도 섞이지 않아요. 건물에 가지 않아도 장소를 누르면 미션을 열 수 있고, 멘토 승인도 직접 누를 수 있어요. 체험 기록은 현황과 순위에 들어가지 않아요.'),
    el('div', { class: 'inline' },
      el('label', {}, '체험 코드 '), input,
      el('button', { class: 'btn small primary', onclick: () => save(input.value) }, '저장'),
      on ? el('button', { class: 'btn small ghost', onclick: () => save('') }, '체험 모드 끄기') : null),
    on ? el('div', { class: 'demo-how' },
      el('div', { class: 'test-entry' },
        qrSvg(demoLink),
        el('div', { style: 'display:grid;gap:8px' },
          el('p', {}, '운영진에게는 체험 링크만 보내면 돼요. 받은 사람이 링크를 누르면 학생 화면이 바로 열려요.'),
          el('p', { class: 'hint' }, '옆에서 직접 보여줄 때는 이 QR을 휴대폰 카메라로 찍게 하세요.'),
          el('div', { class: 'inline' }, el('button', { class: 'btn small primary', onclick: () => copyText(guide) }, '체험 링크 복사')),
          el('p', { class: 'hint' }, `링크가 안 열리면 ${BASE} 첫 화면의 "코드로 들어가기"에 ${S.demoCode}를 입력해도 돼요.`)))) : null,
    S.demoCode === '' ? el('p', { class: 'hint' }, '지금은 꺼져 있어요. 코드를 정하면 켜져요. 행사 당일에는 꺼두는 걸 추천해요.') : null,
  );
}

// 멘토에게 카톡으로 보낼 링크, 테스트용 건물 코드
function linksBox() {
  const load = async () => {
    const [m, c] = await Promise.all([readAll('mentorSecrets'), readAll('scanCodes')]);
    S.links = { m, c };
    render();
  };
  const row = (label, url, extra) => el('div', { class: 'link-row' },
    el('span', { class: 'link-label' }, label),
    extra ? el('span', { class: 'link-code' }, extra) : null,
    el('button', { class: 'btn small', onclick: () => copyText(url) }, '링크 복사'),
    el('a', { class: 'btn small ghost', href: url, target: '_blank', rel: 'noopener' }, '열기'));
  const L = S.links;
  return el('div', { class: 'box' },
    el('h2', {}, '멘토 링크와 건물 코드'),
    el('p', { class: 'hint' }, '멘토 QR 카드 대신 멘토 화면 링크를 카톡으로 보내도 돼요. 링크에 비밀값이 들어 있으니 그 장소 멘토에게만 보내세요.'),
    !L ? el('div', { class: 'inline' }, el('button', { class: 'btn small primary', onclick: load }, '불러오기')) : null,
    L ? el('details', { open: true }, el('summary', {}, '멘토 화면 링크'),
      el('div', { class: 'link-list' }, ...STATIONS.filter((st) => L.m[st.id]).map((st) => row(`${st.no}. ${st.name}`, links.mentor(st.id, L.m[st.id].secret))))) : null,
    L ? el('details', {}, el('summary', {}, '건물 코드 (테스트용, 학생에게 미리 보내지 마세요)'),
      el('p', { class: 'hint' }, '조 화면 지도에서 장소를 누르고 아래 코드를 입력하면 QR을 찍은 것과 같아요.'),
      el('div', { class: 'link-list' }, ...STATIONS.filter((st) => L.c[st.id]).map((st) => row(`${st.no}. ${st.name}`, links.station(st.id, L.c[st.id].code), L.c[st.id].code)))) : null,
  );
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = el('textarea', { style: 'position:fixed;opacity:0' }, text);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast('링크를 복사했어요. 카톡에 붙여넣어 보내세요.');
}

// ---------------------------------------------------------------- 미션 입력
const SAMPLE = { s02: [7, '+'], s03: [3, '*'], s04: [9, '-'], s05: [2, '^'], s06: [8, '+'], s07: [5, '/'], s08: [6, '*'], s09: [4, '+'], s10: [9, '-'], s11: [1, '*'], s12: [8, '+'], s13: [6, '^'] };

function renderMissions() {
  const cards = STATIONS.map((s) => missionEditor(s));
  ui.panel.replaceChildren(
    el('div', { class: 'box' },
      el('h2', {}, '장소별 미션'),
      el('p', { class: 'hint' }, '미션 내용은 조가 그 건물 QR을 찍어야 보여요. 숫자(빨간 조각)와 기호(파란 조각)는 도장을 받은 뒤 둘 중 하나만 가져갈 수 있어요. 장소마다 따로 저장하세요.'),
      el('div', { class: 'inline' }, el('button', {
        class: 'btn small ghost', onclick: () => {
          cards.forEach((c) => c.fillSample());
          toast('비어 있는 숫자와 기호에 예시 값을 넣었어요. 저장을 눌러야 반영돼요.');
        },
      }, '빈 숫자와 기호에 예시 값 넣기'))),
    el('div', { class: 'mission-grid' }, ...cards.map((c) => c.node)),
  );
}

function missionEditor(s) {
  const m = S.missions[s.id] || {};
  const st = {
    tiles: [...(m.captcha?.tiles || DEFAULT_TILES)],
    answer: new Set(String(S.answers[s.id] || '').split(',').filter(Boolean).map(Number)),
  };
  const title = el('input', { type: 'text', value: m.title || '', placeholder: '미션 제목 (예: 붕어를 찾아라)' });
  const text = el('textarea', { placeholder: '미션 내용. 조 화면에 그대로 보여요.' }, m.text || '');
  const number = el('input', { type: 'number', min: '0', step: '1', value: m.number ?? '' });
  const op = el('select', {}, el('option', { value: '' }, '고르기'),
    ...Object.entries(OPS).map(([k, v]) => el('option', { value: k, selected: m.op === k }, `${v.label} (${v.name})`)));
  const type = el('select', {},
    el('option', { value: 'mentor', selected: m.type !== 'captcha' }, '멘토 승인'),
    el('option', { value: 'captcha', selected: m.type === 'captcha' }, '그림 찾기 (자동 승인)'));
  const prompt = el('input', { type: 'text', value: m.captcha?.prompt || '붕어가 있는 칸을 모두 고르세요', placeholder: '그림 찾기 안내 문구' });
  const tilesBox = el('div', { class: 'tile-edit' });
  const captchaBox = el('div', { style: 'display:grid;gap:8px' },
    el('p', { class: 'hint' }, '그림을 눌러 정답으로 표시하세요. "바꾸기"로 내 그림을 넣을 수 있어요.'),
    prompt, tilesBox);
  const saveBtn = el('button', { class: 'btn primary small' }, '저장');
  const node = el('div', { class: 'mission-edit' },
    el('h3', {}, `${s.no}. ${s.name}`, S.missions[s.id] ? el('small', {}, '저장됨') : el('small', {}, '비어 있음')),
    el('label', { class: 'field' }, '미션 제목', title),
    el('label', { class: 'field' }, '미션 내용', text),
    el('div', { class: 'two' }, el('label', { class: 'field' }, '빨간 조각 (숫자)', number), el('label', { class: 'field' }, '파란 조각 (기호)', op)),
    el('label', { class: 'field' }, '승인 방식', type),
    captchaBox,
    el('div', { class: 'inline' }, saveBtn));

  const markDirty = () => node.classList.add('dirty');
  node.addEventListener('input', markDirty);
  node.addEventListener('change', markDirty);

  const drawTiles = () => {
    tilesBox.replaceChildren(...st.tiles.map((src, i) => {
      const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
      file.addEventListener('change', async () => {
        if (!file.files[0]) return;
        st.tiles[i] = await shrinkImage(file.files[0]);
        markDirty();
        drawTiles();
      });
      const swap = el('span', { class: 'swap', role: 'button', tabindex: '0' }, '바꾸기');
      swap.addEventListener('click', (e) => { e.stopPropagation(); file.click(); });
      return el('button', {
        type: 'button', class: 't' + (st.answer.has(i) ? ' answer' : ''), 'aria-pressed': String(st.answer.has(i)),
        onclick: () => { st.answer.has(i) ? st.answer.delete(i) : st.answer.add(i); markDirty(); drawTiles(); },
      }, el('img', { src, alt: `${i + 1}번 그림` }), swap, file);
    }));
  };
  drawTiles();
  const syncType = () => { captchaBox.hidden = type.value !== 'captcha'; };
  type.addEventListener('change', syncType);
  syncType();

  saveBtn.addEventListener('click', async () => {
    const num = number.value === '' ? NaN : Number(number.value);
    if (!Number.isInteger(num) || num < 0) { toast(`${s.name}: 빨간 조각은 0 이상의 정수로 넣어주세요.`, 'error'); return; }
    if (!op.value) { toast(`${s.name}: 파란 조각의 기호를 골라주세요.`, 'error'); return; }
    const data = { title: title.value.trim(), text: text.value.trim(), number: num, op: op.value, type: type.value };
    if (type.value === 'captcha') {
      if (!st.answer.size) { toast(`${s.name}: 정답 그림을 하나 이상 표시하세요.`, 'error'); return; }
      data.captcha = { prompt: prompt.value.trim(), tiles: st.tiles };
    }
    saveBtn.disabled = true;
    try {
      await setDoc(doc(db, 'missions', s.id), data);
      if (type.value === 'captcha') await setDoc(doc(db, 'captchaAnswers', s.id), { answer: [...st.answer].sort((a, b) => a - b).join(',') });
      node.classList.remove('dirty');
      node.querySelector('h3 small').textContent = '저장됨';
      toast(`${s.name} 미션을 저장했어요`);
    } catch (e) {
      toast('저장하지 못했어요. 그림이 너무 크면 작은 그림으로 바꿔보세요.', 'error');
    } finally { saveBtn.disabled = false; }
  });

  const fillSample = () => {
    const [n, o] = SAMPLE[s.id] || [];
    if (number.value === '' && n != null) { number.value = n; markDirty(); }
    if (!op.value && o) { op.value = o; markDirty(); }
  };
  return { node, fillSample };
}

// 올린 그림을 320px 이하 JPEG로 줄여서 저장 (서버 용량 절약)
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 320;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// ---------------------------------------------------------------- 실시간 현황
function renderLive() {
  const teams = teamList();
  const byKey = Object.fromEntries(S.progress.map((p) => [`${p.teamId}_${p.stationId}`, p]));
  const pending = S.progress.filter((p) => p.status === 'requested' && !isDemoTeam(p.teamId))
    .sort((a, b) => (a.requestedAt?.seconds ?? 0) - (b.requestedAt?.seconds ?? 0));

  const cell = (t, s) => {
    const p = byKey[`${t.id}_${s.id}`];
    if (!p) return el('td', {}, '');
    const m = S.missions[s.id];
    let text = { scanned: '도착', requested: '요청' }[p.status] || '통과';
    if (p.status === 'approved' && p.choice && m) text = p.choice === 'number' ? String(m.number) : (OPS[m.op]?.label ?? m.op);
    return el('td', { class: `st-${p.status}`, title: `${t.name} ${s.name}` }, text);
  };

  ui.panel.replaceChildren(
    el('div', { class: 'box' },
      el('h2', {}, '승인 기다리는 조'),
      el('p', { class: 'hint' }, '멘토가 자리를 비웠을 때 여기서 대신 승인할 수 있어요.'),
      pending.length ? el('div', { class: 'queue' }, ...pending.map((p) => {
        const b = el('button', { class: 'btn seal small' }, '승인');
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { await updateDoc(doc(db, 'progress', p.id), { status: 'approved', approvedAt: serverTimestamp(), approvedBy: 'admin:' + S.uid }); }
          catch { b.disabled = false; toast('승인하지 못했어요.', 'error'); }
        });
        return el('div', { class: 'item requested' },
          el('div', {}, el('div', { class: 't' }, `${S.teams[p.teamId]?.name ?? p.teamId}`),
            el('div', { class: 'sub' }, `${stationById[p.stationId]?.name ?? p.stationId}, ${timeText(p.requestedAt)} 요청`)), b);
      })) : el('p', { class: 'empty' }, '없어요.')),
    el('div', { class: 'box' },
      el('h2', {}, '조별 진행'),
      el('p', { class: 'hint' }, '칸의 숫자와 기호는 그 조가 가져간 조각이에요.'),
      el('div', { class: 'table-scroll' }, el('table', { class: 'status' },
        el('thead', {}, el('tr', {}, el('th', {}, '조'), ...STATIONS.map((s) => el('th', { title: s.name }, String(s.no))), el('th', {}, '도장'))),
        el('tbody', {}, ...teams.map((t) => el('tr', {},
          el('th', {}, t.name),
          ...STATIONS.map((s) => cell(t, s)),
          el('td', {}, String(S.progress.filter((p) => p.teamId === t.id && p.status === 'approved').length)))))))),
  );
}

// ---------------------------------------------------------------- 최종 결과
function scoreTeams() {
  const results = [];
  for (const t of teamList()) {
    const f = S.finals[t.id];
    if (!f) { results.push({ team: t, missing: true }); continue; }
    const seen = new Set();
    const cards = [];
    let problem = null;
    for (const sid of f.order || []) {
      const p = S.progress.find((x) => x.teamId === t.id && x.stationId === sid);
      const m = S.missions[sid];
      if (seen.has(sid)) { problem = '같은 조각을 두 번 썼어요'; break; }
      if (!p || p.status !== 'approved' || !p.choice || !m) { problem = '가지지 않은 조각이 있어요'; break; }
      seen.add(sid);
      cards.push(p.choice === 'number' ? { kind: 'num', value: String(m.number) } : { kind: 'op', value: m.op });
    }
    const res = problem ? null : evaluate(cards, { allowConcat: S.game.allowConcat });
    if (res && !res.ok) problem = res.error;
    results.push({ team: t, final: f, cards, value: res?.ok ? res.value : null, problem });
  }
  const ok = results.filter((r) => r.value);
  ok.sort((a, b) => compare(b.value, a.value) || ((a.final.submittedAt?.toMillis?.() ?? 0) - (b.final.submittedAt?.toMillis?.() ?? 0)));
  return { ranked: ok, invalid: results.filter((r) => r.problem), missing: results.filter((r) => r.missing) };
}

function rankingList(ranked, stage = false) {
  let rank = 0;
  let prev = null;
  return el('ol', { class: 'ranking' }, ...ranked.map((r, i) => {
    if (!prev || compare(prev, r.value) !== 0) rank = i + 1;
    prev = r.value;
    return el('li', {},
      el('span', { class: 'rank' }, String(rank)),
      el('span', { class: 'team' }, r.team.name),
      el('div', { style: 'display:grid;gap:6px' },
        el('div', { class: 'expr-line' }, ...r.cards.map((c) => el('span', { class: `card ${c.kind === 'op' ? 'op' : ''}` }, cardLabel(c)))),
        renderValue(r.value),
        el('small', {}, `${timeText(r.final.submittedAt)} 제출`)));
  }));
}

function renderFinal() {
  const { ranked, invalid, missing } = scoreTeams();
  const toggle = (key, label) => {
    const input = el('input', { type: 'checkbox', checked: Boolean(S.game[key]) });
    input.addEventListener('change', () => updateDoc(doc(db, 'config', 'game'), { [key]: input.checked }).then(() => toast('바꿨어요')));
    return el('label', { class: 'switch' }, input, label);
  };
  const gather = el('input', { type: 'time', value: S.game.gatherAt || '', style: 'width:140px' });
  const saveGather = () => updateDoc(doc(db, 'config', 'game'), { gatherAt: gather.value || '' }).then(() => toast(gather.value ? `집결 시각을 ${gather.value}로 정했어요` : '집결 시각을 지웠어요'));
  const notice = el('input', { type: 'text', value: S.game.notice || '', placeholder: '예: 비가 와서 운동장 미션은 체육관 안에서 해요' });
  const saveNotice = () => updateDoc(doc(db, 'config', 'game'), { notice: notice.value.trim() }).then(() => toast('공지를 바꿨어요'));

  ui.panel.replaceChildren(
    el('div', { class: 'box' },
      el('h2', {}, '진행 설정'),
      toggle('finalOpen', '소원의 수식 열기 (끄면 제출 마감)'),
      toggle('allowConcat', '숫자끼리 이어 붙이기 허용 (9, 8 → 98)'),
      el('p', { class: 'hint' }, '이어 붙이기를 허용하면 숫자만 모으는 게 유리해져서 파란 조각을 고를 이유가 줄어들어요.'),
      el('div', { class: 'inline' }, el('label', {}, '어의관 집결 시각 '), gather, el('button', { class: 'btn small', onclick: saveGather }, '저장'),
        el('span', { class: 'hint' }, '정해두면 조 화면 위에 남은 시간이 보여요.')),
      el('label', { class: 'field' }, '조 화면 맨 위 공지', notice),
      el('div', { class: 'inline' }, el('button', { class: 'btn small', onclick: saveNotice }, '공지 올리기'),
        el('button', { class: 'btn small ghost', onclick: () => { notice.value = ''; saveNotice(); } }, '공지 내리기'))),
    el('div', { class: 'box' },
      el('div', { class: 'inline', style: 'justify-content:space-between' }, el('h2', {}, '순위'),
        el('button', { class: 'btn small primary', onclick: () => showStage(ranked) }, '발표 화면 열기')),
      el('p', { class: 'hint' }, '제출된 식을 서버 기록으로 다시 계산한 결과예요. 값이 같으면 먼저 제출한 조가 앞서요.'),
      ranked.length ? rankingList(ranked) : el('p', { class: 'empty' }, '아직 제출한 조가 없어요.'),
      invalid.length ? el('div', {}, el('h3', {}, '확인이 필요한 제출'),
        ...invalid.map((r) => el('p', { class: 'warn' }, `${r.team.name}: ${r.problem}`))) : null,
      missing.length ? el('p', { class: 'hint' }, `아직 제출하지 않은 조: ${missing.map((r) => r.team.name).join(', ')}`) : null),
  );
}

function showStage(ranked) {
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const wrap = el('div', { class: 'stage-view', onclick: close },
    el('div', { class: 'stage-head' }, charImg('c08', 'stage-flag'), el('h1', {}, '소원의 수식, 최종 순위')),
    ranked.length ? rankingList(ranked, true) : el('p', {}, '아직 제출한 조가 없어요.'),
    el('p', { class: 'hint', style: 'text-align:center' }, '아무 곳이나 누르면 닫혀요.'));
  document.addEventListener('keydown', onKey);
  document.body.append(wrap);
}

// ---------------------------------------------------------------- 인쇄
function qrSvg(text) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const holder = document.createElement('div');
  holder.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  return holder.firstElementChild;
}

async function readAll(name) {
  const out = {};
  (await getDocs(collection(db, name))).forEach((d) => { out[d.id] = d.data(); });
  return out;
}

function doPrint(pages) {
  let area = $('#print-area');
  if (!area) { area = el('div', { id: 'print-area' }); document.body.append(area); }
  area.replaceChildren(...pages);
  setTimeout(() => window.print(), 300);
}

async function printTeams() {
  await ensureJoinCodes(teamList().map((t) => t.id));
  const secrets = await readAll('teamSecrets');
  const teams = teamList().filter((t) => secrets[t.id]);
  if (!teams.length) { toast('먼저 조를 만들어주세요.', 'error'); return; }
  const pages = [];
  for (let i = 0; i < teams.length; i += 9) {
    pages.push(el('div', { class: 'print-page print-cards' }, ...teams.slice(i, i + 9).map((t) => el('div', { class: 'print-card' },
      el('p', {}, '테크뇽의 전설'), el('h3', {}, t.name), qrSvg(links.team(t.id, secrets[t.id].secret)),
      el('p', { class: 'card-code' }, secrets[t.id].code || ''),
      el('p', {}, '휴대폰 카메라로 찍어 입장하세요. 안 찍히면 첫 화면에서 위 코드를 입력하세요.')))));
  }
  doPrint(pages);
}

async function printPosters() {
  const codes = await readAll('scanCodes');
  const list = STATIONS.filter((s) => codes[s.id]);
  if (!list.length) { toast('먼저 장소 코드를 만들어주세요.', 'error'); return; }
  doPrint(list.map((s) => el('div', { class: 'print-page poster' },
    el('div', { class: 'legend' }, '테크뇽의 전설'),
    el('div', { class: 'no' }, String(s.no)),
    el('h2', {}, s.name),
    qrSvg(links.station(s.id, codes[s.id].code)),
    el('p', {}, '테크뇽의 전설 화면에서 QR 찍기를 눌러 찍으세요.'),
    el('div', { class: 'code' }, codes[s.id].code),
    el('p', {}, '카메라가 안 되면 위 코드를 입력하세요.'))));
}

async function printMentors() {
  const secrets = await readAll('mentorSecrets');
  const list = STATIONS.filter((s) => secrets[s.id]);
  if (!list.length) { toast('먼저 장소 코드를 만들어주세요.', 'error'); return; }
  const pages = [];
  for (let i = 0; i < list.length; i += 9) {
    pages.push(el('div', { class: 'print-page print-cards' }, ...list.slice(i, i + 9).map((s) => el('div', { class: 'print-card' },
      el('p', {}, '멘토 전용, 학생에게 보여주지 마세요'), el('h3', {}, `${s.no}. ${s.name}`), qrSvg(links.mentor(s.id, secrets[s.id].secret)),
      el('p', {}, '멘토 휴대폰 카메라로 찍으면 승인 화면이 열려요.')))));
  }
  doPrint(pages);
}

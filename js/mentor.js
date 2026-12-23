// 멘토 화면: 자기 장소의 승인 요청을 실시간으로 받아 승인합니다.
import {
  db, signIn, configured, isDenied,
  doc, getDoc, setDoc, updateDoc, onSnapshot, collection, query, where, serverTimestamp,
} from './fb.js?v=20261223c';
import { $, el, toast, confirmBox, readHash, clearHash, timeText, vibrate } from './common.js?v=20261223c';
import { stationById } from './stations.js?v=20261223c';
import { OPS } from './expr.js?v=20261223c';

const app = $('#app');
const S = { uid: null, sid: null, teams: {}, rows: [], mission: null, seenRequests: new Set(), first: true };

boot();

async function boot() {
  if (!configured) { header('멘토 화면', 'js/firebase-config.js에 Firebase 설정값을 넣어주세요.'); return; }
  const hash = readHash();
  clearHash();
  try { S.uid = (await signIn()).uid; } catch { header('멘토 화면', '인터넷 연결을 확인한 뒤 새로고침해 주세요.'); return; }

  if (hash.k) {
    const dot = hash.k.indexOf('.');
    const stationId = hash.k.slice(0, dot);
    const secret = hash.k.slice(dot + 1);
    try {
      await setDoc(doc(db, 'mentors', S.uid), { stationId, secret, joinedAt: serverTimestamp() });
    } catch {
      toast('멘토 QR이 올바르지 않아요. 운영진에게 알려주세요.', 'error');
    }
  }
  let me = null;
  try { me = await getDoc(doc(db, 'mentors', S.uid)); } catch { /* 아래 */ }
  if (!me?.exists()) { header('멘토 화면', '운영진에게 받은 멘토 QR을 휴대폰 카메라로 찍어주세요.'); return; }
  S.sid = me.data().stationId;
  start();
}

function header(title, text) {
  app.replaceChildren(el('header', {}, el('h1', {}, title), el('p', {}, text)));
}

const ui = {};
function start() {
  const st = stationById[S.sid];
  ui.mission = el('div', { class: 'mission' }, el('p', { class: 'note' }, '미션을 불러오는 중이에요…'));
  ui.requested = el('div', { class: 'queue' });
  ui.scanned = el('div', { class: 'queue' });
  ui.approved = el('div', { class: 'queue' });
  ui.reqTitle = el('h2', {}, '승인 요청');
  app.replaceChildren(
    el('header', {}, el('p', {}, `${st?.no ?? ''}번 장소 멘토`), el('h1', {}, st?.name ?? S.sid), el('p', {}, st?.place ?? '')),
    ui.mission,
    el('section', { style: 'display:grid;gap:10px' }, ui.reqTitle, ui.requested),
    el('section', { style: 'display:grid;gap:10px' }, el('h2', {}, 'QR만 찍은 조'),
      el('p', { class: 'note' }, '승인 요청 버튼을 못 찾는 조는 여기서 바로 승인해도 돼요.'), ui.scanned),
    el('section', { style: 'display:grid;gap:10px' }, el('h2', {}, '도장 찍은 조'), ui.approved),
  );

  getDoc(doc(db, 'missions', S.sid)).then((m) => {
    S.mission = m.exists() ? m.data() : null;
    const x = S.mission;
    ui.mission.replaceChildren(
      el('h3', {}, x?.title || '미션이 아직 입력되지 않았어요'),
      el('p', {}, x?.text || ''),
      ...(x ? [el('p', { class: 'note' }, {
        captcha: '그림 찾기 미션이에요. 정답을 맞히면 자동으로 도장이 찍혀요. 안 될 때 요청이 오면 승인해주세요.',
        quiz: '퀴즈 미션이에요. 정답을 맞히면 자동으로 도장이 찍혀요. 안 될 때 요청이 오면 승인해주세요.',
        photo: '사진 미션이에요. 조가 보낸 사진을 보고 승인하거나 다시 찍게 해주세요.',
        scan: 'QR 찾기 미션이에요. 진짜 QR을 찍으면 자동으로 도장이 찍혀요.',
      }[x.type] || '조가 미션을 마치면 승인해주세요.'),
      el('p', { class: 'note' }, `이 장소의 조각은 숫자 ${x.number} 또는 기호 ${OPS[x.op]?.label ?? x.op}예요. 학생은 고른 뒤에만 알 수 있으니 미리 알려주지 마세요.`)] : []),
    );
  }).catch(() => {});

  onSnapshot(collection(db, 'teams'), (snap) => {
    snap.forEach((d) => { S.teams[d.id] = d.data(); });
    render();
  });

  onSnapshot(query(collection(db, 'progress'), where('stationId', '==', S.sid)), (snap) => {
    // 체험 조 기록은 멘토 화면에 보이지 않게
    S.rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => !String(r.teamId).startsWith('demo_'));
    const fresh = S.rows.filter((r) => r.status === 'requested' && !S.seenRequests.has(r.id + (r.requestedAt?.seconds ?? '')));
    fresh.forEach((r) => S.seenRequests.add(r.id + (r.requestedAt?.seconds ?? '')));
    if (fresh.length && !S.first) { vibrate([120, 80, 120]); toast(`${teamName(fresh[0].teamId)} 승인 요청`); }
    S.first = false;
    render();
  }, () => toast('목록을 불러오지 못했어요. 새로고침해 주세요.', 'error'));
}

const teamName = (id) => S.teams[id]?.name || id;
const teamNo = (id) => S.teams[id]?.no ?? 999;

function render() {
  if (!ui.requested) return;
  const by = (status) => S.rows.filter((r) => r.status === status);
  const reqs = by('requested').sort((a, b) => (a.requestedAt?.seconds ?? 0) - (b.requestedAt?.seconds ?? 0));
  const scanned = by('scanned').sort((a, b) => teamNo(a.teamId) - teamNo(b.teamId));
  const done = by('approved').sort((a, b) => (b.approvedAt?.seconds ?? 0) - (a.approvedAt?.seconds ?? 0));

  ui.reqTitle.replaceChildren('승인 요청', reqs.length ? el('span', { class: 'count-badge' }, String(reqs.length)) : '');
  ui.requested.replaceChildren(...(reqs.length ? reqs.map((r) => row(r, true)) : [el('p', { class: 'empty' }, '기다리는 조가 없어요.')]));
  ui.scanned.replaceChildren(...(scanned.length ? scanned.map((r) => row(r, false)) : [el('p', { class: 'empty' }, '없어요.')]));
  ui.approved.replaceChildren(...(done.length ? done.map((r) => el('div', { class: 'item' },
    el('div', {}, el('div', { class: 't' }, teamName(r.teamId)),
      el('div', { class: 'sub' }, `${timeText(r.approvedAt)} 도장, `, r.choice ? (r.choice === 'number' ? '빨간 조각을 가져감' : '파란 조각을 가져감') : '조각 고르는 중')),
    el('span', { class: 'mini-seal' }, '통'))) : [el('p', { class: 'empty' }, '아직 없어요.')]));
}

function row(r, requested) {
  const approve = el('button', { class: 'btn seal' + (requested ? '' : ' small') }, '승인');
  approve.addEventListener('click', async () => {
    approve.disabled = true;
    try {
      await updateDoc(doc(db, 'progress', r.id), { status: 'approved', approvedAt: serverTimestamp(), approvedBy: S.uid });
      toast(`${teamName(r.teamId)} 도장을 찍었어요`);
    } catch (e) {
      approve.disabled = false;
      toast(isDenied(e) ? '이미 처리된 조예요.' : '연결이 불안정해요. 다시 눌러주세요.', 'error');
    }
  });
  const acts = [approve];
  if (requested) {
    const again = el('button', { class: 'btn ghost' }, '다시 하기');
    again.addEventListener('click', async () => {
      const ok = await confirmBox({ title: `${teamName(r.teamId)}에게 다시 하라고 할까요?`, body: '조 화면에 미션을 다시 확인하라는 안내가 떠요.', ok: '다시 하기' });
      if (!ok) return;
      try { await updateDoc(doc(db, 'progress', r.id), { status: 'scanned', rejectedAt: serverTimestamp() }); }
      catch { toast('처리하지 못했어요. 다시 눌러주세요.', 'error'); }
    });
    acts.unshift(again);
  }
  let photo = null;
  if (requested && S.mission?.type === 'photo') {
    photo = el('img', { class: 'photo-thumb', alt: '조가 보낸 사진' });
    getDoc(doc(db, 'photos', r.id)).then((d) => {
      if (!d.exists()) { photo.remove(); return; }
      photo.src = d.data().data;
      photo.onclick = () => { const w = el('div', { class: 'dialog-wrap', onclick: () => w.remove() }, el('img', { src: d.data().data, class: 'photo-full', alt: '' })); document.body.append(w); };
    }).catch(() => photo.remove());
  }
  return el('div', { class: 'item' + (requested ? ' requested' : '') + (photo ? ' with-photo' : '') },
    photo,
    el('div', {}, el('div', { class: 't' }, teamName(r.teamId)),
      el('div', { class: 'sub' }, requested ? `${timeText(r.requestedAt)} 요청` : `${timeText(r.scannedAt)} 도착`)),
    el('div', { class: 'acts' }, ...acts));
}

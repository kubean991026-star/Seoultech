// 전설 그림책 보기
import { el, charImg } from './common.js?v=20261223c';
import { SCENES as ALL } from './story.js?v=20261223c';

// [[글자|red]] → 색이 들어간 글자
function richText(str) {
  const nodes = [];
  const re = /\[\[([^|\]]+)\|(red|blue)\]\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(str))) {
    if (m.index > last) nodes.push(str.slice(last, m.index));
    nodes.push(el('span', { class: `hl-${m[2]}` }, m[1]));
    last = re.lastIndex;
  }
  if (last < str.length) nodes.push(str.slice(last));
  return nodes;
}

export function openStoryViewer({ doneLabel = '시작하기', onDone = () => {}, epilogue = false } = {}) {
  const SCENES = ALL.filter((s) => Boolean(s.epilogue) === epilogue);
  let i = 0;
  const stage = el('div', { class: 'scene', 'aria-live': 'polite' });
  const dots = el('div', { class: 'dots', 'aria-hidden': 'true' });
  const prev = el('button', { class: 'btn ghost' }, '이전');
  const next = el('button', { class: 'btn primary' }, '다음');
  const skip = el('button', { class: 'skip' }, '건너뛰기');
  const finish = () => { wrap.remove(); document.removeEventListener('keydown', onKey); onDone(); };
  const go = (n) => { i = Math.max(0, Math.min(SCENES.length - 1, n)); render(); };
  skip.addEventListener('click', () => finish());
  prev.addEventListener('click', () => go(i - 1));
  next.addEventListener('click', () => (i === SCENES.length - 1 ? finish() : go(i + 1)));

  const wrap = el('div', { class: 'story-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': '테크뇽의 전설' },
    el('div', { class: 'story-top' }, dots, skip),
    stage,
    el('div', { class: 'story-nav' }, prev, next));

  function render() {
    const s = SCENES[i];
    const art = s.sign
      ? el('div', { class: 'sign-art' }, charImg('c07', 'sign-img'), el('span', { class: 'sign-text' }, s.sign))
      : el('div', { class: 'scene-art' + (s.img.length > 1 ? ' two' : '') }, ...s.img.map((n) => charImg(n)));
    stage.replaceChildren(
      art,
      el('div', { class: 'scene-body' },
        SCENES.length > 1 ? el('p', { class: 'chapter' }, `${i + 1} / ${SCENES.length}`) : null,
        el('h2', {}, s.title),
        ...s.text.map((t) => el('p', { class: s.quote ? 'quote' : '' }, ...richText(t))),
        s.quote ? el('p', { class: 'note' }, '붕어방을 지키는 왜가리 왝슨') : null),
    );
    stage.classList.remove('turn');
    void stage.offsetWidth;
    stage.classList.add('turn');
    dots.replaceChildren(...(SCENES.length > 1 ? SCENES.map((_, k) => el('span', { class: k === i ? 'on' : '' })) : []));
    prev.style.visibility = i === 0 ? 'hidden' : 'visible';
    skip.hidden = SCENES.length === 1;
    next.textContent = i === SCENES.length - 1 ? doneLabel : '다음';
  }

  // 옆으로 밀어서 넘기기
  let sx = null;
  stage.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx;
    sx = null;
    if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
  });
  const onKey = (e) => {
    if (e.key === 'ArrowRight') go(i + 1);
    if (e.key === 'ArrowLeft') go(i - 1);
    if (e.key === 'Escape') finish();
  };
  document.addEventListener('keydown', onKey);
  document.body.append(wrap);
  render();
  next.focus();
}

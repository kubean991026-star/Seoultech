// 공통 도우미

export const $ = (sel, root = document) => root.querySelector(sel);

// el('div', { class: 'x', onclick: fn }, '글자', child, ...)
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

let toastTimer = null;
export function toast(message, kind = '') {
  let box = $('#toast');
  if (!box) {
    box = el('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  box.textContent = message;
  box.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = ''; }, 3200);
}

// 확인 대화상자 (브라우저 기본 confirm 대신)
export function confirmBox({ title, body, ok = '확인', cancel = '취소', danger = false }) {
  return new Promise((resolve) => {
    const close = (v) => { wrap.remove(); resolve(v); };
    const wrap = el('div', { class: 'dialog-wrap', onclick: (e) => { if (e.target === wrap) close(false); } },
      el('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' },
        el('h3', {}, title),
        body ? el('p', {}, body) : null,
        el('div', { class: 'dialog-actions' },
          el('button', { class: 'btn ghost', onclick: () => close(false) }, cancel),
          el('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => close(true) }, ok),
        ),
      ),
    );
    document.body.append(wrap);
    wrap.querySelector('.btn.primary, .btn.danger').focus();
  });
}

// 헷갈리는 글자(0/O, 1/I/L)를 뺀 코드
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function randomCode(len) {
  const bytes = new Uint32Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}
export const normalizeCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// URL의 # 뒤 값 읽기: #j=t01.ABC → { j: 't01.ABC' }
export function readHash(href = location.href) {
  const i = href.indexOf('#');
  if (i < 0) return {};
  return Object.fromEntries(new URLSearchParams(href.slice(i + 1)));
}
export function clearHash() {
  history.replaceState(null, '', location.pathname + location.search);
}

export function timeText(ts) {
  const d = ts?.toDate ? ts.toDate() : null;
  if (!d) return '';
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

export function vibrate(pattern = 120) {
  try { navigator.vibrate?.(pattern); } catch { /* 지원하지 않는 기기 */ }
}

// 테크뇽 그림 (assets/char/이름.webp)
export function charImg(name, cls = '', alt = '') {
  return el('img', { src: `assets/char/${name}.webp`, class: `char ${cls}`.trim(), alt, decoding: 'async' });
}

// 퀴즈 정답 비교용: 띄어쓰기, 문장부호, 대소문자 차이는 무시
export function normAnswer(s) {
  return String(s || '').normalize('NFC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
}

// 사진을 작게 줄여서 글자(data URL)로 바꾸기 (서버 용량 절약)
export function compressImage(file, max = 1000, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      let q = quality;
      let out = c.toDataURL('image/jpeg', q);
      while (out.length > 850000 && q > 0.3) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
      resolve(out);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

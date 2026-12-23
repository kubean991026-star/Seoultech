// 프로그램 안에서 카메라로 QR 읽기 (vendor/jsQR.js 사용)
import { el } from './common.js?v=20261223b';

export function openScanner({ title = 'QR 찍기', hint = 'QR을 네모 안에 맞춰주세요', onResult }) {
  let stream = null;
  let stopped = false;
  let timer = null;
  const video = el('video', { playsinline: true, muted: true, autoplay: true });
  video.muted = true;
  const msg = el('p', {}, hint);
  const close = () => {
    stopped = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    wrap.remove();
  };
  const wrap = el('div', { class: 'scanner', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    el('header', {}, el('h2', {}, title), el('button', { class: 'close-x', 'aria-label': '닫기', onclick: close }, '×')),
    el('div', { class: 'view' }, video, el('div', { class: 'frame' })),
    el('footer', {}, msg),
  );
  document.body.append(wrap);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const tick = () => {
    if (stopped) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = window.jsQR?.(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      if (code && code.data) {
        close();
        onResult(code.data);
        return;
      }
    }
    timer = setTimeout(tick, 140);
  };

  const fail = (text) => {
    msg.textContent = text;
    wrap.querySelector('.frame')?.remove();
  };

  if (!navigator.mediaDevices?.getUserMedia) {
    fail('이 브라우저에서는 카메라를 쓸 수 없어요. 휴대폰 기본 카메라로 QR을 찍거나, 지도에서 장소를 눌러 코드를 입력하세요.');
    return close;
  }
  navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
    .then((s) => {
      if (stopped) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      video.srcObject = s;
      video.play().catch(() => {});
      tick();
    })
    .catch((e) => {
      if (e && e.name === 'NotAllowedError') {
        fail('카메라 권한이 꺼져 있어요. 브라우저 설정에서 카메라를 허용하거나, 지도에서 장소를 눌러 QR 아래 코드를 입력하세요.');
      } else {
        fail('카메라를 켤 수 없어요. 지도에서 장소를 눌러 QR 아래 코드를 입력하세요.');
      }
    });
  return close;
}

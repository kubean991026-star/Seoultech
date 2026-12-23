// Firebase 연결 (직접 고칠 필요 없음)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js?v=20261223b';

export * from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const useEmulator = local && new URLSearchParams(location.search).has('emu');

export const configured = useEmulator || Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
const app = configured
  ? initializeApp(useEmulator ? { apiKey: 'demo-key', projectId: 'demo-technyong', authDomain: 'localhost' } : firebaseConfig)
  : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;

if (useEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

let userPromise = null;
export function signIn() {
  if (!auth) return Promise.reject(new Error('not-configured'));
  if (!userPromise) {
    userPromise = new Promise((resolve, reject) => {
      // 저장된 로그인 정보를 먼저 확인하고, 없을 때만 새로 로그인합니다.
      const stop = onAuthStateChanged(auth, (user) => {
        if (user) { stop(); resolve(user); return; }
        signInAnonymously(auth).catch((e) => { stop(); userPromise = null; reject(e); });
      });
    });
  }
  return userPromise;
}

export const isDenied = (e) => e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));

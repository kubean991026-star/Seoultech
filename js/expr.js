// 최종 조합 계산기
// 카드(숫자·부호)를 늘어놓은 순서대로 식을 만들고 값을 계산합니다.
// - 계산 순서: ^(거듭제곱, 오른쪽부터) → ×, ÷ → +, −  (괄호 없음)
// - 아주 큰 수는 정확한 값 대신 "약 a × 10^n" 형태의 근삿값으로 비교합니다.

export const OPS = {
  '+': { label: '+', name: '더하기' },
  '-': { label: '−', name: '빼기' },
  '*': { label: '×', name: '곱하기' },
  '/': { label: '÷', name: '나누기' },
  '^': { label: '^', name: '거듭제곱' },
};

const EXACT_DIGIT_LIMIT = 2000; // 이 자릿수를 넘으면 근삿값으로 바꿉니다.

// ---------- 값 표현 ----------
// 정확한 값: { t: 'q', n: BigInt, d: BigInt }  (분수, d > 0)
// 근삿값:    { t: 'a', s: 1 | -1, lg: Number } (|x| = 10^lg)

const abs = (x) => (x < 0n ? -x : x);
function gcd(a, b) {
  a = abs(a); b = abs(b);
  while (b) { [a, b] = [b, a % b]; }
  return a;
}
function q(n, d = 1n) {
  if (d === 0n) throw new ExprError('0으로 나눌 수 없어요');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return shrink({ t: 'q', n: n / g, d: d / g });
}
const ZERO = { t: 'q', n: 0n, d: 1n };
const isZero = (v) => v.t === 'q' && v.n === 0n;
const digits = (x) => abs(x).toString().length;

function log10BI(x) {
  const s = abs(x).toString();
  if (s.length <= 15) return Math.log10(Number(s));
  return Math.log10(Number(s.slice(0, 15))) + (s.length - 15);
}
function shrink(v) {
  if (v.t === 'q' && (digits(v.n) > EXACT_DIGIT_LIMIT || digits(v.d) > EXACT_DIGIT_LIMIT)) {
    return toApprox(v);
  }
  return v;
}
function sign(v) {
  if (v.t === 'a') return v.s;
  return v.n > 0n ? 1 : v.n < 0n ? -1 : 0;
}
function toApprox(v) {
  if (v.t === 'a') return v;
  return { t: 'a', s: v.n < 0n ? -1 : 1, lg: log10BI(v.n) - log10BI(v.d) };
}

export class ExprError extends Error {}

function mul(a, b) {
  if (isZero(a) || isZero(b)) return ZERO;
  if (a.t === 'q' && b.t === 'q') return q(a.n * b.n, a.d * b.d);
  const A = toApprox(a), B = toApprox(b);
  return { t: 'a', s: A.s * B.s, lg: A.lg + B.lg };
}
function div(a, b) {
  if (isZero(b)) throw new ExprError('0으로 나눌 수 없어요');
  if (isZero(a)) return ZERO;
  if (a.t === 'q' && b.t === 'q') return q(a.n * b.d, a.d * b.n);
  const A = toApprox(a), B = toApprox(b);
  return { t: 'a', s: A.s * B.s, lg: A.lg - B.lg };
}
function neg(v) {
  return v.t === 'q' ? { t: 'q', n: -v.n, d: v.d } : { t: 'a', s: -v.s, lg: v.lg };
}
function add(a, b) {
  if (isZero(a)) return b;
  if (isZero(b)) return a;
  if (a.t === 'q' && b.t === 'q') return q(a.n * b.d + b.n * a.d, a.d * b.d);
  let A = toApprox(a), B = toApprox(b);
  if (B.lg > A.lg) [A, B] = [B, A];
  if (!Number.isFinite(A.lg)) return A;
  const diff = B.lg - A.lg; // ≤ 0
  if (A.s === B.s) return { t: 'a', s: A.s, lg: A.lg + Math.log10(1 + Math.pow(10, diff)) };
  const r = 1 - Math.pow(10, diff);
  if (r <= 1e-12) return ZERO; // 사실상 서로 지워짐
  return { t: 'a', s: A.s, lg: A.lg + Math.log10(r) };
}
function pow(base, exp) {
  // 괄호가 없고 카드는 0 이상의 정수라서, 밑과 지수는 항상 0 이상의 정수입니다.
  if (base.t !== 'q' || base.d !== 1n || base.n < 0n) throw new ExprError('거듭제곱을 계산할 수 없어요');
  if (exp.t === 'q' && (exp.d !== 1n || exp.n < 0n)) throw new ExprError('거듭제곱을 계산할 수 없어요');
  if (base.n === 0n) return (exp.t === 'q' && exp.n === 0n) ? q(1n) : ZERO;
  if (base.n === 1n) return q(1n);
  const lb = log10BI(base.n);
  if (exp.t === 'q') {
    const est = Number(exp.n) * lb;
    if (est <= EXACT_DIGIT_LIMIT) return q(base.n ** exp.n);
    return { t: 'a', s: 1, lg: est };
  }
  return { t: 'a', s: 1, lg: Math.pow(10, exp.lg) * lb };
}

// ---------- 식 검사와 계산 ----------
// cards: [{ kind: 'num', value: '7' } | { kind: 'op', value: '*' }]

export function check(cards, { allowConcat = false } = {}) {
  if (!cards.length) return '카드를 하나 이상 놓아주세요';
  if (cards[0].kind !== 'num') return '수식은 숫자로 시작해야 해요';
  if (cards[cards.length - 1].kind !== 'num') return '수식은 숫자로 끝나야 해요';
  for (let i = 1; i < cards.length; i++) {
    const a = cards[i - 1].kind, b = cards[i].kind;
    if (a === 'op' && b === 'op') return '기호 두 개를 붙여 놓을 수 없어요';
    if (a === 'num' && b === 'num' && !allowConcat) return '숫자 사이에는 기호가 있어야 해요';
  }
  return null;
}

function mergeNumbers(cards) {
  const out = [];
  for (const c of cards) {
    const last = out[out.length - 1];
    if (c.kind === 'num' && last && last.kind === 'num') last.value = String(last.value) + String(c.value);
    else out.push({ ...c });
  }
  return out;
}

export function evaluate(cards, opts = {}) {
  const problem = check(cards, opts);
  if (problem) return { ok: false, error: problem };
  const toks = mergeNumbers(cards);
  let i = 0;
  const parseNum = () => {
    const t = toks[i++];
    if (!/^\d+$/.test(String(t.value))) throw new ExprError('숫자 카드가 올바르지 않아요');
    return q(BigInt(t.value));
  };
  const parsePow = () => {
    const b = parseNum();
    if (toks[i] && toks[i].value === '^') { i++; return pow(b, parsePow()); }
    return b;
  };
  const parseTerm = () => {
    let v = parsePow();
    while (toks[i] && (toks[i].value === '*' || toks[i].value === '/')) {
      const op = toks[i++].value;
      const r = parsePow();
      v = op === '*' ? mul(v, r) : div(v, r);
    }
    return v;
  };
  const parseExpr = () => {
    let v = parseTerm();
    while (toks[i] && (toks[i].value === '+' || toks[i].value === '-')) {
      const op = toks[i++].value;
      const r = parseTerm();
      v = op === '+' ? add(v, r) : add(v, neg(r));
    }
    return v;
  };
  try {
    const value = parseExpr();
    return { ok: true, value };
  } catch (e) {
    if (e instanceof ExprError) return { ok: false, error: e.message };
    throw e;
  }
}

// a가 크면 1, 같으면 0, 작으면 -1
export function compare(a, b) {
  const sa = sign(a), sb = sign(b);
  if (sa !== sb) return sa > sb ? 1 : -1;
  if (sa === 0) return 0;
  if (a.t === 'q' && b.t === 'q') {
    const l = a.n * b.d, r = b.n * a.d;
    return l > r ? 1 : l < r ? -1 : 0;
  }
  const la = toApprox(a).lg, lb = toApprox(b).lg;
  if (la === lb) return 0;
  return (la > lb ? 1 : -1) * sa;
}

// 화면 표시용: { kind: 'plain', text } | { kind: 'sci', approx, sign, mant, exp, digits? } | { kind: 'huge', sign }
export function describe(v) {
  if (v.t === 'q' && v.d === 1n) {
    const len = digits(v.n);
    if (len <= 21) return { kind: 'plain', text: v.n.toLocaleString('en-US').replace('-', '−'), approx: false };
    const s = abs(v.n).toString();
    return {
      kind: 'sci', approx: true, sign: v.n < 0n ? '−' : '',
      mant: s[0] + '.' + s.slice(1, 4), exp: String(len - 1), digits: len,
    };
  }
  if (v.t === 'q') {
    const lg = log10BI(v.n) - log10BI(v.d);
    if (lg < 15 && lg > -6) {
      const x = Number(v.n * 1000000n / v.d) / 1000000;
      const text = x.toLocaleString('en-US', { maximumFractionDigits: 4 }).replace('-', '−');
      return { kind: 'plain', text, approx: true };
    }
    return describe(toApprox(v));
  }
  const sg = v.s < 0 ? '−' : '';
  if (!Number.isFinite(v.lg)) return { kind: 'huge', sign: sg };
  if (v.lg < 21 && v.lg > -6) {
    const x = Math.pow(10, v.lg);
    return { kind: 'plain', text: sg + x.toLocaleString('en-US', { maximumFractionDigits: 4 }), approx: true };
  }
  if (v.lg >= 1e15) return { kind: 'huge', sign: sg };
  const e = Math.floor(v.lg);
  let m = Math.pow(10, v.lg - e);
  return { kind: 'sci', approx: true, sign: sg, mant: m.toFixed(3), exp: e.toLocaleString('en-US'), digits: e + 1 };
}

// 한 줄 문자열 (저장·로그용)
export function toText(v) {
  const d = describe(v);
  if (d.kind === 'plain') return (d.approx ? '약 ' : '') + d.text;
  if (d.kind === 'sci') return `약 ${d.sign}${d.mant} × 10^${d.exp}`;
  return `${d.sign}측정할 수 없을 만큼 큰 수`;
}

// DOM 노드로 렌더링 (위첨자 지수 포함)
export function renderValue(v) {
  const d = describe(v);
  const span = document.createElement('span');
  span.className = 'value';
  if (d.kind === 'plain') {
    span.textContent = (d.approx ? '약 ' : '') + d.text;
  } else if (d.kind === 'sci') {
    span.append(`약 ${d.sign}${d.mant} × 10`);
    const sup = document.createElement('sup');
    sup.textContent = d.exp;
    span.append(sup);
    if (d.digits) {
      const small = document.createElement('small');
      small.textContent = ` (${d.digits.toLocaleString('en-US')}자리 수)`;
      span.append(small);
    }
  } else {
    span.textContent = `${d.sign}측정할 수 없을 만큼 큰 수`;
  }
  return span;
}

export function cardLabel(card) {
  return card.kind === 'op' ? (OPS[card.value]?.label ?? card.value) : String(card.value);
}

// 얻은 순서대로 숫자와 기호를 번갈아 잇기 (숫자로 시작, 짝이 안 맞아 남는 조각은 탈락)
// pieces: 얻은 순서대로 정렬된 [{ kind: 'num'|'op', value, ... }]
export function autoArrange(pieces) {
  const nums = pieces.filter((p) => p.kind === 'num');
  const ops = pieces.filter((p) => p.kind === 'op');
  const k = Math.min(nums.length, ops.length + 1);
  const used = [];
  for (let i = 0; i < k; i++) {
    used.push(nums[i]);
    if (i < k - 1) used.push(ops[i]);
  }
  const usedSet = new Set(used);
  return { used, dropped: pieces.filter((p) => !usedSet.has(p)) };
}

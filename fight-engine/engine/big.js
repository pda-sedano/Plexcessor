// Certified sizes for numbers far too big to write down. Used only to prove which side lasts longer.
//
// A size is a BigInt when it is known exactly, otherwise { lo, hi }: proven bounds with lo <= the true value <= hi.
// A bound is a real below 10^200, held as a BigInt with F bits after the point, or [k, y] meaning D_k(y), where
//   D_1(y) = 3^y;  D_k(y) = 3^y for 0 <= y <= 1 and D_(k-1)(D_k(y-1)) above.  For whole y this is 3 (k up-arrows) y.
// Every rounded step is pushed outwards by one part in 10^130, far more than its rounding error (about 1 part in 10^185).
// Same method as stage2-fights/stage2.py, and compared with it in test/.
const F = 640n, ONE = 1n << F;
const isR = x => typeof x === 'bigint';
const fx = (a, b = 1n) => (BigInt(a) << F) / BigInt(b);
const mul = (a, b) => (a * b) >> F;
export const bits = n => { const s = n.toString(16); return s.length * 4 - Math.clz32(parseInt(s[0], 16)) + 28; };
function ln(x) {                                // x > 0
  const s = BigInt(bits(x) - 1) - F, m = s >= 0n ? x >> s : x << -s;       // m in [1, 2)
  const z = ((m - ONE) << F) / (m + ONE), zz = mul(z, z); let t = z, sum = 0n;
  for (let i = 1n; t; i += 2n) { sum += t / i; t = mul(t, zz); }
  return 2n * sum + s * LN2;
}
let LN2 = 0n; { const z = ONE / 3n, zz = ONE / 9n; let t = z; for (let i = 1n; t; i += 2n) { LN2 += t / i; t = mul(t, zz); } LN2 *= 2n; }
const LN3 = ln(3n * ONE), lg = x => (ln(x) << F) / LN3;
function pow3(y) {
  const n = y >> F, r = mul(y - (n << F), LN3) >> 8n; let t = ONE, sum = 0n;
  for (let i = 1n; t; i++) { sum += t; t = mul(t, r) / i; }
  for (let i = 0; i < 8; i++) sum = mul(sum, sum);
  return n >= 0n ? sum * 3n ** n : n < -1000n ? 0n : sum / 3n ** -n;
}
const LIM = fx(10n ** 200n), LL = lg(LIM), C2 = lg(2n * ONE), HALF = ONE / 2n, TINY = 10n ** 130n, NINE = 9n * ONE;
const abs = x => x < 0n ? -x : x;
function D(k, y) {
  if (!isR(y)) return [k, y];
  if (k === 1) return y < LL ? pow3(y) : [1, y];
  if (y <= ONE) return pow3(y);
  return y <= NINE ? D(k - 1, D(k, y - ONE)) : [k, y];
}
const real = x => x < LIM ? x : [1, lg(x)];
// d = -1 rounds down, d = 1 rounds up, in everything below
const nud = (x, d) => isR(x) ? x + BigInt(d) * (abs(x) / TINY + 4n) : D(x[0], nud(x[1], d));
const plus = (x, c, d) => isR(x) ? real(x + c) : nud(x, d);                 // c small
const mulc = (x, c, d) => isR(x) ? real(mul(x, c)) : x[0] === 1 && isR(x[1]) ? D(1, nud(x[1] + lg(c), d)) : nud(x, d);
function add(a, b, d) {
  if (isR(a) && isR(b)) return real(a + b);
  // The low side is just the larger one: any of the two is a valid lower bound. The high side is twice the larger one,
  // nudged further when it isn't certain which is larger, since then they agree to within a few roundings.
  const sure = isR(b) || (!isR(a) && gt(a, b)), big = sure ? a : b; if (d < 0) return big;
  let up = big; if (!sure && !isR(a) && !gt(b, a)) for (let i = 0; i < 10; i++) up = nud(up, 1);
  return mulc(up, 2n * ONE, 1);
}
function L(k, x, d) {                           // the inverse of D_k
  if (isR(x)) return k === 1 || x < 3n * ONE ? lg(x) : ONE + L(k, L(k - 1, x, d), d);
  const [j, y] = x;
  if (j === k) return y;
  if (j < k) return plus(L(k, L(k - 1, x, d), d), ONE, d);
  return D(k + 1, plus(L(k + 1, x, d), -ONE, d));
}
function gt(a, b) {                             // true only when a > b is certain
  for (;;) {
    if (isR(a)) return isR(b) && a > b;
    if (isR(b)) return true;
    const k = Math.min(a[0], b[0]); a = L(k, a, -1); b = L(k, b, 1);
  }
}
function f2(x, d) {
  if (isR(x)) return nud(D(1, lg(x) + mul(x, C2)), d);
  const [k, y] = x;
  if (k === 1 && isR(y)) return [1, D(1, nud(y + lg(C2 + (y < fx(2000) ? mul(y, pow3(-y)) : 0n)), d))];
  return [1, nud(x, d)];
}
// f_k applied m times to x >= 2, from 2*D_(k-1)^m(x/2) <= f_k^m(x) <= D_(k-1)^m(3x)/3
function it(k, m, x, d) {
  if (k === 0) return add(x, m, d);
  if (k === 1) return isR(m) && m < fx(600) ? nud(mulc(x, pow3(mul(m, C2)), d), d) : D(1, nud(add(mulc(m, C2, d), L(1, x, d), d), d));
  if (isR(m)) {
    for (let i = 0; m > 0n && i < (k === 2 ? 40 : 3) && (isR(x) || x[0] === 1); i++) { x = k === 2 ? f2(x, d) : it(k - 1, x, x, d); m -= ONE; }
    if (m <= 0n) return x;
  }
  const y = mulc(x, d > 0 ? 3n * ONE : HALF, d);
  return D(k, nud(add(m, L(k, y, d), d), d));
}
function repeat(k, m, x, d) {                   // the same for any x >= 1
  if (isR(m) && m <= 0n) return x;
  if (isR(x) && x < 2n * ONE) return k ? repeat(k, isR(m) ? m - ONE : d > 0 ? m : nud(m, -1), 2n * ONE, d) : add(x, m, d);
  return it(k, m, x, d);
}

// ---- sizes
export const MAXBITS = 100000;                  // whole numbers up to this many bits are kept exactly
export const num = n => n < 10n ** 200n ? n << F : (s => [1, lg((n >> s) << F) + (((s << F) * LN2) / LN3)])(BigInt(bits(n) > 700 ? bits(n) - 700 : 0));
const iv = x => isR(x) ? x < 10n ** 190n ? { lo: num(x), hi: num(x) } : { lo: nud(num(x), -1), hi: nud(num(x), 1) } : x;
const both = f => ({ lo: f('lo', -1), hi: f('hi', 1) });
/** a <= b: true or false when proven, null when the bounds overlap. */
export function atMost(a, b) {
  if (isR(a) && isR(b)) return a <= b;
  a = iv(a); b = iv(b);
  return gt(b.lo, a.hi) ? true : gt(a.lo, b.hi) ? false : null;
}
export function plusSize(a, b) {
  if (isR(a) && isR(b)) return a + b;
  if (isR(b) && b < 0n) return both((s, d) => { const v = plus(a[s], num(-b) * -1n, d); return isR(v) && v < 0n ? 0n : v; });
  a = iv(a); b = iv(b); return both((s, d) => add(a[s], b[s], d));
}
/** b^e, times top/bottom */
export function powSize(b, e, top = 1n, bottom = 1n) {
  if (b === 1n && top === 1n && bottom === 1n) return 1n;
  if (isR(e) && top === bottom && e * BigInt(bits(b)) < BigInt(MAXBITS)) return b ** e;
  e = iv(e); return both((s, d) => mulc(D(1, nud(mulc(e[s], lg(b << F), d), d)), fx(top, bottom), d));
}
// f_k applied m times to p, exactly, or null once it is certain to pass 2^max
export function growExact(k, m, p, max = MAXBITS) {
  if (k === 0) p += m;
  else if (k === 1) { if (m > max) return null; p <<= m; }
  else for (; m > 0n && p !== null; m--) {
    if (p > max) return null;
    if (k === 2) p <<= p; else p = growExact(k - 1, p, p, max);
  }
  return p === null || bits(p) > max ? null : p;
}
/** f_k applied m times to p, for sizes m and p */
export function grow(k, m, p) {
  if (m === 0n) return p;
  if (isR(m) && isR(p)) {
    const x = growExact(k, m, p); if (x !== null) return x;
    if (k > 2 && p <= 50n) { const one = growExact(k, 1n, p) ?? grow(k - 1, p, p); return grow(k, m - 1n, one); }
  }
  const M = isR(m) ? { lo: num(m), hi: num(m) } : m, X = iv(p);
  return both((s, d) => repeat(k, M[s], X[s], d));
}
/** m dragon segments with k spikes, slashed when the count is n: the new n */
export function dragonSize(k, m, n) {
  // From an exact count, spiked segments give an exact up-arrow expression, with nothing rounded: sharp marks that.
  const from = isR(n) ? n < 10n ** 190n ? num(n) : null : n.sharp ? n.lo : null;
  if (k > 0 && m <= 8n && from !== null) { let x = from; for (let i = 0n; i < m; i++) x = D(k, x); return { lo: x, hi: x, sharp: true }; }
  const M = num(m), N = iv(n);
  return both((s, d) => {
    let x = N[s];
    if (k === 0) return m < 400n ? nud(mulc(x, (3n ** m) << F, d), d) : D(1, nud(add(M, L(1, x, d), d), d));
    if (m <= 8n) { for (let i = 0n; i < m; i++) x = nud(D(k, x), d); return x; }
    return D(k + 1, nud(add(M, L(k + 1, x, d), d), d));
  });
}
export const timesSize = (x, top, bottom) => { x = iv(x); return both((s, d) => nud(mulc(x[s], fx(top, bottom), d), d)); };

/**
 * A proven lower bound in a form that can be printed: { base, arrows, times } means base (arrows) times, where times is
 * a whole number or another such bound. A plain whole number is returned as a BigInt.
 * size.sharp says that lo is an exact up-arrow expression, so it needs no safety margin.
 */
export function atLeast(size) {
  if (isR(size)) return size;
  const down = x => isR(x) ? x >> F : x[0] === 1 && isR(x[1]) && !size.sharp ? { base: 10n, arrows: 1, times: mul(x[1], (ONE << F) / lg(10n * ONE)) - 4n >> F } : { base: 3n, arrows: x[0], times: down(x[1]) };
  return down(size.sharp ? size.lo : nud(size.lo, -1));
}

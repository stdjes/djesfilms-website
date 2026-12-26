// Draws a QR code (version 5, level L, up to 106 characters) as rows of 0 and 1,
// so the two-step key never has to go to an outside service.
const N = 37, DATA = 108, EC = 26;
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 285 : x << 1; }
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;

export function qr(text) {
  const bytes = Buffer.from(text);
  if (bytes.length > 106) throw new Error('Too long for this QR code.');
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + [...bytes].map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
  const data = bits.slice(0, DATA * 8).match(/.{8}/g).map(b => parseInt(b, 2));
  for (let i = 0; data.length < DATA; i++) data.push(i % 2 ? 17 : 236);
  let gen = [1];
  for (let i = 0; i < EC; i++) { const g = [...gen, 0]; gen.forEach((c, k) => { g[k + 1] ^= mul(c, EXP[i]); }); gen = g; }
  const rest = [...data, ...new Array(EC).fill(0)];
  for (let i = 0; i < DATA; i++) { const f = rest[i]; if (f) gen.forEach((c, k) => { rest[i + k] ^= mul(c, f); }); }
  bits = [...data, ...rest.slice(DATA)].map(b => b.toString(2).padStart(8, '0')).join('');

  const m = Array.from({ length: N }, () => new Array(N).fill(null));
  const put = (r, c, v) => { if (r >= 0 && c >= 0 && r < N && c < N) m[r][c] = v ? 1 : 0; };
  for (const [R, C] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); put(R + r, C + c, d !== 2 && d < 4); }
  for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) put(30 + r, 30 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  for (let i = 8; i < N - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  const format = i => (0x77C4 >> i) & 1; // level L, mask 0
  for (let i = 0; i < 6; i++) { put(i, 8, format(i)); put(8, i, format(14 - i)); }
  put(7, 8, format(6)); put(8, 8, format(7)); put(8, 7, format(8));
  for (let i = 0; i < 8; i++) put(8, N - 1 - i, format(i));
  for (let i = 8; i < 15; i++) put(N - 15 + i, 8, format(i));
  put(N - 8, 8, 1);
  let k = 0, up = true;
  for (let right = N - 1; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < N; i++) { const r = up ? N - 1 - i : i; for (const c of [right, right - 1]) if (m[r][c] === null) m[r][c] = (bits[k++] === '1' ? 1 : 0) ^ ((r + c) % 2 === 0 ? 1 : 0); }
  }
  return m.map(r => r.join(''));
}

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

// Fastest top-10 word frequency (lowercase a-z words, whitespace-separated).
//
// Short words (<= 10 letters) are packed exactly into a float64 key: five
// bits per letter (a=1 .. z=26), left-aligned in a 10-digit base-32 number
// (zero padding on the right). The packing is a bijection, so key equality
// is word equality -- no hash-only merging -- and numeric key order is
// exactly lexicographic word order (a padding zero sorts before any letter,
// so a word that prefixes another comes first). Counts live in a custom
// open-addressing table (Float64Array keys + Int32Array counts) sized from
// the input length and grown at 70% load; an occupied-index list lets the
// final top-10 scan touch only distinct words, comparing (count, key)
// numerically and decoding only the winners.
//
// Words longer than 10 letters are counted exactly in a Map keyed by the
// word itself. If a sample of the input shows long words dominate (average
// word well over 10 letters), a native regex match + Map path is faster
// than scanning every byte in JS, so that path is taken instead; both
// paths are exact for every input.

const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Top-10 accumulator: parallel arrays sorted by count desc, then word asc.
// topW[i] is the decoded word, or null for a packed short word (topK[i]).
const topK = [];
const topC = [];
const topW = [];

function decode(key) {
  let k = key;
  while (k % 32 === 0) k /= 32; // strip right padding
  let w = '';
  while (k > 0) {
    const d = k % 32;
    w = String.fromCharCode(96 + d) + w;
    k = (k - d) / 32;
  }
  return w;
}

function consider(key, count, word) {
  let i = topK.length;
  if (i === 10) {
    const lc = topC[9];
    if (count < lc) return;
    if (count === lc) {
      if (word === null && topW[9] === null) {
        if (key > topK[9]) return;
      } else if ((word ?? decode(key)) > (topW[9] ?? decode(topK[9]))) return;
    }
    i = 9;
  }
  while (i > 0) {
    const pc = topC[i - 1];
    if (count > pc) { i--; continue; }
    if (count === pc) {
      if (word === null && topW[i - 1] === null) {
        if (key < topK[i - 1]) { i--; continue; }
      } else if ((word ?? decode(key)) < (topW[i - 1] ?? decode(topK[i - 1]))) { i--; continue; }
    }
    break;
  }
  topK.splice(i, 0, key);
  topC.splice(i, 0, count);
  topW.splice(i, 0, word);
  if (topK.length > 10) { topK.length = 10; topC.length = 10; topW.length = 10; }
}

const sample = buf.toString('latin1', 0, 8192);
const sampleWords = sample.match(/[a-z]+/g);

if (sampleWords !== null && sample.length / sampleWords.length > 14) {
  // Long-word regime: native matching beats a per-byte JS scan.
  const counts = new Map();
  for (const w of buf.toString('latin1').match(/[a-z]+/g) ?? []) {
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  for (const [w, c] of counts) consider(0, c, w);
} else {
  const NORM = [0, 2 ** 45, 2 ** 40, 2 ** 35, 2 ** 30, 2 ** 25, 2 ** 20, 2 ** 15, 2 ** 10, 2 ** 5, 1];
  let cap = 1024;
  while (cap < n / 24) cap <<= 1;
  let keys = new Float64Array(cap);
  let cnts = new Int32Array(cap);
  let occ = new Int32Array(cap);
  let mask = cap - 1;
  let shift = 32 - Math.log2(cap);
  let used = 0;
  const longCounts = new Map();

  let i = 0;
  while (i < n) {
    let c = buf[i] - 97;
    if ((c >>> 0) >= 26) { i++; continue; }
    const start = i;
    let code = 0;
    let len = 0;
    do {
      code = code * 32 + c + 1; // exact while len <= 10; discarded if longer
      len++;
      i++;
      if (i >= n) break;
      c = buf[i] - 97;
    } while ((c >>> 0) < 26);

    if (len > 10) {
      const w = buf.toString('latin1', start, i);
      longCounts.set(w, (longCounts.get(w) ?? 0) + 1);
      continue;
    }
    const key = code * NORM[len];
    let idx = Math.imul((key | 0) ^ ((key / 65536) | 0), 2654435761) >>> shift;
    for (;;) {
      const k = keys[idx];
      if (k === key) { cnts[idx]++; break; }
      if (k === 0) {
        keys[idx] = key;
        cnts[idx] = 1;
        occ[used++] = idx;
        if (used * 10 > cap * 7) {
          const oldKeys = keys, oldCnts = cnts, oldOcc = occ;
          cap <<= 1;
          keys = new Float64Array(cap);
          cnts = new Int32Array(cap);
          occ = new Int32Array(cap);
          mask = cap - 1;
          shift--;
          for (let j = 0; j < used; j++) {
            const oi = oldOcc[j];
            const kk = oldKeys[oi];
            let id = Math.imul((kk | 0) ^ ((kk / 65536) | 0), 2654435761) >>> shift;
            while (keys[id] !== 0) id = (id + 1) & mask;
            keys[id] = kk;
            cnts[id] = oldCnts[oi];
            occ[j] = id;
          }
        }
        break;
      }
      idx = (idx + 1) & mask;
    }
  }

  for (let j = 0; j < used; j++) {
    const idx = occ[j];
    consider(keys[idx], cnts[idx], null);
  }
  for (const [w, c] of longCounts) consider(0, c, w);
}

let out = '';
for (let i = 0; i < topK.length; i++) {
  out += (topW[i] ?? decode(topK[i])) + ' ' + topC[i] + '\n';
}
writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out);

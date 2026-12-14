# Fastest Top-10 Word Frequency Sprint — packed-key hash table, ~12 ms on the 1.37 MB practice test

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/kimikuman12/top10-words-1/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/kimikuman12/top10-words-1/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Node.js 22 entry (`main.ts`, standard library only) that reads the sole
`/input/<id>.in` (lowercase `a-z` words separated by spaces/tabs/LF/CR) and
writes the 10 most frequent words to `/output/<id>.out` as `<word> <count>`,
count descending, ties lexicographically ascending. Ranked metric: least
total CPU time across the hidden tests, exact output required.

## Approach

- **Packed exact keys, no per-occurrence strings.** Words of up to 10 letters
  are packed into a float64 key — five bits per letter (`a=1..z=26`),
  left-aligned in a 10-digit base-32 number with zero right-padding. The
  packing is a bijection (key equality is word equality, so hash collisions
  can never merge distinct words — including `constructor` and the
  hash-collision pairs), and numeric key order is exactly lexicographic
  word order, because a padding zero sorts before any letter (a word that
  prefixes another comes first). Tie-breaking at 10th place is therefore a
  numeric comparison.
- **Custom open-addressing table.** Counts live in `Float64Array` keys +
  `Int32Array` counts (counts past 65,535 are exact), sized from the input
  length and grown/rehashed at 70% load so an almost-all-distinct input
  cannot fill it. An occupied-index list makes the final top-10 scan touch
  only distinct words; only the winning words are decoded.
- **Long words exact, long-word regime native.** Words over 10 letters are
  counted in a `Map` keyed by the word itself (3,000-letter words sharing a
  2,999-letter prefix stay distinct). If an 8 KiB sample shows the average
  word is well over 10 letters, the entry switches to a native
  regex-match + `Map` path, which beats a per-byte JS scan on multi-MB
  long-word texts. Both paths are exact for every input; the sample only
  picks the faster one.
- **Cold-start minimal.** One `readdirSync`, one bulk `readFileSync`, one
  `writeFileSync`; no dependencies, no other file writes (safe with a
  read-only repo). `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` are honoured
  with `/input` / `/output` fallbacks.

## Benchmarks (local, warm best-of-5, algorithm time excluding Node start)

| Corpus | This entry | Slice + `Map` baseline |
| --- | ---: | ---: |
| Practice test, 1.37 MB / 209,644 words / 20,001 distinct | ~12 ms | ~37–42 ms |
| Many-distinct, 0.78 MB / 88,000 distinct | ~14 ms | ~22–25 ms |
| All-tie, 0.99 MB / 38,400 distinct ×3 | ~18 ms | ~23 ms |
| Few-distinct, 1.47 MB / 430,000 words / 7 distinct | ~11 ms | ~38 ms |
| Long words, 3.95 MB / 45,688 words, avg ~86 letters | ~26 ms | ~34 ms |

For scale, the kit states the reference program spends about 36 ms of CPU
on the practice test on a fast laptop. A 20 MB synthetic corpus
(2.66 M words, 20,000 distinct) also completes correctly well inside the
per-test cap.

Verified against all 4 public examples and a naive reference on randomized
corpora covering ties at rank 10, prefix ties (`ab`/`aba`/`abab`/`abb`/`abc`/`b`),
`constructor`, 10/11/12-letter boundary words, 3,000-letter words sharing a
2,999-letter prefix, counts past 65,535, empty/whitespace-only input, a
single word with no trailing whitespace, and mixed space/tab/LF/CR/CRLF
separators; also run from a read-only copy of the entry.

## Run

```sh
mkdir -p /tmp/in /tmp/out
cp examples/input/p1-practice.in /tmp/in/   # any single <id>.in file
MAKEFUN_INPUT_DIR=/tmp/in MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
cat /tmp/out/p1-practice.out
```

In grading, `/input` and `/output` are mounted and the same `node main.ts`
runs with no environment variables needed.

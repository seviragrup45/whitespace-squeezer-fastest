[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36/seviragrup45/whitespace-squeezer-fastest/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36/leaderboard)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36/seviragrup45/whitespace-squeezer-fastest/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36)

# Whitespace Squeezer (Fastest Node.js Normalizer)

Entry for the **Whitespace Squeezer: fastest Node 22 normalizer** competition (`u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36`).

Reads the single input file `/input/<id>.in`, normalizes horizontal blanks per line at the byte level, and writes `/output/<id>.out` using only `node:fs` and zero stdout/stderr output.

## Exact Rules

- Invoked as `node main.ts` with no arguments and an arbitrary working directory.
- Blank bytes are **only** ASCII space (`0x20`) and horizontal tab (`0x09`).
- Line endings are **only** LF (`0x0A`).
- Runs of one or more blanks between non-blank bytes on the same line collapse to a single space (`0x20`).
- Leading and trailing blanks on every line are removed.
- Empty lines stay empty; blank-only lines become empty.
- Line endings are neither added nor removed (trailing LF is preserved if present and never added if absent).
- A 0-byte input file produces a 0-byte output file.
- Every other byte is preserved verbatim (including CR `0x0D`, VT `0x0B`, FF `0x0C`, NUL `0x00`, BOM, NBSP, U+0085, U+2028, U+2029, and all multibyte UTF-8 sequences — UTF-8 continuation and lead bytes are all `>= 0x80` and never collide with `0x20`, `0x09`, or `0x0A`).
- Pure standard-library (`node:fs`), deterministic, plain JavaScript syntax inside `main.ts` so Node incurs no type-stripping overhead.

## Algorithm & Why It Is Fast

`main.ts` uses an **in-place two-state normalizer** operating directly on a raw `Uint8Array` view over the input buffer:

1. **In-place normalization (`o <= i` invariant):** Output can never exceed input length, so overwriting the input buffer eliminates `Buffer.allocUnsafe(len)`, cuts peak memory in half, avoids faulting output pages (especially important on ~8.7 MB inputs), and keeps working bytes hotter in CPU cache.
2. **Raw `Uint8Array` view:** Indexing a monomorphic `Uint8Array` view (`new Uint8Array(input.buffer, input.byteOffset, input.byteLength)`) avoids `Buffer` subclass overhead in V8. Output is written directly via `openSync` + `writeSync` + `closeSync`.
3. **Two-state loop (line start vs inside a line):** Eliminates per-byte `hasText` and `pendingSpace` state checks. The line-start loop skips leading blanks and passes empty lines through; the in-line loop copies contiguous text runs in a tight inner loop.
4. **Single comparison for text (`b > 0x20`):** All printable ASCII bytes and all multibyte UTF-8 bytes satisfy `b > 0x20`, handling almost every text byte with one unsigned comparison. Rare bytes `< 0x20` (other than `0x09` and `0x0A`, e.g. CR/VT/FF/NUL) fall through cleanly and are preserved verbatim.
5. **256-byte `blank` lookup table:** Checking `blank[b]` instead of `b === 0x20 || b === 0x09` removes branch misprediction on mixed space/tab workloads (e.g. `short8m` improved from 61.55 ms to 51.64 ms in-process).
6. **Speculative space emission with single-blank fast path:** After a text run, encountering a blank speculatively emits `0x20`. If the very next byte is text (`b > 0x20` — 73% of blank runs in `p1-practice` have length 1), the loop immediately continues into the next text byte without re-reading it. If blanks continue to LF, the speculative space is overwritten with `0x0A`; at EOF, `o` is decremented.

## Benchmarks

Measured on AMD EPYC 9D25 (Linux, Node `v24.22.1`) across `p1-practice.in` (2.80 MB, 102k blank runs/MB) and four synthetic 8.00 MB datasets weighted to reflect the competition's frequent-specials mix (`p1`: 45%, `short8m`: 25%, `clean8m`: 15%, `tsv8m`: 10%, `long8m`: 5%):

| Dataset | Size | Blank runs | Runs/MB |
|---|---:|---:|---:|
| `p1.in` | 2.80 MB | 286,400 | 102,283 |
| `clean8m.in` | 8.00 MB | 929,561 | 116,195 |
| `short8m.in` | 8.00 MB | 1,554,004 | 194,251 |
| `tsv8m.in` | 8.00 MB | 617,181 | 77,148 |
| `long8m.in` | 8.00 MB | 2,906 | 363 |

### Variant Exploration (In-Process Median, ms)

Selected variants from the 20-variant Stage 2 sweep (`wgt43MB` scales each dataset to 43 MB with the weights above):

| Variant | `p1` (2.8M) | `clean8M` | `short8M` | `tsv8M` | `long8M` | `wgt43MB` |
|---|---:|---:|---:|---:|---:|---:|
| `twostate-lut-u8` (final, interleaved pass) | 10.43 | 31.45 | 51.64 | 26.30 | 8.91 | **183.3** |
| `h2-twostate-u8` (no LUT) | 10.95 | 28.64 | 59.40 | 26.28 | 8.68 | 195.0 |
| `b5-skipprefix-ip` | 11.22 | 27.93 | 62.07 | 24.98 | 7.95 | 199.0 |
| `b3-twostate-sp-ip` | 11.33 | 30.15 | 61.86 | 26.19 | 8.05 | 201.9 |
| `f1-unroll4-ip` | 11.29 | 29.64 | 62.97 | 25.53 | 8.00 | 202.4 |
| `b4-twostate-out` (separate Buffer) | 11.75 | 33.04 | 63.88 | 28.48 | 8.04 | 211.2 |
| `e1-lut-inplace` (single-byte loop) | 11.90 | 35.26 | 60.37 | 33.90 | 15.01 | 214.1 |
| `c4-swar32-wcopy-out` (SWAR 32-bit) | 13.51 | 34.16 | 72.77 | 30.38 | 6.49 | 236.8 |
| `c3-swar32-unaln-ip` (SWAR 32-bit) | 14.55 | 35.59 | 66.89 | 33.39 | 7.09 | 239.0 |
| `stage1` (baseline) | 14.66 | 41.64 | 64.06 | 37.50 | 11.63 | 244.3 |
| `c1-swar32-out` (SWAR 32-bit) | 18.10 | 48.40 | 96.50 | 40.21 | **2.99** | 316.2 |
| `d2-copywithin-str` | 17.62 | 34.05 | 124.45 | 55.36 | 13.52 | 349.8 |
| `d1-copy-stretches` (`Buffer.copy`) | 31.08 | 98.54 | 177.81 | 70.77 | 10.24 | 573.9 |

SWAR 32-bit word scanning excelled only on long blank runs (`2.99 ms` on `long8M`), and `Buffer.copy`/`copyWithin` suffered per-run call overhead on short words. Because the hidden workload has ~3.8M blank runs over 43 MB (~88k/MB), the branch-friendly in-place two-state `Uint8Array` + `blank` LUT algorithm won decisively.

### Head-to-Head: Final vs Stage 1 (Interleaved)

**In-process algorithm time (median of 11 interleaved rounds, ms):**

| File | Size | Stage 1 | Final | Speedup |
|---|---:|---:|---:|---:|
| `p1.in` | 2.80 MB | 17.94 | **10.39** | 1.73x |
| `clean8m.in` | 8.00 MB | 48.87 | **30.06** | 1.63x |
| `short8m.in` | 8.00 MB | 77.57 | **51.67** | 1.50x |
| `tsv8m.in` | 8.00 MB | 43.31 | **25.84** | 1.68x |
| `long8m.in` | 8.00 MB | 17.58 | **9.01** | 1.95x |
| Weighted 43 MB | 43.00 MB | 295.6 | **181.8** | **1.63x** |

**End-to-end subprocess CPU time (`ru_utime + ru_stime`, median of 9 interleaved rounds, ms):**

| File | Size | Stage 1 | Final | Saved |
|---|---:|---:|---:|---:|
| `clean8m.in` | 8.00 MB | 247.5 | **237.9** | +9.6 ms |
| `short8m.in` | 8.00 MB | 278.8 | **256.0** | +22.8 ms |
| `tsv8m.in` | 8.00 MB | 253.2 | **239.1** | +14.2 ms |
| `long8m.in` | 8.00 MB | 214.7 | **212.4** | +2.4 ms |

*(Small files `empty.in`, `ex5.in`, and `p1.in` are dominated by ~185 ms Node.js startup CPU time in this container.)*

## License

MIT — Copyright (c) 2026 seviragrup45. See [LICENSE](LICENSE).

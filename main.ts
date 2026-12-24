// Whitespace squeezer (in-place two-state normalizer over a Uint8Array view).
// Blank = 0x20 or 0x09 only; line end = 0x0A only; all other bytes preserved verbatim.
import { closeSync, openSync, readdirSync, readFileSync, writeSync } from "node:fs";

const name = readdirSync("/input")[0];
const input = readFileSync("/input/" + name);
const buf = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
const len = buf.length;

// 256-byte lookup table avoids space-vs-tab branch misprediction on mixed runs.
const blank = new Uint8Array(256);
blank[0x20] = 1;
blank[0x09] = 1;

// Two-state in-place loop (line start vs inside a line). Since o <= i always,
// we overwrite buf safely with no output allocation.
let i = 0;
let o = 0;

outer: while (i < len) {
  let b = buf[i];
  if (blank[b]) {
    i++;
    while (i < len && blank[(b = buf[i])]) i++;
    if (i === len) break outer;
  }
  if (b === 0x0a) {
    buf[o++] = 0x0a;
    i++;
    continue;
  }

  // Inside a line starting at non-blank, non-LF byte b.
  for (;;) {
    buf[o++] = b;
    i++;
    // Fast path: bytes > 0x20 (ASCII printable + all UTF-8 multibyte bytes) are always text.
    while (i < len && (b = buf[i]) > 0x20) {
      buf[o++] = b;
      i++;
    }
    if (i === len) break outer;

    if (blank[b]) {
      // Speculatively emit a single space; roll back on EOF or overwrite with LF on line end.
      buf[o++] = 0x20;
      if (++i === len) {
        o--;
        break outer;
      }
      b = buf[i];
      if (b > 0x20) continue;
      while (blank[b]) {
        if (++i === len) {
          o--;
          break outer;
        }
        b = buf[i];
      }
      if (b === 0x0a) {
        buf[o - 1] = 0x0a;
        i++;
        break;
      }
      continue;
    }

    if (b === 0x0a) {
      buf[o++] = 0x0a;
      i++;
      break;
    }
    // Any other byte < 0x20 (e.g. NUL, VT, FF, CR) is ordinary text; loop emits it.
  }
}

const outFd = openSync("/output/" + name.slice(0, -3) + ".out", "w");
let written = 0;
while (written < o) {
  written += writeSync(outFd, buf, written, o - written);
}
closeSync(outFd);

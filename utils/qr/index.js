// ============================================================================
// QR — real QR code encoder (byte mode · ECC level M · versions 1–6)
//
// Vendored, dependency-free implementation of the standard QR algorithm
// (same structure as Kazuhiko Arase's reference qrcode-generator, MIT) so the
// ticket page renders a *scannable* code — the previous 9×9 `buildQrPattern`
// was decorative only and no gate scanner could read it.
//
// Versions 1–6 at level M. v1–v3 are single-block; v4–v6 split the data into
// blocks whose codewords are interleaved (added 2026-11-21: the server's QR
// contents are 76 characters, the phone-signed payload they replace was 42).
// Byte-mode capacity: v1=14 · v2=26 · v3=42 · v4=62 · v5=84 · v6=106 chars.
// Ticket references
// (`BI-XXXXXXXXXX` = 13, synth `TRG-2026-XXXXXX` = 15) fit v1/v2; the
// encoder auto-picks the smallest version and the best mask by penalty
// score. Verified module-for-module against python-qrcode.
//
// API: qrMatrix(text) → { size, get(row, col) → boolean }
// ============================================================================

/** Block structure at ECC M — [blocks, dataCodewordsPerBlock, ecCodewordsPerBlock] (ISO 18004, table 9). */
const BLOCKS_M = {
  1: [1, 16, 10],
  2: [1, 28, 16],
  3: [1, 44, 26],
  4: [2, 32, 18],
  5: [2, 43, 24],
  6: [4, 27, 16],
};

/** Byte-mode capacity per version at ECC M (data codewords − the 2-byte header). */
const BYTE_CAPACITY_M = [14, 26, 42, 62, 84, 106];

/** Alignment-pattern centre for v2…v6 (v1 has none; only the far corner survives the finder overlap cull). */
const ALIGNMENT_CENTER = { 2: 18, 3: 22, 4: 26, 5: 30, 6: 34 };

// ── GF(256) arithmetic (poly 0x11d) ─────────────────────────────────────────

const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

/**
 * Multiply in GF(256).
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

/**
 * Reed-Solomon error-correction codewords for one block.
 * @param {number[]} data - data codewords
 * @param {number} ecCount - number of EC codewords
 * @returns {number[]}
 */
const rsEncode = (data, ecCount) => {
  // Generator polynomial: Π (x − α^i), i = 0..ecCount−1
  let gen = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j += 1) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], GF_EXP[i]);
    }
    gen = next;
  }
  const rem = new Array(ecCount).fill(0);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.shift();
    rem.push(0);
    for (let j = 0; j < ecCount; j += 1) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
};

// ── Bit buffer → codewords ──────────────────────────────────────────────────

/**
 * Encode text (byte mode) into the final codeword sequence for a version.
 * @param {string} text
 * @param {number} version
 * @returns {number[]}
 */
const buildCodewords = (text, version) => {
  const [blocks, perBlock, ecPerBlock] = BLOCKS_M[version];
  const dataCount = blocks * perBlock;
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i -= 1) {
      bits.push((value >> i) & 1);
    }
  };
  push(0b0100, 4); // byte mode
  push(text.length, 8); // char count (8 bits for v1-9)
  for (let i = 0; i < text.length; i += 1) {
    push(text.charCodeAt(i), 8);
  }
  // Terminator (up to 4 zero bits), then pad to byte boundary
  const capacityBits = dataCount * 8;
  push(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) {
      byte = (byte << 1) | bits[i + j];
    }
    data.push(byte);
  }
  const PADS = [0xec, 0x11];
  for (let i = 0; data.length < dataCount; i += 1) {
    data.push(PADS[i % 2]);
  }
  // Split into blocks, protect each, then interleave: data codewords first
  // (block 1's first, block 2's first, …), the error-correction ones after.
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < blocks; b += 1) {
    const block = data.slice(b * perBlock, (b + 1) * perBlock);
    dataBlocks.push(block);
    ecBlocks.push(rsEncode(block, ecPerBlock));
  }
  const out = [];
  for (let i = 0; i < perBlock; i += 1) {
    dataBlocks.forEach((block) => out.push(block[i]));
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    ecBlocks.forEach((block) => out.push(block[i]));
  }
  return out;
};

// ── Matrix construction ─────────────────────────────────────────────────────

/** @type {((i: number, j: number) => boolean)[]} The 8 standard mask predicates. */
const MASKS = [
  (i, j) => (i + j) % 2 === 0,
  (i) => i % 2 === 0,
  (i, j) => j % 3 === 0,
  (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
  (i, j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
];

/**
 * BCH-protected 15-bit format info for (ECC M, mask).
 * @param {number} mask
 * @returns {number}
 */
const formatBits = (mask) => {
  const data = (0b00 << 3) | mask; // ECC M = 00
  const G15 = 0b10100110111;
  const bitLen = (n) => {
    let len = 0;
    while (n !== 0) {
      len += 1;
      n >>>= 1;
    }
    return len;
  };
  let d = data << 10;
  while (bitLen(d) - bitLen(G15) >= 0) {
    d ^= G15 << (bitLen(d) - bitLen(G15));
  }
  return ((data << 10) | d) ^ 0b101010000010010;
};

/**
 * Build the full module matrix for one mask choice.
 * @param {number} version
 * @param {number[]} codewords
 * @param {number} mask
 * @returns {(boolean|null)[][]}
 */
const buildMatrix = (version, codewords, mask) => {
  const size = version * 4 + 17;
  /** @type {(boolean|null)[][]} null = unset data area */
  const m = Array.from({ length: size }, () => new Array(size).fill(null));

  const setFinder = (top, left) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) {
          continue;
        }
        const inRing =
          r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6);
        const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        m[rr][cc] = inRing || inCore;
      }
    }
  };
  setFinder(0, 0);
  setFinder(0, size - 7);
  setFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    if (m[i][6] === null) {
      m[i][6] = i % 2 === 0;
    }
    if (m[6][i] === null) {
      m[6][i] = i % 2 === 0;
    }
  }

  // Alignment pattern (v2+)
  const center = ALIGNMENT_CENTER[version];
  if (center) {
    for (let r = -2; r <= 2; r += 1) {
      for (let c = -2; c <= 2; c += 1) {
        m[center + r][center + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1;
      }
    }
  }

  // Format info (both copies) + dark module
  const fmt = formatBits(mask);
  for (let i = 0; i < 15; i += 1) {
    const bit = ((fmt >> i) & 1) === 1;
    // Copy 1 — around the top-left finder
    if (i < 6) {
      m[i][8] = bit;
    } else if (i < 8) {
      m[i + 1][8] = bit;
    } else if (i === 8) {
      m[8][7] = bit;
    } else {
      m[8][15 - i - 1] = bit;
    }
    // Copy 2 — split between top-right and bottom-left
    if (i < 8) {
      m[8][size - i - 1] = bit;
    } else {
      m[size - 15 + i][8] = bit;
    }
  }
  m[size - 8][8] = true; // dark module

  // Zigzag data placement
  const maskFn = MASKS[mask];
  let byteIndex = 0;
  let bitIndex = 7;
  let row = size - 1;
  let inc = -1;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) {
      col -= 1;
    }
    for (;;) {
      for (let c = 0; c < 2; c += 1) {
        if (m[row][col - c] === null) {
          let dark = false;
          if (byteIndex < codewords.length) {
            dark = ((codewords[byteIndex] >> bitIndex) & 1) === 1;
          }
          if (maskFn(row, col - c)) {
            dark = !dark;
          }
          m[row][col - c] = dark;
          bitIndex -= 1;
          if (bitIndex === -1) {
            byteIndex += 1;
            bitIndex = 7;
          }
        }
      }
      row += inc;
      if (row < 0 || row >= size) {
        row -= inc;
        inc = -inc;
        break;
      }
    }
  }
  return m;
};

/**
 * Standard 4-rule penalty score — lower is better.
 * @param {(boolean|null)[][]} m
 * @returns {number}
 */
const penalty = (m) => {
  const size = m.length;
  let score = 0;
  const runScore = (getter) => {
    for (let i = 0; i < size; i += 1) {
      let run = 1;
      let prev = getter(i, 0);
      for (let j = 1; j < size; j += 1) {
        const cur = getter(i, j);
        if (cur === prev) {
          run += 1;
        } else {
          if (run >= 5) {
            score += 3 + (run - 5);
          }
          run = 1;
          prev = cur;
        }
      }
      if (run >= 5) {
        score += 3 + (run - 5);
      }
    }
  };
  runScore((i, j) => m[i][j]);
  runScore((i, j) => m[j][i]);

  for (let i = 0; i < size - 1; i += 1) {
    for (let j = 0; j < size - 1; j += 1) {
      const v = m[i][j];
      if (m[i][j + 1] === v && m[i + 1][j] === v && m[i + 1][j + 1] === v) {
        score += 3;
      }
    }
  }

  const FINDER_RUN = [true, false, true, true, true, false, true];
  const hasPattern = (getter, i, j) => {
    for (let k = 0; k < 7; k += 1) {
      if (getter(i, j + k) !== FINDER_RUN[k]) {
        return false;
      }
    }
    const lightBefore = j - 4 >= 0 && [1, 2, 3, 4].every((k) => getter(i, j - k) === false);
    const lightAfter = j + 10 < size && [7, 8, 9, 10].every((k) => getter(i, j + k) === false);
    return lightBefore || lightAfter;
  };
  for (let i = 0; i < size; i += 1) {
    for (let j = 0; j <= size - 7; j += 1) {
      if (hasPattern((a, b) => m[a][b], i, j)) {
        score += 40;
      }
      if (hasPattern((a, b) => m[b][a], i, j)) {
        score += 40;
      }
    }
  }

  let dark = 0;
  for (let i = 0; i < size; i += 1) {
    for (let j = 0; j < size; j += 1) {
      if (m[i][j]) {
        dark += 1;
      }
    }
  }
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
};

/**
 * Encode text into a scannable QR module matrix (byte mode, ECC M, best mask).
 * @param {string} text - payload, e.g. the ticket reference "BI-0QJYGMAHSP"
 * @returns {{ size: number, get: (row: number, col: number) => boolean, mask: number, version: number }}
 * @throws {Error} when the payload exceeds v6-M capacity (106 chars)
 */
const qrMatrix = (text) => {
  const version = BYTE_CAPACITY_M.findIndex((capacity) => text.length <= capacity) + 1;
  if (!version) {
    throw new Error(`qrMatrix: payload too long (${text.length} > 106)`);
  }
  const codewords = buildCodewords(text, version);
  let best = null;
  let bestMask = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = buildMatrix(version, codewords, mask);
    const s = penalty(candidate);
    if (s < bestScore) {
      best = candidate;
      bestScore = s;
      bestMask = mask;
    }
  }
  const matrix = best;
  return {
    size: matrix.length,
    get: (row, col) => matrix[row][col] === true,
    mask: bestMask,
    version,
  };
};

export { qrMatrix };

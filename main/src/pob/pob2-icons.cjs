'use strict';
// Passive tree icons from the player's own Path of Building 2 install (TreeData/<version>/skills*.dds.zst).
// Each file is a zstd-compressed DDS texture array in BC1: decoded here, packed into one atlas per sheet.
// Nothing is downloaded and no game art ships with the app.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const DDS_MAGIC = 0x20534444; // "DDS "
const DDS_HEADER_BYTES = 4 + 124;
const DX10_HEADER_BYTES = 20;
const DXGI_BC1 = [70, 71, 72]; // BC1 typeless, unorm, unorm_srgb
const MAX_SHEET_BYTES = 64 * 1024 * 1024;
const ATLAS_COLUMNS = 16;
// Icons are drawn at most a few dozen px wide: bigger sheets use the first mip of at least this size,
// which keeps the decoded atlases (and the app's memory) about four times smaller.
const MAX_ICON_CELL = 64;
// skills_64_64_BC1.dds.zst → { kind: 'skills', size: '64' }; skills-disabled_... → kind 'disabled'.
const SHEET_RE = /^skills(-disabled)?_(\d+)_(\d+)_BC1\.dds\.zst$/i;

function sheetKey(fileName) {
  const m = SHEET_RE.exec(fileName);
  return m ? { disabled: !!m[1], key: m[2] } : null;
}

function decompress(file) {
  if (typeof zlib.zstdDecompressSync !== 'function') throw new Error('zstd not available in this Node.js');
  const raw = fs.readFileSync(file);
  return zlib.zstdDecompressSync(raw, { maxOutputLength: MAX_SHEET_BYTES });
}

/** DDS (DX10 header, BC1, 2D array) → { width, height, layers, mips, dataOffset }. */
function parseDds(buf) {
  if (buf.length < DDS_HEADER_BYTES || buf.readUInt32LE(0) !== DDS_MAGIC) throw new Error('not a DDS file');
  const height = buf.readUInt32LE(12);
  const width = buf.readUInt32LE(16);
  const mips = Math.max(1, buf.readUInt32LE(28));
  const fourCC = buf.toString('ascii', 84, 88);
  let layers = 1;
  let dataOffset = DDS_HEADER_BYTES;
  if (fourCC === 'DX10') {
    const dxgi = buf.readUInt32LE(DDS_HEADER_BYTES);
    if (!DXGI_BC1.includes(dxgi)) throw new Error(`unsupported DXGI format ${dxgi}`);
    layers = Math.max(1, buf.readUInt32LE(DDS_HEADER_BYTES + 12));
    dataOffset += DX10_HEADER_BYTES;
  } else if (fourCC !== 'DXT1') {
    throw new Error(`unsupported DDS format ${fourCC}`);
  }
  return { width, height, layers, mips, dataOffset };
}

const blocksOf = (n) => Math.max(1, Math.ceil(n / 4));

function mipBytes(width, height, level) {
  return blocksOf(Math.max(1, width >> level)) * blocksOf(Math.max(1, height >> level)) * 8;
}

function rgb565(c, out) {
  const r = (c >> 11) & 31;
  const g = (c >> 5) & 63;
  const b = c & 31;
  out[0] = (r << 3) | (r >> 2);
  out[1] = (g << 2) | (g >> 4);
  out[2] = (b << 3) | (b >> 2);
}

/** Decodes one BC1 surface into `dst` (RGBA) at (dx, dy), with `stride` pixels per row. */
function decodeBc1(src, offset, width, height, dst, stride, dx, dy) {
  const c0 = [0, 0, 0];
  const c1 = [0, 0, 0];
  const palette = new Uint8Array(16);
  const bw = blocksOf(width);
  const bh = blocksOf(height);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const o = offset + (by * bw + bx) * 8;
      const a = src.readUInt16LE(o);
      const b = src.readUInt16LE(o + 2);
      const bits = src.readUInt32LE(o + 4);
      rgb565(a, c0);
      rgb565(b, c1);
      for (let k = 0; k < 3; k++) {
        palette[k] = c0[k];
        palette[4 + k] = c1[k];
        if (a > b) {
          palette[8 + k] = (2 * c0[k] + c1[k] + 1) / 3;
          palette[12 + k] = (c0[k] + 2 * c1[k] + 1) / 3;
        } else {
          palette[8 + k] = (c0[k] + c1[k]) >> 1;
          palette[12 + k] = 0;
        }
      }
      palette[3] = 255;
      palette[7] = 255;
      palette[11] = 255;
      palette[15] = a > b ? 255 : 0;
      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) break;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const idx = (bits >>> (2 * (py * 4 + px))) & 3;
          const d = ((dy + y) * stride + dx + x) * 4;
          dst[d] = palette[idx * 4];
          dst[d + 1] = palette[idx * 4 + 1];
          dst[d + 2] = palette[idx * 4 + 2];
          dst[d + 3] = palette[idx * 4 + 3];
        }
      }
    }
  }
}

/** Smallest mip level still at least `maxCell` px wide (0 when the top mip is already that small). */
function mipLevelFor(width, mips, maxCell) {
  let level = 0;
  while (level + 1 < mips && width >> (level + 1) >= maxCell) level++;
  return level;
}

/**
 * Every layer packed left to right in rows of ATLAS_COLUMNS, at the mip chosen by mipLevelFor.
 * → { cell, cellHeight, cols, rows, count, width, height, rgba }.
 */
function sheetAtlas(file, maxCell = MAX_ICON_CELL) {
  const buf = decompress(file);
  const dds = parseDds(buf);
  const level = mipLevelFor(dds.width, dds.mips, maxCell);
  const cell = Math.max(1, dds.width >> level);
  const cellHeight = Math.max(1, dds.height >> level);
  const cols = Math.min(ATLAS_COLUMNS, dds.layers);
  const rows = Math.ceil(dds.layers / cols);
  const stride = cols * cell;
  const rgba = Buffer.alloc(stride * rows * cellHeight * 4);
  let layerBytes = 0;
  let levelOffset = 0;
  for (let l = 0; l < dds.mips; l++) {
    if (l < level) levelOffset += mipBytes(dds.width, dds.height, l);
    layerBytes += mipBytes(dds.width, dds.height, l);
  }
  if (dds.dataOffset + layerBytes * dds.layers > buf.length) throw new Error('DDS file is truncated');
  for (let i = 0; i < dds.layers; i++) {
    const x = (i % cols) * cell;
    const y = Math.floor(i / cols) * cellHeight;
    decodeBc1(buf, dds.dataOffset + i * layerBytes + levelOffset, cell, cellHeight, rgba, stride, x, y);
  }
  return { cell, cellHeight, cols, rows, count: dds.layers, width: stride, height: rows * cellHeight, rgba };
}

/** RGBA → BGRA in place (the byte order nativeImage expects). */
function toBgra(rgba) {
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i];
    rgba[i] = rgba[i + 2];
    rgba[i + 2] = r;
  }
  return rgba;
}

/** Icon path → { sheet, index } (index 0-based in the sheet's atlas), from tree.json's ddsCoords. */
function iconIndex(tree) {
  const out = new Map();
  for (const [fileName, coords] of Object.entries(tree.ddsCoords || {})) {
    const s = sheetKey(fileName);
    if (!s || s.disabled || !coords || typeof coords !== 'object') continue;
    for (const [icon, n] of Object.entries(coords)) {
      if (!out.has(icon) && Number.isInteger(n) && n >= 1) out.set(icon, { sheet: s.key, index: n - 1 });
    }
  }
  return out;
}

/**
 * Atlases of one tree version as PNG bytes: { [sheet]: { cell, cols, count, png, pngDisabled } }.
 * `encodePng(bgra, width, height)` is injected so this stays testable outside Electron.
 */
function buildIconSheets(dir, encodePng) {
  const sheets = {};
  const files = fs.readdirSync(dir);
  for (const name of files) {
    const s = sheetKey(name);
    if (!s || s.disabled) continue;
    const atlas = sheetAtlas(path.join(dir, name));
    const entry = {
      cell: atlas.cell,
      cols: atlas.cols,
      count: atlas.count,
      png: encodePng(toBgra(atlas.rgba), atlas.width, atlas.height),
      pngDisabled: null,
    };
    const dimName = files.find((f) => {
      const d = sheetKey(f);
      return d && d.disabled && d.key === s.key;
    });
    if (dimName) {
      const dim = sheetAtlas(path.join(dir, dimName));
      if (dim.count === atlas.count && dim.cell === atlas.cell) entry.pngDisabled = encodePng(toBgra(dim.rgba), dim.width, dim.height);
    }
    sheets[s.key] = entry;
  }
  return sheets;
}

Object.assign(exports, { buildIconSheets, iconIndex, sheetAtlas, sheetKey, parseDds, decodeBc1, mipLevelFor });

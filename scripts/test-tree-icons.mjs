// Usage: npm run test:tree-icons
// Synthetic DDS/BC1 cases always run; with Path of Building 2 installed, its real icon sheets are decoded too.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const icons = require('../main/src/pob/pob2-icons.cjs');
const pob2Data = require('../main/src/pob/pob2-data.cjs');

let errors = 0;
let checked = 0;
const ok = (cond, msg) => {
  checked++;
  if (!cond && ++errors <= 30) console.log('ERROR: ' + msg);
};
const same = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);

if (typeof zlib.zstdCompressSync !== 'function') {
  console.log('This Node.js has no zstd (needs 22.15+): test skipped.');
  process.exit(0);
}

// --- sheet names ---
same(icons.sheetKey('skills_64_64_BC1.dds.zst'), { disabled: false, key: '64' }, 'normal sheet name');
same(icons.sheetKey('skills-disabled_128_128_BC1.dds.zst'), { disabled: true, key: '128' }, 'disabled sheet name');
same(icons.sheetKey('group-background_100_100_BC7.dds.zst'), null, 'other files are not icon sheets');
same(icons.sheetKey('skills_64_64_BC7.dds.zst'), null, 'only BC1 sheets');

// --- synthetic DDS: 4x4 BC1, 2 array layers, 1 mip ---
function dds({ width = 4, height = 4, layers, blocks, fourCC = 'DX10', dxgi = 71, mips = 1 }) {
  const head = Buffer.alloc(148);
  head.writeUInt32LE(0x20534444, 0);
  head.writeUInt32LE(124, 4);
  head.writeUInt32LE(height, 12);
  head.writeUInt32LE(width, 16);
  head.writeUInt32LE(mips, 28);
  head.write(fourCC, 84, 'ascii');
  head.writeUInt32LE(dxgi, 128);
  head.writeUInt32LE(3, 132);
  head.writeUInt32LE(layers, 140);
  return Buffer.concat([head, ...blocks]);
}
// One BC1 block: two RGB565 colours and 16 two-bit indices.
function block(c0, c1, indices) {
  const b = Buffer.alloc(8);
  b.writeUInt16LE(c0, 0);
  b.writeUInt16LE(c1, 2);
  let bits = 0;
  indices.forEach((v, i) => (bits |= v << (2 * i)));
  b.writeUInt32LE(bits >>> 0, 4);
  return b;
}
const RED = 0xf800;
const BLUE = 0x001f;
const all = (v) => Array(16).fill(v);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gde-tree-icons-'));
try {
  const file = path.join(dir, 'skills_4_4_BC1.dds.zst');
  // Layer 0: four-colour mode (c0 > c1), all c0 = red. Layer 1: three-colour mode (c0 <= c1), index 3 = transparent.
  const layer1 = [0, 1, 2, 3, ...all(3).slice(4)];
  fs.writeFileSync(file, zlib.zstdCompressSync(dds({ layers: 2, blocks: [block(RED, BLUE, all(0)), block(BLUE, RED, layer1)] })));
  const a = icons.sheetAtlas(file);
  same([a.cell, a.cols, a.rows, a.count, a.width, a.height], [4, 2, 1, 2, 8, 4], 'atlas size');
  const px = (x, y) => [...a.rgba.subarray((y * a.width + x) * 4, (y * a.width + x) * 4 + 4)];
  same(px(0, 0), [255, 0, 0, 255], 'layer 0 is red');
  same(px(3, 3), [255, 0, 0, 255], 'layer 0 last pixel is red');
  same(px(4, 0), [0, 0, 255, 255], 'layer 1 first pixel = c0 (blue)');
  same(px(5, 0), [255, 0, 0, 255], 'layer 1 second pixel = c1 (red)');
  same(px(6, 0), [127, 0, 127, 255], 'three-colour mode: index 2 = half way (rounded down)');
  same(px(7, 0), [0, 0, 0, 0], 'three-colour mode: index 3 = transparent');

  // Four-colour mode thirds.
  const thirds = path.join(dir, 'skills_8_8_BC1.dds.zst');
  fs.writeFileSync(thirds, zlib.zstdCompressSync(dds({ layers: 1, blocks: [block(RED, 0, [2, 3, ...all(0).slice(2)])] })));
  const t = icons.sheetAtlas(thirds);
  same([...t.rgba.subarray(0, 8)], [170, 0, 0, 255, 85, 0, 0, 255], 'four-colour mode: indices 2 and 3 = thirds');

  // Big sheets use a smaller mip: 8x8 layers with 2 mips, asked for cells of at most 4 px.
  same([icons.mipLevelFor(128, 8, 64), icons.mipLevelFor(64, 7, 64), icons.mipLevelFor(172, 8, 64), icons.mipLevelFor(128, 1, 64)], [1, 0, 1, 0], 'mip level per sheet size');
  const mipped = path.join(dir, 'skills_8_8_BC1.dds.zst');
  // Each layer: mip 0 (4 blocks) then mip 1 (1 block). Layer 0 mip 1 blue, layer 1 mip 1 red.
  const mip0 = [block(RED, 0, all(0)), block(RED, 0, all(0)), block(RED, 0, all(0)), block(RED, 0, all(0))];
  fs.writeFileSync(mipped, zlib.zstdCompressSync(dds({ width: 8, height: 8, layers: 2, mips: 2, blocks: [...mip0, block(BLUE, 0, all(0)), ...mip0, block(RED, 0, all(0))] })));
  const m = icons.sheetAtlas(mipped, 4);
  same([m.cell, m.cellHeight, m.width, m.height], [4, 4, 8, 4], 'atlas of the smaller mip');
  same([...m.rgba.subarray(0, 4)], [0, 0, 255, 255], 'layer 0 reads its mip 1');
  same([...m.rgba.subarray(16, 20)], [255, 0, 0, 255], 'layer 1 reads its mip 1');
  same(icons.sheetAtlas(mipped, 64).cell, 8, 'no smaller mip than asked');

  // Broken files fail instead of drawing garbage.
  const bad = (name, buf, msg) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, zlib.zstdCompressSync(buf));
    let threw = false;
    try {
      icons.sheetAtlas(f);
    } catch {
      threw = true;
    }
    ok(threw, msg);
  };
  bad('skills_1_1_BC1.dds.zst', Buffer.from('not a dds file at all, just text'), 'not a DDS');
  bad('skills_2_2_BC1.dds.zst', dds({ layers: 2, blocks: [block(RED, BLUE, all(0))] }), 'truncated array');
  bad('skills_3_3_BC1.dds.zst', dds({ layers: 1, blocks: [block(RED, BLUE, all(0))], dxgi: 98 }), 'BC7 refused');

  // Sheets: the greyed sheet is paired with the normal one by size.
  fs.writeFileSync(path.join(dir, 'skills-disabled_4_4_BC1.dds.zst'), fs.readFileSync(file));
  for (const f of ['skills_1_1_BC1.dds.zst', 'skills_2_2_BC1.dds.zst', 'skills_3_3_BC1.dds.zst']) fs.rmSync(path.join(dir, f));
  const encoded = [];
  const sheets = icons.buildIconSheets(dir, (bgra, w, h) => (encoded.push([w, h, bgra[0], bgra[2]]), new Uint8Array([w, h])));
  same(Object.keys(sheets).sort(), ['4', '8'], 'one entry per sheet size');
  same([sheets['4'].cell, sheets['4'].cols, sheets['4'].count], [4, 2, 2], 'sheet layout');
  ok(sheets['4'].pngDisabled !== null && sheets['8'].pngDisabled === null, 'greyed sheet only where the file exists');
  ok(encoded.some(([w, h, b, r]) => w === 8 && h === 4 && b === 0 && r === 255), 'encoder receives BGRA (red pixel = B 0, R 255)');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

// --- ddsCoords → atlas cell (1-based in tree.json, 0-based in the atlas) ---
const idx = icons.iconIndex({
  ddsCoords: {
    'skills_64_64_BC1.dds.zst': { 'Art/a.dds': 1, 'Art/b.dds': 7 },
    'skills-disabled_64_64_BC1.dds.zst': { 'Art/a.dds': 1 },
    'skills_128_128_BC1.dds.zst': { 'Art/c.dds': 3, 'Art/bad.dds': 0 },
    'group-background_100_100_BC7.dds.zst': { 'Art/g.dds': 1 },
  },
});
same(idx.get('Art/a.dds'), { sheet: '64', index: 0 }, 'first cell');
same(idx.get('Art/b.dds'), { sheet: '64', index: 6 }, 'seventh cell');
same(idx.get('Art/c.dds'), { sheet: '128', index: 2 }, 'other sheet');
ok(!idx.has('Art/bad.dds') && !idx.has('Art/g.dds'), 'invalid index and non-icon sheets left out');

// --- real Path of Building 2, when installed ---
const tree = pob2Data.treeJson('', '');
if (!tree.ok) {
  console.log('Path of Building 2 not found: only the synthetic cases ran.');
} else {
  const nodes = Object.values(tree.data.nodes);
  const withIcon = nodes.filter((n) => n.icon);
  ok(withIcon.length > nodes.length / 2, `most nodes have an icon (${withIcon.length}/${nodes.length})`);
  ok(nodes.filter((n) => n.stats?.length).length > nodes.length / 2, 'most nodes have a description');
  const notable = nodes.find((n) => n.notable && n.icon && n.stats?.length);
  ok(!!notable, 'a notable with icon and description');
  const sheets = icons.buildIconSheets(findTreeDir(), (bgra, w, h) => new Uint8Array([w & 255, h & 255]));
  for (const n of withIcon) {
    const s = sheets[n.icon.sheet];
    if (!s || n.icon.index >= s.count) {
      ok(false, `icon of "${n.name}" outside its sheet ${JSON.stringify(n.icon)}`);
      break;
    }
  }
  ok(Object.values(sheets).every((s) => s.pngDisabled), 'every PoB2 sheet has its greyed version');
  console.log(`PoB2: tree ${tree.data.version}, ${withIcon.length} icons in ${Object.keys(sheets).length} sheets.`);
}

// TreeData folder of the newest tree version of the detected install.
function findTreeDir() {
  const { detectCommonPobInstallation, validatePobPath } = require('../main/src/pob/pob-discovery.cjs');
  const program = validatePobPath(detectCommonPobInstallation('')).programPath;
  return path.join(program, 'TreeData', tree.data.version);
}

console.log(`${checked} checks, ${errors} error(s)`);
process.exit(errors ? 1 : 0);

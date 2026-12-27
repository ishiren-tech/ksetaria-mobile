// @ts-check
/*
 * Makes the fonts that animate the familiar in the widgets
 * (plugins/widgetFamiliar.swift): assets/fonts/KsetariaSwitch.ttf, for her two
 * poses, and KsetariaMask.ttf, for her blink. A widget can only keep a timer
 * ticking, so she is shown and hidden by timers in these fonts: every two digits
 * in a row become one character, a solid square or nothing, like all other
 * characters. A timer's seconds, always its last two digits, are then solid for
 * one second of every two (KsetariaSwitch) or two of every four (KsetariaMask).
 *
 * Run from the project folder, after changing it: node scripts/make-mask-font.js
 * The widgets pick them up at the next native build (plugins/withWidgetFonts.js).
 */
const fs = require('fs');
const path = require('path');

const EM = 1000;
const FIRST = 0x20;
const LAST = 0x7e;

/** @param {number[]} values */
const int16s = (...values) => {
  const out = Buffer.alloc(values.length * 2);
  values.forEach((value, i) => out.writeUInt16BE(value & 0xffff, i * 2));
  return out;
};
/** @param {Buffer} data */
const padded = (data) => Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
/** @param {Buffer} data */
const checksum = (data) => {
  const all = padded(data);
  let sum = 0;
  for (let i = 0; i < all.length; i += 4) sum = (sum + all.readUInt32BE(i)) >>> 0;
  return sum;
};

/** @param {string} family @param {number} solid Seconds solid, then as many blank. */
function make(family, solid) {
  // Glyph 0 (missing) and 1 are blank, 2 is the square, and 3 to 12 are the
  // digits, blank by themselves. All are one em wide.
  const GLYPHS = 13;
  const DIGIT = 3;
  const square = Buffer.concat([
    int16s(1, 0, 0, EM, EM, 3, 0),
    Buffer.alloc(4, 1),
    int16s(0, 0, EM, 0),
    int16s(0, EM, 0, -EM),
  ]);
  const count = LAST - FIRST + 1;
  const glyphs = Array.from({ length: count }, (_, i) => {
    const digit = FIRST + i - 0x30;
    return digit >= 0 && digit <= 9 ? DIGIT + digit : 1;
  });
  const cmap = int16s(
    ...[0, 1, 3, 1, 0, 12],
    ...[4, 32 + count * 2, 0, 4, 4, 1, 0],
    ...[LAST, 0xffff, 0, FIRST, 0xffff, 0, 1, 4, 0],
    ...glyphs
  );
  // Two digits become one glyph: a ligature, under `ccmp`, which is always on.
  const digits = Array.from({ length: 10 }, (_, digit) => digit);
  const pairs = digits.map((tens) =>
    int16s(
      10,
      ...digits.map((units) => 22 + units * 6),
      ...digits.flatMap((units) => [(tens * 10 + units) % (solid * 2) < solid ? 2 : 1, 2, DIGIT + units])
    )
  );
  const gsub = Buffer.concat([
    int16s(1, 0, 10, 30, 44),
    // Scripts (the default one), features (ccmp), and the one lookup.
    int16s(1, 0x4446, 0x4c54, 8, 4, 0, 0, 0xffff, 1, 0),
    int16s(1, 0x6363, 0x6d70, 8, 0, 1, 0),
    int16s(1, 4, 4, 0, 1, 8),
    int16s(1, 26, 10, ...digits.map((tens) => 50 + tens * pairs[0].length)),
    int16s(1, 10, ...digits.map((digit) => DIGIT + digit)),
    ...pairs,
  ]);
  const head = Buffer.alloc(54);
  head.writeUInt32BE(0x00010000, 0);
  head.writeUInt32BE(0x00010000, 4);
  head.writeUInt32BE(0x5f0f3cf5, 12);
  int16s(0x000b, EM).copy(head, 16);
  int16s(0, 0, EM, EM, 0, 8, 2, 0, 0).copy(head, 36);
  const hhea = int16s(1, 0, EM, 0, 0, EM, 0, 0, EM, 1, 0, 0, 0, 0, 0, 0, 0, GLYPHS);
  const maxp = int16s(1, 0, GLYPHS, 4, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0);
  const os2 = Buffer.alloc(96);
  int16s(4, EM, 400, 5, 0).copy(os2, 0);
  os2.write('KSET', 58, 'latin1');
  int16s(0x40, FIRST, LAST, EM, 0, 0, EM, 0).copy(os2, 62);
  int16s(EM, EM, 0, 0x20, 0).copy(os2, 86);
  const post = Buffer.alloc(32);
  post.writeUInt32BE(0x00030000, 0);
  post.writeUInt32BE(1, 12);

  /** @type {[number, string][]} */
  const names = [
    [1, family],
    [2, 'Regular'],
    [3, `1.0;${family}`],
    [4, family],
    [6, `${family}-Regular`],
  ];
  const strings = names.map(([, text]) => Buffer.from(text, 'utf16le').swap16());
  let at = 0;
  const records = names.map(([id], i) => {
    const record = int16s(3, 1, 0x409, id, strings[i].length, at);
    at += strings[i].length;
    return record;
  });
  const name = Buffer.concat([
    int16s(0, names.length, 6 + names.length * 12),
    ...records,
    ...strings,
  ]);

  /** @type {[string, Buffer][]} */
  const tables = [
    ['GSUB', gsub],
    ['OS/2', os2],
    ['cmap', cmap],
    ['glyf', square],
    ['head', head],
    ['hhea', hhea],
    ['hmtx', int16s(...Array.from({ length: GLYPHS }, () => [EM, 0]).flat())],
    ['loca', int16s(0, 0, 0, ...Array(GLYPHS - 2).fill(square.length / 2))],
    ['maxp', maxp],
    ['name', name],
    ['post', post],
  ];
  let offset = 12 + tables.length * 16;
  let headAt = 0;
  const directory = tables.map(([tag, data]) => {
    if (tag === 'head') headAt = offset;
    const entry = Buffer.alloc(16);
    entry.write(tag, 0, 'latin1');
    entry.writeUInt32BE(checksum(data), 4);
    entry.writeUInt32BE(offset, 8);
    entry.writeUInt32BE(data.length, 12);
    offset += padded(data).length;
    return entry;
  });
  const font = Buffer.concat([
    int16s(1, 0, tables.length, 128, 3, tables.length * 16 - 128),
    ...directory,
    ...tables.map(([, data]) => padded(data)),
  ]);
  font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, headAt + 8);
  fs.writeFileSync(path.join(__dirname, `../assets/fonts/${family}.ttf`), font);
  console.log(`Made assets/fonts/${family}.ttf (${font.length} bytes)`);
}

make('KsetariaSwitch', 1);
make('KsetariaMask', 2);

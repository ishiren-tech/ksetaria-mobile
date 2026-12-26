// @ts-check
/*
 * Makes the widgets' fonts from ones with digits that are hard to read. Their
 * licence (SIL OFL, kept beside the fonts) allows a changed copy as long as it
 * goes by another name.
 *
 * KsetariaClock.ttf, the clock's: Press Start 2P with a symmetrical 8 and a
 * plain 1. The original's 8 is lopsided, as old arcade games drew it, and reads
 * as broken on a clock; its 1, with a wide foot and hardly a tip, reads as an
 * upside-down T.
 *
 * KsetariaPixel-Regular.ttf and KsetariaPixel-Bold.ttf, for all other text:
 * Pixelify Sans with a 2 that has a slanted neck and a flat foot, and a 5 with a
 * flat top and a straight back. The original's 2 ends in a hook and reads as an 8
 * when small; its 5 has a slanted middle and reads as an S.
 *
 * Run from the project folder, after changing it: node scripts/make-digit-fonts.js
 * The widgets pick them up at the next native build (plugins/withWidgetFonts.js).
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '../assets/fonts');

/** @typedef {Record<string, number[][][]>} Digits Each outline, then any holes the other way round. */

/**
 * The clock's, 7 pixels high: 8 pixels to the em, and up one, as the font's
 * digits stand a pixel above the baseline.
 * @type {Digits}
 */
// prettier-ignore
const CLOCK_PIXELS = {
  1: [
    [[4,7],[6,7],[6,0],[4,0],[4,4],[2,4],[2,5],[3,5],[3,6],[4,6]],
  ],
  8: [
    [[1,7],[6,7],[6,6],[7,6],[7,4],[6,4],[6,3],[7,3],[7,1],[6,1],
     [6,0],[1,0],[1,1],[0,1],[0,3],[1,3],[1,4],[0,4],[0,6],[1,6]],
    [[2,4],[5,4],[5,6],[2,6]],
    [[2,1],[5,1],[5,3],[2,3]],
  ],
};
/** @type {Digits} */
const CLOCK = Object.fromEntries(
  Object.entries(CLOCK_PIXELS).map(([digit, contours]) => [
    digit,
    contours.map((contour) => contour.map(([x, y]) => [x * 125, (y + 1) * 125])),
  ])
);

/** In font units, on the lines of the font's own digits. @type {Digits} */
// prettier-ignore
const PIXEL_REGULAR = {
  2: [
    [[60,-12],[60,88],[151,88],[151,179],[241,179],[241,270],[332,270],[332,359],[423,359],
     [423,530],[161,530],[161,440],[60,440],[60,540],[151,540],[151,631],[433,631],[433,540],
     [525,540],[525,350],[433,350],[433,260],[342,260],[342,169],[251,169],[251,88],[525,88],
     [525,-12]],
  ],
  5: [
    [[151,-12],[151,78],[60,78],[60,179],[161,179],[161,88],[423,88],[423,260],[60,260],
     [60,631],[525,631],[525,530],[161,530],[161,350],[433,350],[433,270],[525,270],[525,78],
     [433,78],[433,-12]],
  ],
};
/** @type {Digits} */
// prettier-ignore
const PIXEL_BOLD = {
  2: [
    [[61,-11],[61,125],[149,125],[149,211],[237,211],[237,297],[326,297],[326,381],[414,381],
     [414,501],[188,501],[188,416],[61,416],[61,552],[149,552],[149,638],[453,638],[453,552],
     [542,552],[542,331],[453,331],[453,246],[365,246],[365,160],[276,160],[276,125],[542,125],
     [542,-11]],
  ],
  5: [
    [[149,-11],[149,74],[61,74],[61,211],[188,211],[188,125],[414,125],[414,246],[61,246],
     [61,638],[542,638],[542,501],[188,501],[188,381],[453,381],[453,297],[542,297],[542,74],
     [453,74],[453,-11]],
  ],
};

/**
 * @param {object} options
 * @param {string} options.source The original, from node_modules.
 * @param {Digits} options.digits The new digits, in font units.
 * @param {string} options.family
 * @param {'Regular' | 'Bold'} options.style
 * @param {string} options.postscript What the widgets call it.
 * @param {string} options.file
 */
function make({ source, digits, family, style, postscript, file }) {
  const font = fs.readFileSync(require.resolve(source));

  /** @type {Map<string, Buffer>} */
  const tables = new Map();
  for (let i = 0; i < font.readUInt16BE(4); i += 1) {
    const at = 12 + i * 16;
    const start = font.readUInt32BE(at + 8);
    tables.set(
      font.toString('latin1', at, at + 4),
      Buffer.from(font.subarray(start, start + font.readUInt32BE(at + 12)))
    );
  }
  /** @param {string} tag */
  const table = (tag) => {
    const found = tables.get(tag);
    if (!found) throw new Error(`The font has no ${tag} table`);
    return found;
  };
  /** @param {number[]} values */
  const int16s = (values) => {
    const out = Buffer.alloc(values.length * 2);
    values.forEach((value, i) => out.writeInt16BE(value, i * 2));
    return out;
  };

  /** The glyph a character is drawn with, from a format 4 cmap. @param {number} code */
  function glyphFor(code) {
    const cmap = table('cmap');
    for (let i = 0; i < cmap.readUInt16BE(2); i += 1) {
      const sub = cmap.readUInt32BE(4 + i * 8 + 4);
      if (cmap.readUInt16BE(sub) !== 4) continue;
      const size = cmap.readUInt16BE(sub + 6);
      for (let at = 0; at < size; at += 2) {
        if (code > cmap.readUInt16BE(sub + 14 + at)) continue;
        const starts = sub + 16 + size + at;
        const first = cmap.readUInt16BE(starts);
        if (code < first) break;
        const delta = cmap.readUInt16BE(starts + size);
        const range = cmap.readUInt16BE(starts + size * 2);
        if (!range) return (code + delta) & 0xffff;
        const glyph = cmap.readUInt16BE(starts + size * 2 + range + (code - first) * 2);
        return glyph ? (glyph + delta) & 0xffff : 0;
      }
    }
    throw new Error(`No glyph for character ${code}`);
  }

  // The new glyphs, in place of the old ones.
  const maxp = table('maxp');
  const metrics = table('hhea').readUInt16BE(34);
  /** A glyph's left side bearing must match its outline, or it is drawn shifted. @param {number} glyph @param {number} left */
  const setBearing = (glyph, left) => {
    const at = glyph < metrics ? glyph * 4 + 2 : metrics * 4 + (glyph - metrics) * 2;
    table('hmtx').writeInt16BE(left, at);
  };
  /** @type {Map<number, Buffer>} */
  const drawn = new Map();
  for (const [digit, contours] of Object.entries(digits)) {
    const glyph = glyphFor(digit.charCodeAt(0));
    const points = contours.flat();
    let last = -1;
    const ends = contours.map((contour) => (last += contour.length));
    /** @param {0 | 1} axis */
    const steps = (axis) => points.map((point, i) => point[axis] - (i ? points[i - 1][axis] : 0));
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const left = Math.min(...xs);
    drawn.set(
      glyph,
      Buffer.concat([
        int16s([contours.length, left, Math.min(...ys), Math.max(...xs), Math.max(...ys)]),
        int16s([...ends, 0]),
        Buffer.alloc(points.length, 1), // Every point on the outline, with two-byte steps.
        int16s(steps(0)),
        int16s(steps(1)),
      ])
    );
    setBearing(glyph, left);
    maxp.writeUInt16BE(Math.max(maxp.readUInt16BE(6), points.length), 6);
    maxp.writeUInt16BE(Math.max(maxp.readUInt16BE(8), contours.length), 8);
  }
  const loca = table('loca');
  const glyf = table('glyf');
  if (table('head').readInt16BE(50) !== 0) throw new Error('Expected short glyph offsets');
  /** @param {number} i */
  const oldGlyph = (i) =>
    glyf.subarray(loca.readUInt16BE(i * 2) * 2, loca.readUInt16BE(i * 2 + 2) * 2);
  const glyphs = [];
  const offsets = [0];
  for (let i = 0; i < loca.length / 2 - 1; i += 1) {
    const glyph = drawn.get(i) ?? oldGlyph(i);
    glyphs.push(glyph, Buffer.alloc(glyph.length % 2));
    offsets.push(offsets[i] + (glyph.length + (glyph.length % 2)) / 2);
  }
  tables.set('glyf', Buffer.concat(glyphs));
  const newLoca = Buffer.alloc(offsets.length * 2);
  offsets.forEach((offset, i) => newLoca.writeUInt16BE(offset, i * 2));
  tables.set('loca', newLoca);

  // Its new name; the copyright and licence stay.
  /** @type {Record<number, string>} */
  const NAMES = {
    1: family,
    2: style,
    3: `1.0;${postscript}`,
    4: style === 'Regular' ? family : `${family} ${style}`,
    6: postscript,
  };
  const name = table('name');
  const texts = name.readUInt16BE(4);
  const records = [];
  const strings = [];
  let length = 0;
  for (let i = 0; i < name.readUInt16BE(2); i += 1) {
    const record = Buffer.from(name.subarray(6 + i * 12, 18 + i * 12));
    const id = record.readUInt16BE(6);
    if (id === 16 || id === 17 || id === 25) continue;
    const start = texts + record.readUInt16BE(10);
    let text = Buffer.from(name.subarray(start, start + record.readUInt16BE(8)));
    if (NAMES[id]) {
      const wide = record.readUInt16BE(0) !== 1;
      text = wide ? Buffer.from(NAMES[id], 'utf16le').swap16() : Buffer.from(NAMES[id], 'latin1');
    }
    record.writeUInt16BE(text.length, 8);
    record.writeUInt16BE(length, 10);
    length += text.length;
    records.push(record);
    strings.push(text);
  }
  tables.set(
    'name',
    Buffer.concat([int16s([0, records.length, 6 + records.length * 12]), ...records, ...strings])
  );

  /** @param {Buffer} data */
  function checksum(data) {
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
    let sum = 0;
    for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
    return sum;
  }
  table('head').writeUInt32BE(0, 8);
  const header = Buffer.from(font.subarray(0, 12));
  const directory = [];
  const bodies = [];
  let offset = 12 + tables.size * 16;
  let headAt = 0;
  for (const [tag, data] of tables) {
    if (tag === 'head') headAt = offset;
    const entry = Buffer.alloc(16);
    entry.write(tag, 0, 'latin1');
    entry.writeUInt32BE(checksum(data), 4);
    entry.writeUInt32BE(offset, 8);
    entry.writeUInt32BE(data.length, 12);
    directory.push(entry);
    const padding = Buffer.alloc((4 - (data.length % 4)) % 4);
    bodies.push(data, padding);
    offset += data.length + padding.length;
  }
  const made = Buffer.concat([header, ...directory, ...bodies]);
  made.writeUInt32BE((0xb1b0afba - checksum(made)) >>> 0, headAt + 8);

  fs.writeFileSync(path.join(OUT, file), made);
  console.log(`Made assets/fonts/${file} (${made.length} bytes)`);
}

/** @param {string} from A font package. @param {string} to */
const copyLicence = (from, to) =>
  fs.copyFileSync(
    path.join(path.dirname(require.resolve(`${from}/package.json`)), 'LICENSE_FONT'),
    path.join(OUT, to)
  );

fs.mkdirSync(OUT, { recursive: true });
make({
  source: '@expo-google-fonts/press-start-2p/400Regular/PressStart2P_400Regular.ttf',
  digits: CLOCK,
  family: 'Ksetaria Clock',
  style: 'Regular',
  postscript: 'KsetariaClock-Regular',
  file: 'KsetariaClock.ttf',
});
copyLicence('@expo-google-fonts/press-start-2p', 'KsetariaClock-LICENSE.txt');
make({
  source: '@expo-google-fonts/pixelify-sans/400Regular/PixelifySans_400Regular.ttf',
  digits: PIXEL_REGULAR,
  family: 'Ksetaria Pixel',
  style: 'Regular',
  postscript: 'KsetariaPixel-Regular',
  file: 'KsetariaPixel-Regular.ttf',
});
make({
  source: '@expo-google-fonts/pixelify-sans/700Bold/PixelifySans_700Bold.ttf',
  digits: PIXEL_BOLD,
  family: 'Ksetaria Pixel',
  style: 'Bold',
  postscript: 'KsetariaPixel-Bold',
  file: 'KsetariaPixel-Bold.ttf',
});
copyLicence('@expo-google-fonts/pixelify-sans', 'KsetariaPixel-LICENSE.txt');

// Minimal PDF writer for one-page receipts (no PDF library in the project, docs 13: avoid new dependencies).
// Text uses embedded TrueType fonts (Sarabun Thai + Latin subsets, fonts.ts) as CIDFontType2 / Identity-H with a
// ToUnicode map, so Thai shows on any viewer and can be copied/searched. Thai is not shaped by a layout engine:
// marks are drawn at the font's default positions, with one fix-up for a tone mark over an upper vowel (ที่).
import { deflateSync, inflateSync } from 'node:zlib';
import { latin400, latin700, thai400, thai700 } from './fonts';

// ── TrueType (from WOFF 1.0) ─────────────────────────────────────────────────────────────────

/** WOFF 1.0 → plain sfnt (tables zlib-inflated, 4-byte aligned). */
export function woffToSfnt(woff: Buffer): Buffer {
  if (woff.toString('latin1', 0, 4) !== 'wOFF') throw new Error('not a WOFF font');
  const flavor = woff.readUInt32BE(4);
  const n = woff.readUInt16BE(12);
  const tables: { tag: string; data: Buffer; checksum: number }[] = [];
  for (let i = 0; i < n; i++) {
    const e = 44 + i * 20;
    const tag = woff.toString('latin1', e, e + 4);
    const off = woff.readUInt32BE(e + 4);
    const comp = woff.readUInt32BE(e + 8);
    const orig = woff.readUInt32BE(e + 12);
    const checksum = woff.readUInt32BE(e + 16);
    const raw = woff.subarray(off, off + comp);
    tables.push({ tag, data: comp < orig ? inflateSync(raw) : Buffer.from(raw), checksum });
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const head = Buffer.alloc(12 + 16 * n);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(n, 4);
  let p = 1;
  let log = 0;
  while (p * 2 <= n) {
    p *= 2;
    log++;
  }
  head.writeUInt16BE(p * 16, 6);
  head.writeUInt16BE(log, 8);
  head.writeUInt16BE(n * 16 - p * 16, 10);
  const parts: Buffer[] = [head];
  let offset = head.length;
  tables.forEach((t, i) => {
    const e = 12 + i * 16;
    head.write(t.tag, e, 'latin1');
    head.writeUInt32BE(t.checksum, e + 4);
    head.writeUInt32BE(offset, e + 8);
    head.writeUInt32BE(t.data.length, e + 12);
    const pad = (4 - (t.data.length % 4)) % 4;
    parts.push(t.data, Buffer.alloc(pad));
    offset += t.data.length + pad;
  });
  return Buffer.concat(parts);
}

export interface TtFont {
  name: string;
  sfnt: Buffer;
  unitsPerEm: number;
  ascent: number;
  descent: number;
  bbox: [number, number, number, number];
  /** code point → glyph id */
  cmap: Map<number, number>;
  /** advance width per glyph id (font units) */
  advance: number[];
}

function tableOf(sfnt: Buffer, tag: string): Buffer | null {
  const n = sfnt.readUInt16BE(4);
  for (let i = 0; i < n; i++) {
    const e = 12 + i * 16;
    if (sfnt.toString('latin1', e, e + 4) === tag) {
      const off = sfnt.readUInt32BE(e + 8);
      return sfnt.subarray(off, off + sfnt.readUInt32BE(e + 12));
    }
  }
  return null;
}

function parseCmap(t: Buffer): Map<number, number> {
  const out = new Map<number, number>();
  const n = t.readUInt16BE(2);
  const subs: { pid: number; eid: number; off: number; fmt: number }[] = [];
  for (let i = 0; i < n; i++) {
    const e = 4 + i * 8;
    const off = t.readUInt32BE(e + 4);
    subs.push({ pid: t.readUInt16BE(e), eid: t.readUInt16BE(e + 2), off, fmt: t.readUInt16BE(off) });
  }
  const pick = subs.find((s) => s.fmt === 12) ?? subs.find((s) => s.fmt === 4 && (s.pid === 3 || s.pid === 0));
  if (!pick) return out;
  const o = pick.off;
  if (pick.fmt === 12) {
    const groups = t.readUInt32BE(o + 12);
    for (let g = 0; g < groups; g++) {
      const e = o + 16 + g * 12;
      const start = t.readUInt32BE(e);
      const end = t.readUInt32BE(e + 4);
      const gid = t.readUInt32BE(e + 8);
      for (let c = start; c <= end && c - start < 0x10000; c++) out.set(c, gid + (c - start));
    }
    return out;
  }
  const segX2 = t.readUInt16BE(o + 6);
  const ends = o + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  for (let s = 0; s < segX2 / 2; s++) {
    const end = t.readUInt16BE(ends + s * 2);
    const start = t.readUInt16BE(starts + s * 2);
    const delta = t.readInt16BE(deltas + s * 2);
    const ro = t.readUInt16BE(ranges + s * 2);
    for (let c = start; c <= end && c !== 0xffff; c++) {
      let gid: number;
      if (ro === 0) gid = (c + delta) & 0xffff;
      else {
        const at = ranges + s * 2 + ro + (c - start) * 2;
        gid = t.readUInt16BE(at);
        if (gid) gid = (gid + delta) & 0xffff;
      }
      if (gid) out.set(c, gid);
    }
  }
  return out;
}

export function parseFont(name: string, woffBase64: string): TtFont {
  const sfnt = woffToSfnt(Buffer.from(woffBase64, 'base64'));
  const head = tableOf(sfnt, 'head')!;
  const hhea = tableOf(sfnt, 'hhea')!;
  const hmtx = tableOf(sfnt, 'hmtx')!;
  const maxp = tableOf(sfnt, 'maxp')!;
  const numGlyphs = maxp.readUInt16BE(4);
  const numH = hhea.readUInt16BE(34);
  const advance: number[] = [];
  for (let g = 0; g < numGlyphs; g++) advance.push(hmtx.readUInt16BE(Math.min(g, numH - 1) * 4));
  return {
    name,
    sfnt,
    unitsPerEm: head.readUInt16BE(18),
    bbox: [head.readInt16BE(36), head.readInt16BE(38), head.readInt16BE(40), head.readInt16BE(42)],
    ascent: hhea.readInt16BE(4),
    descent: hhea.readInt16BE(6),
    cmap: parseCmap(tableOf(sfnt, 'cmap')!),
    advance,
  };
}

let fontCache: { regular: TtFont[]; bold: TtFont[] } | null = null;
/** [Latin, Thai] per weight; parsed once. */
function fonts() {
  fontCache ??= {
    regular: [parseFont('SarabunLatin', latin400), parseFont('SarabunThai', thai400)],
    bold: [parseFont('SarabunLatin-Bold', latin700), parseFont('SarabunThai-Bold', thai700)],
  };
  return fontCache;
}

// ── text runs ────────────────────────────────────────────────────────────────────────────────

const UPPER_VOWEL = new Set([0x0e31, 0x0e34, 0x0e35, 0x0e36, 0x0e37, 0x0e47]);
const TONE = new Set([0x0e48, 0x0e49, 0x0e4a, 0x0e4b, 0x0e4c]);
const SARA_AM = 0x0e33;

interface Glyph {
  font: number; // index into the weight's [Latin, Thai]
  gid: number;
  cp: number;
  /** advance in 1/1000 em */
  w: number;
  /** raise (1/1000 em) for a tone mark stacked on an upper vowel */
  rise: number;
}

function glyphs(text: string, set: TtFont[]): Glyph[] {
  const out: Glyph[] = [];
  const cps = [...text.normalize('NFC')].map((ch) => ch.codePointAt(0)!);
  cps.forEach((cp, i) => {
    const prev = cps[i - 1] ?? 0;
    const next = cps[i + 1] ?? 0;
    // Latin subset first for ASCII/punctuation (also spaces); Thai subset for Thai letters and ฿
    let fi = set.findIndex((f) => f.cmap.has(cp));
    let gid = fi >= 0 ? set[fi].cmap.get(cp)! : 0;
    if (fi < 0) {
      fi = 0;
      gid = set[0].cmap.get(0x3f) ?? 0; // '?'
    }
    const f = set[fi];
    // the default tone mark sits just above the consonant; over an upper vowel (ที่) or before sara am (น้ำ) it goes up
    const stacked = TONE.has(cp) && (UPPER_VOWEL.has(prev) || next === SARA_AM);
    out.push({ font: fi, gid, cp, w: (f.advance[gid] * 1000) / f.unitsPerEm, rise: stacked ? 290 : 0 });
  });
  return out;
}

// ── document ─────────────────────────────────────────────────────────────────────────────────

export interface TextOpts {
  size?: number;
  bold?: boolean;
  /** #RRGGBB */
  color?: string;
  align?: 'left' | 'right' | 'center';
}

const rgb = (hex = '#000000') => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(3)).join(' ');
};
const num = (n: number) => (Math.round(n * 100) / 100).toString();

/** A4 page, coordinates in points from the top left. */
export class PdfPage {
  readonly width = 595.28;
  readonly height = 841.89;
  private ops: string[] = [];
  /** fonts used: key "<weight>:<index>" */
  private used = new Map<string, Map<number, number>>(); // font key → gid → code point

  measure(text: string, o: TextOpts = {}): number {
    const set = o.bold ? fonts().bold : fonts().regular;
    return (glyphs(text, set).reduce((n, g) => n + g.w, 0) * (o.size ?? 12)) / 1000;
  }

  text(x: number, y: number, text: string, o: TextOpts = {}) {
    const size = o.size ?? 12;
    const weight = o.bold ? 'bold' : 'regular';
    const set = fonts()[weight];
    const gs = glyphs(text, set);
    const width = (gs.reduce((n, g) => n + g.w, 0) * size) / 1000;
    const x0 = o.align === 'right' ? x - width : o.align === 'center' ? x - width / 2 : x;
    const out: string[] = ['BT', `${rgb(o.color)} rg`, `1 0 0 1 ${num(x0)} ${num(this.height - y)} Tm`, '0 Ts']; // Ts (rise) outlives ET: start each text at 0
    let cur = '';
    let curRise = 0;
    let buf = '';
    const flush = () => {
      if (buf) out.push(`<${buf}> Tj`);
      buf = '';
    };
    for (const g of gs) {
      const key = `${weight}:${g.font}`;
      if (!this.used.has(key)) this.used.set(key, new Map());
      this.used.get(key)!.set(g.gid, g.cp);
      if (key !== cur) {
        flush();
        out.push(`/F${weight === 'bold' ? 'B' : 'R'}${g.font} ${size} Tf`);
        cur = key;
      }
      const rise = (g.rise * size) / 1000;
      if (rise !== curRise) {
        flush();
        out.push(`${num(rise)} Ts`);
        curRise = rise;
      }
      buf += g.gid.toString(16).padStart(4, '0');
    }
    flush();
    out.push('ET');
    this.ops.push(out.join('\n'));
    return width;
  }

  line(x1: number, y1: number, x2: number, y2: number, width = 1, color = '#000000', dash?: number[]) {
    this.ops.push(
      `${rgb(color)} RG ${num(width)} w ${dash ? `[${dash.join(' ')}] 0 d` : '[] 0 d'} ${num(x1)} ${num(this.height - y1)} m ${num(x2)} ${num(this.height - y2)} l S`,
    );
  }

  rect(x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; width?: number } = {}) {
    const box = `${num(x)} ${num(this.height - y - h)} ${num(w)} ${num(h)} re`;
    if (o.fill && o.stroke) this.ops.push(`${rgb(o.fill)} rg ${rgb(o.stroke)} RG ${num(o.width ?? 1)} w ${box} B`);
    else if (o.fill) this.ops.push(`${rgb(o.fill)} rg ${box} f`);
    else this.ops.push(`${rgb(o.stroke)} RG ${num(o.width ?? 1)} w ${box} S`);
  }

  /** The finished one-page PDF. */
  toBuffer(meta: { title?: string } = {}): Buffer {
    const objs: (string | Buffer)[] = [];
    const add = (o: string | Buffer) => {
      objs.push(o);
      return objs.length;
    };
    const stream = (dict: string, data: Buffer) =>
      Buffer.concat([
        Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`, 'latin1'),
        data,
        Buffer.from('\nendstream', 'latin1'),
      ]);

    const catalog = add('');
    const pages = add('');
    const page = add('');
    const fontRefs: string[] = [];
    for (const [key, used] of this.used) {
      const [weight, idx] = key.split(':') as ['regular' | 'bold', string];
      const f = fonts()[weight][Number(idx)];
      const scale = 1000 / f.unitsPerEm;
      const file = add(stream(`/Filter /FlateDecode /Length1 ${f.sfnt.length}`, deflateSync(f.sfnt)));
      const desc = add(
        `<< /Type /FontDescriptor /FontName /${f.name} /Flags 4 /FontBBox [${f.bbox.map((v) => Math.round(v * scale)).join(' ')}] /ItalicAngle 0 /Ascent ${Math.round(f.ascent * scale)} /Descent ${Math.round(f.descent * scale)} /CapHeight ${Math.round(f.ascent * scale * 0.7)} /StemV 80 /FontFile2 ${file} 0 R >>`,
      );
      const gids = [...used.keys()].sort((a, b) => a - b);
      const w = gids.map((g) => `${g} [${Math.round(f.advance[g] * scale)}]`).join(' ');
      const cid = add(
        `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${f.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 0 /W [${w}] >>`,
      );
      const hex = (n: number) => n.toString(16).padStart(4, '0').toUpperCase();
      const utf16 = (cp: number) =>
        cp > 0xffff ? hex(0xd800 + ((cp - 0x10000) >> 10)) + hex(0xdc00 + ((cp - 0x10000) & 0x3ff)) : hex(cp);
      const cmap = [
        '/CIDInit /ProcSet findresource begin 12 dict begin begincmap',
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def',
        '1 begincodespacerange <0000> <FFFF> endcodespacerange',
        ...chunks(gids, 100).map(
          (c) =>
            `${c.length} beginbfchar\n${c.map((g) => `<${hex(g)}> <${utf16(used.get(g)!)}>`).join('\n')}\nendbfchar`,
        ),
        'endcmap CMapName currentdict /CMap defineresource pop end end',
      ].join('\n');
      const toUni = add(stream('', Buffer.from(cmap, 'latin1')));
      const type0 = add(
        `<< /Type /Font /Subtype /Type0 /BaseFont /${f.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUni} 0 R >>`,
      );
      fontRefs.push(`/F${weight === 'bold' ? 'B' : 'R'}${idx} ${type0} 0 R`);
    }
    const content = add(stream('/Filter /FlateDecode', deflateSync(Buffer.from(this.ops.join('\n'), 'latin1'))));
    const info = add(`<< /Title ${pdfString(meta.title ?? '')} /Producer (Botanic Card Quest) >>`);
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
    objs[pages - 1] = `<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`;
    objs[page - 1] =
      `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Resources << /Font << ${fontRefs.join(' ')} >> >> /Contents ${content} 0 R >>`;

    const parts: Buffer[] = [Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    let len = parts[0].length;
    const offsets: number[] = [];
    objs.forEach((o, i) => {
      offsets.push(len);
      const b = Buffer.concat([
        Buffer.from(`${i + 1} 0 obj\n`, 'latin1'),
        typeof o === 'string' ? Buffer.from(o, 'latin1') : o,
        Buffer.from('\nendobj\n', 'latin1'),
      ]);
      parts.push(b);
      len += b.length;
    });
    const xref = [
      `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`,
      ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`),
    ].join('');
    parts.push(
      Buffer.from(
        `${xref}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${len}\n%%EOF\n`,
        'latin1',
      ),
    );
    return Buffer.concat(parts);
  }
}

function chunks<T>(a: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}

/** PDF text string in UTF-16BE with BOM (document info). */
function pdfString(s: string): string {
  const hex = [...s].map((ch) => {
    const cp = ch.codePointAt(0)!;
    const u = (n: number) => n.toString(16).padStart(4, '0');
    return cp > 0xffff ? u(0xd800 + ((cp - 0x10000) >> 10)) + u(0xdc00 + ((cp - 0x10000) & 0x3ff)) : u(cp);
  });
  return `<FEFF${hex.join('')}>`;
}

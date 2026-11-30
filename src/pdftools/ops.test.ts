import { describe, expect, it } from 'vitest';
import { zlibSync } from 'fflate';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import {
  A4,
  PdfOpenError,
  PdfOpsError,
  addPageNumbers,
  extractPages,
  imagesToPdf,
  inspectPdf,
  jpegOrientation,
  mergePdfs,
  placeBox,
  rotatePages,
  sniffImageType,
  splitPdf,
  stampImage,
  stampText,
} from './ops';

/* ───── 시험용 재료 ───── */

/** 쪽마다 너비를 다르게 해서(100, 101, …) 어느 쪽인지 알아볼 수 있게 한다. */
async function makePdf(pages: number, baseWidth = 100, height = 200): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([baseWidth + i, height]);
  return doc.save();
}

async function widths(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => p.getWidth());
}

function crc32(data: Uint8Array): number {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return ~crc >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** 단색 RGBA PNG */
function makePng(width: number, height: number): Uint8Array {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) raw.set([200, 30, 30, 128], y * (1 + width * 4) + 1 + x * 4);
  }
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlibSync(raw)), pngChunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

/** 머리말만 있는 JPEG. pdf-lib 는 크기만 읽고 픽셀은 풀지 않으므로 이걸로 충분하다. */
function makeJpeg(width: number, height: number, orientation?: number): Uint8Array {
  const bytes: number[] = [0xff, 0xd8];
  if (orientation) {
    bytes.push(0xff, 0xe1, 0x00, 34, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00);
    bytes.push(0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08);
    bytes.push(0x00, 0x01);
    bytes.push(0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00);
    bytes.push(0x00, 0x00, 0x00, 0x00);
  }
  bytes.push(0xff, 0xc0, 0x00, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3);
  bytes.push(1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0);
  bytes.push(0xff, 0xd9);
  return new Uint8Array(bytes);
}

/** /Encrypt 가 달린 PDF. 실제로 암호화하지는 않지만 pdf-lib 는 이 표시만 보고 거절한다. */
async function makeEncryptedPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([100, 100]);
  doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({ Filter: PDFName.of('Standard'), V: 1, R: 2 }));
  return doc.save({ useObjectStreams: false });
}

/* ───── 시험 ───── */

describe('open / inspect', () => {
  it('counts pages', async () => {
    expect(await inspectPdf(await makePdf(4))).toEqual({ pageCount: 4 });
  });

  it('reports password-protected files with a typed error', async () => {
    const error = await inspectPdf(await makeEncryptedPdf()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfOpenError);
    expect((error as PdfOpenError).code).toBe('encrypted');
  });

  it('reports non-PDF bytes as invalid', async () => {
    const error = await inspectPdf(new TextEncoder().encode('hello, not a pdf')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfOpenError);
    expect((error as PdfOpenError).code).toBe('invalid');
  });
});

describe('mergePdfs', () => {
  it('adds up page counts and keeps file order', async () => {
    const merged = await mergePdfs([await makePdf(2, 100), await makePdf(3, 300), await makePdf(1, 500)]);
    expect(await widths(merged)).toEqual([100, 101, 300, 301, 302, 500]);
  });

  it('says which file could not be opened', async () => {
    const error = await mergePdfs([await makePdf(1), await makeEncryptedPdf()]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfOpenError);
    expect((error as PdfOpenError).index).toBe(1);
  });
});

describe('extractPages', () => {
  it('keeps the requested order, duplicates included', async () => {
    const out = await extractPages(await makePdf(5), [4, 0, 2, 0]);
    expect(await widths(out)).toEqual([104, 100, 102, 100]);
  });

  it('refuses pages that do not exist', async () => {
    const error = await extractPages(await makePdf(2), [0, 2]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfOpsError);
    expect((error as PdfOpsError).code).toBe('page-out-of-range');
  });
});

describe('splitPdf', () => {
  it('writes one file per group', async () => {
    const outs = await splitPdf(await makePdf(5), [[0, 1], [2, 3], [4]]);
    expect(outs).toHaveLength(3);
    expect(await widths(outs[0])).toEqual([100, 101]);
    expect(await widths(outs[1])).toEqual([102, 103]);
    expect(await widths(outs[2])).toEqual([104]);
  });
});

describe('rotatePages', () => {
  it('rotates every page when no range is given', async () => {
    const doc = await PDFDocument.load(await rotatePages(await makePdf(3), 90));
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([90, 90, 90]);
  });

  it('rotates only the chosen pages', async () => {
    const doc = await PDFDocument.load(await rotatePages(await makePdf(3), 180, [1]));
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 180, 0]);
  });

  it('adds to an existing rotation and wraps at 360', async () => {
    const once = await rotatePages(await makePdf(1), 270);
    const twice = await PDFDocument.load(await rotatePages(once, 180));
    expect(twice.getPage(0).getRotation().angle).toBe(90);
  });
});

describe('placeBox', () => {
  const page = { x: 0, y: 0, width: 600, height: 800, rotation: 0 };

  it('anchors inside the margin on an upright page', () => {
    expect(placeBox(page, { width: 100, height: 20 }, 'br', 10)).toMatchObject({ x: 490, y: 10, rotate: 0 });
    expect(placeBox(page, { width: 100, height: 20 }, 'tl', 10)).toMatchObject({ x: 10, y: 770 });
    expect(placeBox(page, { width: 100, height: 20 }, 'c', 10)).toMatchObject({ cx: 300, cy: 400 });
  });

  it('follows what the reader sees on a rotated page', () => {
    const at = placeBox({ ...page, rotation: 90 }, { width: 100, height: 20 }, 'bl', 10);
    expect(at.rotate).toBe(90);
    expect(at.x).toBeCloseTo(590);
    expect(at.y).toBeCloseTo(10);
  });

  it('respects a crop box that does not start at zero', () => {
    expect(placeBox({ ...page, x: 50, y: 30 }, { width: 100, height: 20 }, 'bl', 10)).toMatchObject({ x: 60, y: 40 });
  });
});

describe('addPageNumbers', () => {
  it('keeps the page count and sizes, and adds a font to every page', async () => {
    const input = await makePdf(4);
    const out = await addPageNumbers(input, { position: 'bottom-right', start: 3, fontSize: 9, format: '{n} / {total}' });
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(4);
    expect(await widths(out)).toEqual([100, 101, 102, 103]);
    expect(out.length).toBeGreaterThan(input.length);
    for (const page of doc.getPages()) expect(page.node.Resources()?.has(PDFName.of('Font'))).toBe(true);
  });

  it('works on already rotated pages and for every position', async () => {
    const rotated = await rotatePages(await makePdf(2), 90);
    for (const position of ['bottom-center', 'bottom-right', 'top-right'] as const) {
      const doc = await PDFDocument.load(await addPageNumbers(rotated, { position }));
      expect(doc.getPageCount()).toBe(2);
    }
  });
});

describe('stamps', () => {
  it('stampText keeps the page count and only touches the range', async () => {
    const input = await makePdf(3);
    const out = await stampText(input, { text: 'CONFIDENTIAL', anchor: 'c', opacity: 0.25, rotation: 45, scale: 0.5, pages: [0, 2] });
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(3);
    const hasContent = doc.getPages().map((p) => p.node.Contents() !== undefined);
    expect(hasContent).toEqual([true, false, true]);
  });

  it('stampText refuses text the standard font cannot draw', async () => {
    const error = await stampText(await makePdf(1), { text: '대외비' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfOpsError);
    expect((error as PdfOpsError).code).toBe('unsupported-text');
  });

  it('stampImage keeps the page count with PNG and JPEG stamps', async () => {
    const input = await makePdf(3);
    for (const image of [makePng(8, 4), makeJpeg(8, 4)]) {
      const out = await stampImage(input, { image, anchor: 'tr', opacity: 0.5, rotation: -30, scale: 0.4, pages: [1] });
      const doc = await PDFDocument.load(out);
      expect(doc.getPageCount()).toBe(3);
      expect(doc.getPage(1).node.Resources()?.has(PDFName.of('XObject'))).toBe(true);
      expect(doc.getPage(0).node.Contents()).toBeUndefined();
    }
  });

  it('stampImage refuses files that are not PNG or JPEG', async () => {
    const error = await stampImage(await makePdf(1), { image: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]) }).catch((e: unknown) => e);
    expect((error as PdfOpsError).code).toBe('unsupported-image');
  });
});

describe('imagesToPdf', () => {
  it('detects image types and EXIF orientation', () => {
    expect(sniffImageType(makePng(2, 2))).toBe('png');
    expect(sniffImageType(makeJpeg(2, 2))).toBe('jpg');
    expect(sniffImageType(new Uint8Array(20))).toBeNull();
    expect(jpegOrientation(makeJpeg(2, 2))).toBe(1);
    expect(jpegOrientation(makeJpeg(2, 2, 6))).toBe(6);
  });

  it('makes each page the size of its image', async () => {
    const doc = await PDFDocument.load(await imagesToPdf([makePng(40, 30), makeJpeg(120, 80)]));
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getSize()).toEqual({ width: 40, height: 30 });
    expect(doc.getPage(1).getSize()).toEqual({ width: 120, height: 80 });
  });

  it('stands a sideways phone photo upright', async () => {
    const doc = await PDFDocument.load(await imagesToPdf([makeJpeg(120, 80, 6)]));
    expect(doc.getPage(0).getSize()).toEqual({ width: 80, height: 120 });
  });

  it('fits images on A4, turning the sheet for wide images', async () => {
    const doc = await PDFDocument.load(await imagesToPdf([makePng(30, 40), makePng(40, 30)], { pageSize: 'a4', margin: 20 }));
    expect(doc.getPage(0).getSize()).toEqual({ width: A4[0], height: A4[1] });
    expect(doc.getPage(1).getSize()).toEqual({ width: A4[1], height: A4[0] });
    const fixed = await PDFDocument.load(await imagesToPdf([makePng(40, 30)], { pageSize: 'a4', orientation: 'portrait' }));
    expect(fixed.getPage(0).getSize()).toEqual({ width: A4[0], height: A4[1] });
  });

  it('names the image it could not read', async () => {
    const error = await imagesToPdf([makePng(2, 2), new Uint8Array(32)]).catch((e: unknown) => e);
    expect((error as PdfOpsError).code).toBe('unsupported-image');
    expect((error as PdfOpsError).index).toBe(1);
  });
});

describe('outputs survive further edits', () => {
  it('chains merge → rotate → number → stamp → extract', async () => {
    let bytes = await mergePdfs([await makePdf(2), await makePdf(2, 300)]);
    bytes = await rotatePages(bytes, 90, [0]);
    bytes = await addPageNumbers(bytes);
    bytes = await stampImage(bytes, { image: makePng(4, 4) });
    bytes = await extractPages(bytes, [3, 0]);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getWidth()).toBe(301);
    expect(doc.getPage(1).getRotation().angle).toBe(90);
    // 손으로 돌린 쪽도 pdf-lib 의 degrees 와 같은 단위인지 확인
    expect(degrees(90).angle).toBe(90);
  });
});

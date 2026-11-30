import { EncryptedPDFError, PDFDocument, StandardFonts, degrees, rgb, type PDFImage, type PDFPage } from 'pdf-lib';

export type PdfOpenCode = 'encrypted' | 'invalid';

/** PDF 를 열지 못한 까닭. index 는 여러 파일을 다룰 때 몇 번째 파일인지. */
export class PdfOpenError extends Error {
  code: PdfOpenCode;
  index?: number;
  constructor(code: PdfOpenCode, index?: number) {
    super(code === 'encrypted' ? 'PDF is password-protected' : 'File is not a readable PDF');
    this.name = 'PdfOpenError';
    this.code = code;
    this.index = index;
  }
}

export type PdfOpsCode = 'unsupported-text' | 'unsupported-image' | 'page-out-of-range' | 'nothing-to-do';

export class PdfOpsError extends Error {
  code: PdfOpsCode;
  index?: number;
  constructor(code: PdfOpsCode, index?: number) {
    super(code);
    this.name = 'PdfOpsError';
    this.code = code;
    this.index = index;
  }
}

export async function openPdf(bytes: Uint8Array, index?: number): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes);
  } catch (e) {
    const encrypted = e instanceof EncryptedPDFError || /encrypt/i.test(e instanceof Error ? e.message : '');
    throw new PdfOpenError(encrypted ? 'encrypted' : 'invalid', index);
  }
}

export async function inspectPdf(bytes: Uint8Array): Promise<{ pageCount: number }> {
  const doc = await openPdf(bytes);
  return { pageCount: doc.getPageCount() };
}

function checkPages(pages: number[], pageCount: number): void {
  for (const p of pages) {
    if (!Number.isInteger(p) || p < 0 || p >= pageCount) throw new PdfOpsError('page-out-of-range');
  }
}

function allPages(doc: PDFDocument): number[] {
  return doc.getPageIndices();
}

/* ───── 합치기 · 뽑기 · 나누기 · 돌리기 ───── */

export async function mergePdfs(files: Uint8Array[]): Promise<Uint8Array> {
  if (files.length === 0) throw new PdfOpsError('nothing-to-do');
  const out = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    const src = await openPdf(files[i], i);
    const copied = await out.copyPages(src, allPages(src));
    copied.forEach((p) => out.addPage(p));
  }
  return out.save();
}

async function copyOut(src: PDFDocument, pages: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pages);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

/** pages 에 적힌 순서대로 뽑는다. 같은 쪽이 두 번 있으면 두 번 들어간다. */
export async function extractPages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const src = await openPdf(bytes);
  if (pages.length === 0) throw new PdfOpsError('nothing-to-do');
  checkPages(pages, src.getPageCount());
  return copyOut(src, pages);
}

/** 묶음마다 파일 하나. */
export async function splitPdf(bytes: Uint8Array, groups: number[][]): Promise<Uint8Array[]> {
  const src = await openPdf(bytes);
  const usable = groups.filter((g) => g.length > 0);
  if (usable.length === 0) throw new PdfOpsError('nothing-to-do');
  usable.forEach((g) => checkPages(g, src.getPageCount()));
  const outputs: Uint8Array[] = [];
  for (const group of usable) outputs.push(await copyOut(src, group));
  return outputs;
}

export type RotateAngle = 90 | 180 | 270;

function normAngle(a: number): number {
  return ((Math.round(a) % 360) + 360) % 360;
}

/** 시계 방향으로 더 돌린다. 이미 돌아가 있던 쪽은 그 위에 더한다. pages 를 빼면 전부. */
export async function rotatePages(bytes: Uint8Array, angle: RotateAngle, pages?: number[]): Promise<Uint8Array> {
  const doc = await openPdf(bytes);
  const targets = pages ?? allPages(doc);
  checkPages(targets, doc.getPageCount());
  for (const i of new Set(targets)) {
    const page = doc.getPage(i);
    page.setRotation(degrees(normAngle(page.getRotation().angle + angle)));
  }
  return doc.save();
}

/* ───── 자리 잡기 ───── */

export type Anchor = 'tl' | 'tc' | 'tr' | 'ml' | 'c' | 'mr' | 'bl' | 'bc' | 'br';
export const ANCHORS: Anchor[] = ['tl', 'tc', 'tr', 'ml', 'c', 'mr', 'bl', 'bc', 'br'];

export type PageBox = { x: number; y: number; width: number; height: number; rotation: number };
export type Placement = { x: number; y: number; rotate: number; cx: number; cy: number };

/**
 * 화면에 보이는 대로 자리를 잡는다. 쪽에 /Rotate 가 걸려 있으면 좌표계가 돌아가 있어서,
 * 그냥 왼쪽 아래를 찍으면 엉뚱한 모서리에 놓인다. 보이는 기준으로 계산한 뒤 쪽 좌표로 되돌린다.
 * 돌려준 x, y 는 pdf-lib 가 회전축으로 쓰는 상자의 왼쪽 아래 꼭짓점이다.
 */
export function placeBox(page: PageBox, box: { width: number; height: number }, anchor: Anchor, margin: number, angle = 0): Placement {
  const R = normAngle(page.rotation);
  const quarter = R === 90 || R === 270;
  const vw = quarter ? page.height : page.width;
  const vh = quarter ? page.width : page.height;

  // 기울인 뒤에도 여백 안에 들어오도록 감싸는 상자 크기로 계산한다.
  const t = (angle * Math.PI) / 180;
  const bw = Math.abs(box.width * Math.cos(t)) + Math.abs(box.height * Math.sin(t));
  const bh = Math.abs(box.width * Math.sin(t)) + Math.abs(box.height * Math.cos(t));

  const col = anchor === 'c' ? 'c' : anchor[1];
  const row = anchor === 'c' ? 'm' : anchor[0];
  const vx = col === 'l' ? margin + bw / 2 : col === 'r' ? vw - margin - bw / 2 : vw / 2;
  const vy = row === 'b' ? margin + bh / 2 : row === 't' ? vh - margin - bh / 2 : vh / 2;

  let px = vx;
  let py = vy;
  if (R === 90) {
    px = page.width - vy;
    py = vx;
  } else if (R === 180) {
    px = page.width - vx;
    py = page.height - vy;
  } else if (R === 270) {
    px = vy;
    py = page.height - vx;
  }
  const cx = page.x + px;
  const cy = page.y + py;

  const rotate = angle + R;
  const f = (rotate * Math.PI) / 180;
  const hw = box.width / 2;
  const hh = box.height / 2;
  return {
    x: cx - (hw * Math.cos(f) - hh * Math.sin(f)),
    y: cy - (hw * Math.sin(f) + hh * Math.cos(f)),
    rotate,
    cx,
    cy,
  };
}

function pageBox(page: PDFPage): PageBox {
  const crop = page.getCropBox();
  return { x: crop.x, y: crop.y, width: crop.width, height: crop.height, rotation: page.getRotation().angle };
}

function visibleWidth(box: PageBox): number {
  const R = normAngle(box.rotation);
  return R === 90 || R === 270 ? box.height : box.width;
}

/* ───── 쪽 번호 ───── */

export type NumberPosition = 'bottom-center' | 'bottom-right' | 'top-right';

export type PageNumberOptions = {
  position?: NumberPosition;
  /** 첫 쪽에 찍을 숫자 */
  start?: number;
  fontSize?: number;
  /** "{n}" 또는 "{n} / {total}" */
  format?: string;
  margin?: number;
  /** 번호를 찍을 쪽. 빼면 전부. 번호는 찍는 쪽만 센다. */
  pages?: number[];
};

const NUMBER_ANCHOR: Record<NumberPosition, Anchor> = { 'bottom-center': 'bc', 'bottom-right': 'br', 'top-right': 'tr' };

export async function addPageNumbers(bytes: Uint8Array, options: PageNumberOptions = {}): Promise<Uint8Array> {
  const { position = 'bottom-center', start = 1, fontSize = 10, format = '{n}', margin = 28 } = options;
  const doc = await openPdf(bytes);
  const targets = [...new Set(options.pages ?? allPages(doc))].sort((a, b) => a - b);
  checkPages(targets, doc.getPageCount());
  // 숫자와 빗금뿐이라 한글 글꼴을 심을 필요가 없다.
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const total = start + targets.length - 1;

  targets.forEach((index, k) => {
    const page = doc.getPage(index);
    const text = format.replace(/\{n\}/g, String(start + k)).replace(/\{total\}/g, String(total));
    let width: number;
    try {
      width = font.widthOfTextAtSize(text, fontSize);
    } catch {
      throw new PdfOpsError('unsupported-text');
    }
    const height = font.heightAtSize(fontSize, { descender: false });
    const at = placeBox(pageBox(page), { width, height }, NUMBER_ANCHOR[position], margin);
    page.drawText(text, { x: at.x, y: at.y, size: fontSize, font, color: rgb(0, 0, 0), rotate: degrees(at.rotate) });
  });
  return doc.save();
}

/* ───── 도장 ───── */

type StampCommon = {
  anchor?: Anchor;
  /** 0–1 */
  opacity?: number;
  /** 보이는 기준, 시계 반대 방향 도 */
  rotation?: number;
  margin?: number;
  /** 찍을 쪽. 빼면 전부. */
  pages?: number[];
};

export type StampTextOptions = StampCommon & {
  text: string;
  fontSize?: number;
  /** 글자 크기에 곱하는 배율 */
  scale?: number;
  /** "#rrggbb" */
  color?: string;
};

export type StampImageOptions = StampCommon & {
  image: Uint8Array;
  /** 도장 너비 ÷ 보이는 쪽 너비. 쪽 크기가 달라도 같은 비율로 찍힌다. */
  scale?: number;
};

function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return rgb(0, 0, 0);
  return rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255);
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function stampTargets(doc: PDFDocument, pages?: number[]): number[] {
  const targets = [...new Set(pages ?? allPages(doc))];
  checkPages(targets, doc.getPageCount());
  return targets;
}

/** 표준 글꼴(Helvetica)로 찍는다. 라틴 글자만 된다. 한글 등은 unsupported-text 로 알린다. */
export async function stampText(bytes: Uint8Array, options: StampTextOptions): Promise<Uint8Array> {
  const { text, fontSize = 48, scale = 1, color = '#000000', anchor = 'c', opacity = 0.3, rotation = 0, margin = 24 } = options;
  const doc = await openPdf(bytes);
  const targets = stampTargets(doc, options.pages);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const size = fontSize * scale;
  let width: number;
  try {
    width = font.widthOfTextAtSize(text, size);
  } catch {
    throw new PdfOpsError('unsupported-text');
  }
  const height = font.heightAtSize(size, { descender: false });
  for (const index of targets) {
    const page = doc.getPage(index);
    const at = placeBox(pageBox(page), { width, height }, anchor, margin, rotation);
    page.drawText(text, { x: at.x, y: at.y, size, font, color: hexToRgb(color), opacity: clamp01(opacity), rotate: degrees(at.rotate) });
  }
  return doc.save();
}

export type ImageType = 'png' | 'jpg';

export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  return null;
}

async function embedImage(doc: PDFDocument, bytes: Uint8Array, index?: number): Promise<PDFImage> {
  const type = sniffImageType(bytes);
  if (!type) throw new PdfOpsError('unsupported-image', index);
  try {
    // pdf-lib 의 JPEG 읽기는 byteOffset 을 무시하므로 자기 버퍼를 가진 사본을 넘긴다.
    const own = bytes.slice();
    return type === 'png' ? await doc.embedPng(own) : await doc.embedJpg(own);
  } catch {
    throw new PdfOpsError('unsupported-image', index);
  }
}

export async function stampImage(bytes: Uint8Array, options: StampImageOptions): Promise<Uint8Array> {
  const { image, scale = 0.3, anchor = 'c', opacity = 0.3, rotation = 0, margin = 24 } = options;
  const doc = await openPdf(bytes);
  const targets = stampTargets(doc, options.pages);
  const embedded = await embedImage(doc, image);
  for (const index of targets) {
    const page = doc.getPage(index);
    const box = pageBox(page);
    const width = visibleWidth(box) * Math.max(0.01, scale);
    const height = (width * embedded.height) / embedded.width;
    const at = placeBox(box, { width, height }, anchor, margin, rotation);
    page.drawImage(embedded, { x: at.x, y: at.y, width, height, opacity: clamp01(opacity), rotate: degrees(at.rotate) });
  }
  return doc.save();
}

/* ───── 이미지 → PDF ───── */

/**
 * JPEG 의 EXIF 방향값(1–8). 없으면 1.
 * 휴대폰 사진은 픽셀은 눕혀 두고 이 값으로만 세워 보여 주는데, PDF 는 이 값을 모르기 때문에 직접 돌려 그려야 한다.
 */
export function jpegOrientation(bytes: Uint8Array): number {
  if (sniffImageType(bytes) !== 'jpg') return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 2;
  while (pos + 4 <= view.byteLength) {
    if (view.getUint8(pos) !== 0xff) return 1;
    const marker = view.getUint8(pos + 1);
    if (marker === 0xda || marker === 0xd9) return 1;
    const length = view.getUint16(pos + 2);
    if (marker === 0xe1 && pos + 10 <= view.byteLength && view.getUint32(pos + 4) === 0x45786966) {
      const tiff = pos + 10;
      if (tiff + 8 > view.byteLength) return 1;
      const little = view.getUint16(tiff) === 0x4949;
      const ifd = tiff + view.getUint32(tiff + 4, little);
      if (ifd + 2 > view.byteLength) return 1;
      const count = view.getUint16(ifd, little);
      for (let i = 0; i < count; i++) {
        const entry = ifd + 2 + i * 12;
        if (entry + 12 > view.byteLength) return 1;
        if (view.getUint16(entry, little) === 0x0112) {
          const value = view.getUint16(entry + 8, little);
          return value >= 1 && value <= 8 ? value : 1;
        }
      }
      return 1;
    }
    pos += 2 + length;
  }
  return 1;
}

// 방향값 → 바로 세우려면 시계 반대 방향으로 몇 도 돌려 그려야 하는지. 좌우 뒤집힘(2,4,5,7)은 드물어 회전만 맞춘다.
const ORIENTATION_TURN: Record<number, number> = { 1: 0, 2: 0, 3: 180, 4: 180, 5: 270, 6: 270, 7: 90, 8: 90 };

export const A4: [number, number] = [595.28, 841.89];

export type ImagesToPdfOptions = {
  /** 'image': 쪽 크기 = 이미지 크기(1px = 1pt). 'a4': A4 에 맞춰 가운데 놓는다. */
  pageSize?: 'image' | 'a4';
  /** A4 일 때 가장자리 여백(pt) */
  margin?: number;
  /** A4 일 때 방향. auto 는 가로로 긴 이미지를 가로 쪽에 놓는다. */
  orientation?: 'auto' | 'portrait' | 'landscape';
};

export async function imagesToPdf(images: Uint8Array[], options: ImagesToPdfOptions = {}): Promise<Uint8Array> {
  const { pageSize = 'image', margin = 36, orientation = 'auto' } = options;
  if (images.length === 0) throw new PdfOpsError('nothing-to-do');
  const doc = await PDFDocument.create();

  for (let i = 0; i < images.length; i++) {
    const image = await embedImage(doc, images[i], i);
    const turn = ORIENTATION_TURN[jpegOrientation(images[i])] ?? 0;
    const swapped = turn === 90 || turn === 270;
    // 바로 세웠을 때의 크기
    const iw = swapped ? image.height : image.width;
    const ih = swapped ? image.width : image.height;

    let pw = iw;
    let ph = ih;
    let k = 1;
    if (pageSize === 'a4') {
      const landscape = orientation === 'landscape' || (orientation === 'auto' && iw > ih);
      [pw, ph] = landscape ? [A4[1], A4[0]] : A4;
      const m = Math.max(0, Math.min(margin, Math.min(pw, ph) / 2 - 1));
      k = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih);
    }
    const page = doc.addPage([pw, ph]);
    const width = image.width * k;
    const height = image.height * k;
    const at = placeBox({ x: 0, y: 0, width: pw, height: ph, rotation: 0 }, { width, height }, 'c', 0, turn);
    page.drawImage(image, { x: at.x, y: at.y, width, height, rotate: degrees(at.rotate) });
  }
  return doc.save();
}

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  MAX_SIDE,
  baseName,
  buildFilename,
  computeTarget,
  detectImageType,
  mergeSettings,
  padIndex,
  parseHex,
  removeColor,
  resolveFormat,
  sampleCornerColor,
  toHex,
  validateSettings,
  watermarkLayout,
  type ResizeOptions,
  type Settings,
} from './logic';

const opts = (o: Partial<ResizeOptions>): ResizeOptions => ({ resizeMode: 'none', width: 100, height: 100, percent: 50, neverEnlarge: false, ...o });
const settings = (o: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...o });

describe('computeTarget', () => {
  it('none keeps the original size and uses the whole source', () => {
    expect(computeTarget(640, 480, opts({}))).toEqual({ width: 640, height: 480, sx: 0, sy: 0, sw: 640, sh: 480 });
  });

  it('fit scales down inside the box keeping the aspect ratio', () => {
    expect(computeTarget(4000, 3000, opts({ resizeMode: 'fit', width: 800, height: 800 }))).toMatchObject({ width: 800, height: 600 });
    expect(computeTarget(3000, 4000, opts({ resizeMode: 'fit', width: 800, height: 800 }))).toMatchObject({ width: 600, height: 800 });
    expect(computeTarget(1000, 500, opts({ resizeMode: 'fit', width: 300, height: 600 }))).toMatchObject({ width: 300, height: 150 });
  });

  it('fit enlarges small images unless never-enlarge is on', () => {
    const o = opts({ resizeMode: 'fit', width: 800, height: 800 });
    expect(computeTarget(200, 100, o)).toMatchObject({ width: 800, height: 400 });
    expect(computeTarget(200, 100, { ...o, neverEnlarge: true })).toMatchObject({ width: 200, height: 100 });
  });

  it('fit never rounds a side down to zero', () => {
    expect(computeTarget(1000, 1, opts({ resizeMode: 'fit', width: 10, height: 10 }))).toMatchObject({ width: 10, height: 1 });
    expect(computeTarget(1, 5000, opts({ resizeMode: 'fit', width: 50, height: 50 }))).toMatchObject({ width: 1, height: 50 });
  });

  it('cover fills the box exactly and centre-crops the long side', () => {
    // 가로로 긴 원본을 정사각형으로: 좌우를 잘라 낸다.
    expect(computeTarget(4000, 2000, opts({ resizeMode: 'cover', width: 500, height: 500 }))).toEqual({ width: 500, height: 500, sx: 1000, sy: 0, sw: 2000, sh: 2000 });
    // 세로로 긴 원본을 가로 배너로: 위아래를 잘라 낸다.
    expect(computeTarget(1000, 3000, opts({ resizeMode: 'cover', width: 1000, height: 500 }))).toEqual({ width: 1000, height: 500, sx: 0, sy: 1250, sw: 1000, sh: 500 });
  });

  it('cover ignores never-enlarge and still hits the exact size', () => {
    const r = computeTarget(100, 50, opts({ resizeMode: 'cover', width: 400, height: 400, neverEnlarge: true }));
    expect(r).toEqual({ width: 400, height: 400, sx: 25, sy: 0, sw: 50, sh: 50 });
  });

  it('exact stretches to the given size', () => {
    expect(computeTarget(640, 480, opts({ resizeMode: 'exact', width: 300, height: 900, neverEnlarge: true }))).toEqual({ width: 300, height: 900, sx: 0, sy: 0, sw: 640, sh: 480 });
  });

  it('percent scales both sides and rounds', () => {
    expect(computeTarget(1001, 333, opts({ resizeMode: 'percent', percent: 50 }))).toMatchObject({ width: 501, height: 167 });
    expect(computeTarget(100, 100, opts({ resizeMode: 'percent', percent: 250 }))).toMatchObject({ width: 250, height: 250 });
  });

  it('percent respects never-enlarge and the 1px floor', () => {
    expect(computeTarget(100, 100, opts({ resizeMode: 'percent', percent: 250, neverEnlarge: true }))).toMatchObject({ width: 100, height: 100 });
    expect(computeTarget(30, 3, opts({ resizeMode: 'percent', percent: 1 }))).toMatchObject({ width: 1, height: 1 });
  });
});

describe('buildFilename', () => {
  const parts = { original: 'holiday photo.JPG', index: 3, total: 12, width: 800, height: 600, format: 'webp' as const };

  it('uses the base name and the extension of the output format', () => {
    expect(buildFilename('{name}', parts)).toBe('holiday photo.webp');
    expect(buildFilename('{name}', { ...parts, format: 'jpeg' })).toBe('holiday photo.jpg');
  });

  it('fills every token', () => {
    expect(buildFilename('{n}_{name}_{w}x{h}', parts)).toBe('03_holiday photo_800x600.webp');
  });

  it('pads {n} to the width of the total, at least two digits', () => {
    expect(padIndex(1, 1)).toBe('01');
    expect(padIndex(7, 99)).toBe('07');
    expect(padIndex(7, 100)).toBe('007');
    expect(padIndex(1234, 1500)).toBe('1234');
    expect(buildFilename('img-{n}', { ...parts, index: 5, total: 250 })).toBe('img-005.webp');
  });

  it('strips characters that are illegal in filenames', () => {
    expect(buildFilename('sale: 50%? <{name}>|*', parts)).toBe('sale 50% holiday photo.webp');
    expect(buildFilename('a/b\\c{n}', parts)).toBe('abc03.webp');
  });

  it('falls back when the pattern is empty or leaves nothing usable', () => {
    expect(buildFilename('   ', parts)).toBe('holiday photo.webp');
    expect(buildFilename('???', parts)).toBe('image.webp');
    expect(buildFilename('{name}...', parts)).toBe('holiday photo.webp');
  });

  it('leaves unknown tokens alone', () => {
    expect(buildFilename('{name}-{date}', parts)).toBe('holiday photo-{date}.webp');
  });

  it('baseName only drops the last extension', () => {
    expect(baseName('archive.tar.gz')).toBe('archive.tar');
    expect(baseName('noext')).toBe('noext');
    expect(baseName('.hidden')).toBe('.hidden');
  });
});

describe('formats', () => {
  it('detects supported images by MIME, then by extension when MIME is missing', () => {
    expect(detectImageType('a.png', 'image/png')).toBe('image/png');
    expect(detectImageType('a.bmp', 'image/x-ms-bmp')).toBe('image/bmp');
    expect(detectImageType('PHOTO.JPG', '')).toBe('image/jpeg');
    expect(detectImageType('a.svg', 'image/svg+xml')).toBeNull();
    expect(detectImageType('notes.txt', '')).toBeNull();
    expect(detectImageType('fake.png', 'application/pdf')).toBeNull();
  });

  it('keep maps GIF and BMP to PNG', () => {
    expect(resolveFormat('keep', 'image/jpeg')).toBe('jpeg');
    expect(resolveFormat('keep', 'image/webp')).toBe('webp');
    expect(resolveFormat('keep', 'image/gif')).toBe('png');
    expect(resolveFormat('keep', 'image/bmp')).toBe('png');
    expect(resolveFormat('jpeg', 'image/png')).toBe('jpeg');
  });
});

describe('validateSettings', () => {
  it('accepts the defaults', () => {
    expect(validateSettings(DEFAULT_SETTINGS)).toEqual([]);
  });

  it('flags bad sizes only for modes that use them', () => {
    expect(validateSettings(settings({ resizeMode: 'none', width: 0 }))).toEqual([]);
    expect(validateSettings(settings({ resizeMode: 'fit', width: 0, height: 10.5 }))).toEqual(['width', 'height']);
    expect(validateSettings(settings({ resizeMode: 'exact', width: MAX_SIDE + 1 }))).toEqual(['width']);
    expect(validateSettings(settings({ resizeMode: 'cover', width: 16000, height: 16000 }))).toEqual(['pixels']);
    expect(validateSettings(settings({ resizeMode: 'fit', width: 16000, height: 16000 }))).toEqual([]);
  });

  it('flags a bad percentage and an empty watermark', () => {
    expect(validateSettings(settings({ resizeMode: 'percent', percent: 0 }))).toEqual(['percent']);
    expect(validateSettings(settings({ resizeMode: 'percent', percent: Number.NaN }))).toEqual(['percent']);
    expect(validateSettings(settings({ wmEnabled: true, wmText: '  ' }))).toEqual(['wmText']);
    expect(validateSettings(settings({ wmEnabled: true, wmText: '© 홍보' }))).toEqual([]);
  });
});

describe('mergeSettings', () => {
  it('returns defaults for junk', () => {
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings('nope')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps well-typed values and drops the rest', () => {
    const merged = mergeSettings({ resizeMode: 'cover', width: 640, format: 'tiff', quality: '90', neverEnlarge: false, extra: 1, percent: Infinity });
    expect(merged).toEqual({ ...DEFAULT_SETTINGS, resizeMode: 'cover', width: 640, neverEnlarge: false });
  });
});

describe('colour helpers', () => {
  it('parses and formats hex', () => {
    expect(parseHex('#ff8000')).toEqual([255, 128, 0]);
    expect(parseHex('oops')).toEqual([255, 255, 255]);
    expect(toHex([0, 10, 255])).toBe('#000aff');
  });

  // 2×2 이미지: 흰색 세 칸과 빨간색 한 칸
  const image = () => new Uint8ClampedArray([255, 255, 255, 255, 250, 250, 250, 255, 255, 0, 0, 255, 255, 255, 255, 255]);

  it('picks the corner colour most corners agree on', () => {
    expect(sampleCornerColor(image(), 2, 2)).toEqual([255, 255, 255]);
    const redFirst = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 250, 255]);
    expect(sampleCornerColor(redFirst, 2, 2)).toEqual([0, 0, 255]);
  });

  it('removes only pixels within the tolerance', () => {
    const exact = image();
    expect(removeColor(exact, [255, 255, 255], 0)).toBe(2);
    expect([exact[3], exact[7], exact[11], exact[15]]).toEqual([0, 255, 255, 0]);

    const loose = image();
    expect(removeColor(loose, [255, 255, 255], 5)).toBe(3);
    expect(loose[11]).toBe(255);

    const all = image();
    expect(removeColor(all, [0, 0, 0], 100)).toBe(4);
  });
});

describe('watermarkLayout', () => {
  it('sizes the text from the image width and anchors it to the grid cell', () => {
    expect(watermarkLayout(1000, 500, 'tl', 5)).toEqual({ fontSize: 50, x: 30, y: 30, align: 'left', baseline: 'top' });
    expect(watermarkLayout(1000, 500, 'mc', 5)).toEqual({ fontSize: 50, x: 500, y: 250, align: 'center', baseline: 'middle' });
    expect(watermarkLayout(1000, 500, 'br', 5)).toEqual({ fontSize: 50, x: 970, y: 470, align: 'right', baseline: 'bottom' });
  });

  it('keeps the font at least 1px on tiny images', () => {
    expect(watermarkLayout(4, 4, 'bc', 1).fontSize).toBe(1);
  });
});

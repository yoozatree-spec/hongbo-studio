import {
  FORMAT_MIME,
  MAX_PIXELS,
  MAX_SIDE,
  computeTarget,
  parseHex,
  removeColor,
  resolveFormat,
  sampleCornerColor,
  watermarkLayout,
  type ConcreteFormat,
  type Settings,
} from './logic';

export type ProcessErrorCode = 'decode' | 'tooLarge' | 'encode';

export class ProcessError extends Error {
  code: ProcessErrorCode;
  constructor(code: ProcessErrorCode) {
    super(code);
    this.name = 'ProcessError';
    this.code = code;
  }
}

export type ProcessResult = { blob: Blob; width: number; height: number; format: ConcreteFormat };

const WATERMARK_FONT = '"Noto Sans KR", sans-serif';
const THUMB_SIDE = 96;

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    // GIF 는 첫 장면만 나온다.
    return await createImageBitmap(file);
  } catch {
    throw new ProcessError('decode');
  }
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ProcessError('tooLarge');
  return { canvas, ctx };
}

function release(canvas: HTMLCanvasElement): void {
  // 크기를 0 으로 줄여야 일부 브라우저(특히 iOS)가 캔버스 메모리를 바로 돌려준다.
  canvas.width = 0;
  canvas.height = 0;
}

function toBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

/** 목록에 보여 줄 원본 크기와 작은 미리보기 주소를 만든다. 주소는 쓰는 쪽에서 해제한다. */
export async function readImageInfo(file: File): Promise<{ width: number; height: number; thumbUrl: string }> {
  const bitmap = await decode(file);
  try {
    const { width, height } = bitmap;
    const scale = Math.min(1, THUMB_SIDE / Math.max(width, height));
    const { canvas, ctx } = makeCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    try {
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await toBlob(canvas, 'image/png');
      if (!blob) throw new ProcessError('decode');
      return { width, height, thumbUrl: URL.createObjectURL(blob) };
    } finally {
      release(canvas);
    }
  } finally {
    bitmap.close();
  }
}

async function drawWatermark(ctx: CanvasRenderingContext2D, width: number, height: number, s: Settings): Promise<void> {
  const text = s.wmText.trim();
  if (!text) return;
  try {
    // 한글 글꼴은 조각으로 나뉘어 있어, 쓸 글자를 알려 줘야 해당 조각이 내려받아진다.
    await document.fonts.load(`700 32px "Noto Sans KR"`, text);
  } catch {
    // 글꼴을 못 불러와도 기본 글꼴로 그린다.
  }
  const layout = watermarkLayout(width, height, s.wmPosition, s.wmSize);
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0, s.wmOpacity / 100));
  ctx.fillStyle = s.wmColor;
  ctx.font = `700 ${layout.fontSize}px ${WATERMARK_FONT}`;
  ctx.textAlign = layout.align;
  ctx.textBaseline = layout.baseline;
  ctx.fillText(text, layout.x, layout.y);
  ctx.restore();
}

/** 파일 하나를 설정대로 바꿔 Blob 으로 돌려준다. 실패하면 ProcessError 를 던진다. */
export async function processImage(file: File, sourceMime: string, s: Settings): Promise<ProcessResult> {
  const bitmap = await decode(file);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const t = computeTarget(bitmap.width, bitmap.height, s);
    if (t.width > MAX_SIDE || t.height > MAX_SIDE || t.width * t.height > MAX_PIXELS) throw new ProcessError('tooLarge');

    const made = makeCanvas(t.width, t.height);
    canvas = made.canvas;
    const ctx = made.ctx;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, t.sx, t.sy, t.sw, t.sh, 0, 0, t.width, t.height);

    if (s.bgEnabled) {
      let pixels: ImageData;
      try {
        pixels = ctx.getImageData(0, 0, t.width, t.height);
      } catch {
        throw new ProcessError('tooLarge');
      }
      const key = s.bgAuto ? sampleCornerColor(pixels.data, t.width, t.height) : parseHex(s.bgColor);
      removeColor(pixels.data, key, s.bgTolerance);
      ctx.putImageData(pixels, 0, 0);
    }

    if (s.wmEnabled) await drawWatermark(ctx, t.width, t.height, s);

    const format = resolveFormat(s.format, sourceMime);
    if (format === 'jpeg') {
      // JPEG 는 투명을 담지 못한다. 그린 내용 "뒤"에 배경색을 깔아 투명한 곳만 채운다.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = s.background;
      ctx.fillRect(0, 0, t.width, t.height);
      ctx.globalCompositeOperation = 'source-over';
    }

    const mime = FORMAT_MIME[format];
    const blob = await toBlob(canvas, mime, format === 'png' ? undefined : Math.min(1, Math.max(0.01, s.quality / 100)));
    // 형식을 지원하지 않는 브라우저는 말없이 PNG 로 내보낸다. 확장자와 내용이 어긋나지 않게 실패로 처리한다.
    if (!blob || blob.type !== mime) throw new ProcessError('encode');
    return { blob, width: t.width, height: t.height, format };
  } finally {
    bitmap.close();
    if (canvas) release(canvas);
  }
}

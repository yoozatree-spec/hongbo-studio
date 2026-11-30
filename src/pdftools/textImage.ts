import { blobToBytes } from '../lib/files';

const FAMILY = '"Noto Sans KR"';
const MAX_WIDTH = 4096;

/**
 * 도장 글자를 투명 PNG 로 그린다.
 * PDF 표준 글꼴은 한글을 못 그리고, 한글 글꼴을 통째로 심으면 파일이 몇 MB 씩 커진다.
 * 브라우저가 이미 가진 글꼴로 그림을 만들어 붙이면 어떤 언어든 된다.
 */
export async function renderTextPng(text: string, color: string): Promise<Uint8Array> {
  let size = 160;
  try {
    // 한글 웹폰트는 글자 묶음별로 나뉘어 있어서, 쓸 글자를 알려 줘야 그 묶음이 내려받아진다.
    await document.fonts.load(`700 ${size}px ${FAMILY}`, text);
  } catch {
    // 글꼴을 못 불러와도 기본 글꼴로 그린다.
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');

  const fontOf = (px: number) => `700 ${px}px ${FAMILY}, sans-serif`;
  ctx.font = fontOf(size);
  let metrics = ctx.measureText(text);
  if (metrics.width > MAX_WIDTH) {
    size = Math.max(16, Math.floor((size * MAX_WIDTH) / metrics.width));
    ctx.font = fontOf(size);
    metrics = ctx.measureText(text);
  }
  const pad = Math.ceil(size * 0.1);
  const ascent = Math.ceil(metrics.actualBoundingBoxAscent || size * 0.9);
  const descent = Math.ceil(metrics.actualBoundingBoxDescent || size * 0.25);
  const left = Math.ceil(Math.max(0, metrics.actualBoundingBoxLeft || 0));
  const right = Math.ceil(Math.max(metrics.width, metrics.actualBoundingBoxRight || 0));
  canvas.width = Math.max(1, left + right + pad * 2);
  canvas.height = Math.max(1, ascent + descent + pad * 2);

  // 크기를 바꾸면 그리기 설정이 지워지므로 다시 넣는다.
  ctx.font = fontOf(size);
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, pad + left, pad + ascent);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('canvas export failed');
  return blobToBytes(blob);
}

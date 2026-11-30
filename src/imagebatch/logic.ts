import { safeFilename } from '../lib/files';

export const RESIZE_MODES = ['none', 'fit', 'cover', 'exact', 'percent'] as const;
export type ResizeMode = (typeof RESIZE_MODES)[number];

export const OUTPUT_FORMATS = ['keep', 'png', 'jpeg', 'webp'] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];
export type ConcreteFormat = Exclude<OutputFormat, 'keep'>;

export const WATERMARK_POSITIONS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'] as const;
export type WatermarkPosition = (typeof WATERMARK_POSITIONS)[number];

export type Settings = {
  resizeMode: ResizeMode;
  width: number;
  height: number;
  percent: number;
  neverEnlarge: boolean;
  format: OutputFormat;
  quality: number;
  background: string;
  wmEnabled: boolean;
  wmText: string;
  wmPosition: WatermarkPosition;
  wmOpacity: number;
  wmSize: number;
  wmColor: string;
  bgEnabled: boolean;
  bgAuto: boolean;
  bgColor: string;
  bgTolerance: number;
  pattern: string;
};

export const DEFAULT_SETTINGS: Settings = {
  resizeMode: 'none',
  width: 1200,
  height: 1200,
  percent: 50,
  neverEnlarge: true,
  format: 'keep',
  quality: 85,
  background: '#ffffff',
  wmEnabled: false,
  wmText: '',
  wmPosition: 'br',
  wmOpacity: 60,
  wmSize: 5,
  wmColor: '#ffffff',
  bgEnabled: false,
  bgAuto: true,
  bgColor: '#ffffff',
  bgTolerance: 12,
  pattern: '{name}',
};

/** 브라우저 캔버스가 안전하게 다루는 한 변 길이와 전체 화소 수 한도. */
export const MAX_SIDE = 16384;
export const MAX_PIXELS = 64_000_000;
export const MAX_PERCENT = 1000;

const ENUMS: Partial<Record<keyof Settings, readonly string[]>> = {
  resizeMode: RESIZE_MODES,
  format: OUTPUT_FORMATS,
  wmPosition: WATERMARK_POSITIONS,
};

/** 저장돼 있던 설정을 믿지 않고, 형이 맞는 값만 기본값 위에 덮는다. */
export function mergeSettings(raw: unknown): Settings {
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return out as Settings;
  const src = raw as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const value = src[key];
    if (typeof value !== typeof DEFAULT_SETTINGS[key]) continue;
    if (typeof value === 'number' && !Number.isFinite(value)) continue;
    const allowed = ENUMS[key];
    if (allowed && !allowed.includes(value as string)) continue;
    out[key] = value;
  }
  return out as Settings;
}

export type SettingsIssue = 'width' | 'height' | 'percent' | 'pixels' | 'wmText';

function validSide(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= MAX_SIDE;
}

/** 실행 전에 막아야 하는 설정 문제를 돌려준다. 비어 있으면 실행해도 된다. */
export function validateSettings(s: Settings): SettingsIssue[] {
  const issues: SettingsIssue[] = [];
  if (s.resizeMode === 'fit' || s.resizeMode === 'cover' || s.resizeMode === 'exact') {
    if (!validSide(s.width)) issues.push('width');
    if (!validSide(s.height)) issues.push('height');
    // fit 은 실제 결과가 상자보다 작아지므로 화소 수 한도는 정확히 그 크기로 나오는 두 모드만 본다.
    if (s.resizeMode !== 'fit' && issues.length === 0 && s.width * s.height > MAX_PIXELS) issues.push('pixels');
  }
  if (s.resizeMode === 'percent' && !(Number.isFinite(s.percent) && s.percent >= 1 && s.percent <= MAX_PERCENT)) {
    issues.push('percent');
  }
  if (s.wmEnabled && s.wmText.trim() === '') issues.push('wmText');
  return issues;
}

export type ResizeOptions = Pick<Settings, 'resizeMode' | 'width' | 'height' | 'percent' | 'neverEnlarge'>;

export type TargetRect = {
  /** 결과 이미지 크기 */
  width: number;
  height: number;
  /** 원본에서 잘라 쓸 영역 (cover 가 아니면 원본 전체) */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
};

function px(n: number): number {
  return Math.max(1, Math.round(n));
}

/** 원본 크기와 설정으로 결과 크기와 원본에서 쓸 영역을 정한다. */
export function computeTarget(srcW: number, srcH: number, o: ResizeOptions): TargetRect {
  const full = { sx: 0, sy: 0, sw: srcW, sh: srcH };
  switch (o.resizeMode) {
    case 'fit': {
      let scale = Math.min(o.width / srcW, o.height / srcH);
      if (o.neverEnlarge) scale = Math.min(1, scale);
      return { width: px(srcW * scale), height: px(srcH * scale), ...full };
    }
    case 'cover': {
      const width = px(o.width);
      const height = px(o.height);
      const scale = Math.max(width / srcW, height / srcH);
      const sw = Math.min(srcW, width / scale);
      const sh = Math.min(srcH, height / scale);
      return { width, height, sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh };
    }
    case 'exact':
      return { width: px(o.width), height: px(o.height), ...full };
    case 'percent': {
      let scale = o.percent / 100;
      if (o.neverEnlarge) scale = Math.min(1, scale);
      return { width: px(srcW * scale), height: px(srcH * scale), ...full };
    }
    default:
      return { width: px(srcW), height: px(srcH), ...full };
  }
}

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
};

export const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.bmp';

/** 받을 수 있는 이미지면 정규화한 MIME 을, 아니면 null 을 돌려준다. */
export function detectImageType(name: string, mime: string): string | null {
  const m = mime.toLowerCase();
  if (m === 'image/x-ms-bmp' || m === 'image/x-bmp') return 'image/bmp';
  if (m === 'image/jpg') return 'image/jpeg';
  if (Object.values(EXT_TO_MIME).includes(m)) return m;
  // 일부 환경은 끌어 놓은 파일의 type 을 비워 둔다. 그때만 확장자를 믿는다.
  if (m === '') return EXT_TO_MIME[extensionOf(name)] ?? null;
  return null;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** "원본 유지"일 때 실제로 쓸 형식. 캔버스는 GIF·BMP 로 저장하지 못해 PNG 로 바꾼다. */
export function resolveFormat(format: OutputFormat, sourceMime: string): ConcreteFormat {
  if (format !== 'keep') return format;
  if (sourceMime === 'image/jpeg') return 'jpeg';
  if (sourceMime === 'image/webp') return 'webp';
  return 'png';
}

export const FORMAT_MIME: Record<ConcreteFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export const FORMAT_EXT: Record<ConcreteFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };

/** 확장자를 뗀 파일 이름. ".env" 처럼 점으로 시작하면 그대로 둔다. */
export function baseName(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function padIndex(index: number, total: number): string {
  const width = Math.max(2, String(Math.max(total, 1)).length);
  return String(index).padStart(width, '0');
}

export type FilenameParts = {
  /** 원본 파일 이름 (확장자 포함) */
  original: string;
  /** 1부터 시작하는 순번 */
  index: number;
  total: number;
  width: number;
  height: number;
  format: ConcreteFormat;
};

/** 이름 규칙의 토큰을 채우고, 못 쓰는 글자를 뺀 뒤 출력 형식의 확장자를 붙인다. */
export function buildFilename(pattern: string, p: FilenameParts): string {
  const values: Record<string, string> = {
    name: baseName(p.original),
    n: padIndex(p.index, p.total),
    w: String(p.width),
    h: String(p.height),
  };
  const template = pattern.trim() === '' ? DEFAULT_SETTINGS.pattern : pattern;
  const filled = template.replace(/\{(name|n|w|h)\}/g, (_, key: string) => values[key]);
  // 윈도우는 끝에 붙은 점과 공백을 받아 주지 않는다.
  const stem = safeFilename(filled, 'image').replace(/[. ]+$/, '') || 'image';
  return `${stem}.${FORMAT_EXT[p.format]}`;
}

export type Rgb = [number, number, number];

export function parseHex(hex: string, fallback: Rgb = [255, 255, 255]): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function dist2(a: Rgb, b: Rgb): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

// 검정과 흰색 사이 거리. 허용치 100 이면 모든 색이 걸린다.
const MAX_DIST2 = 3 * 255 * 255;

function toleranceToDist2(tolerance: number): number {
  const t = Math.min(100, Math.max(0, tolerance)) / 100;
  return t * t * MAX_DIST2;
}

/**
 * 네 모서리 화소 중 서로 가장 많이 닮은 색을 배경색으로 고른다.
 * 평균을 내면 한 모서리에 피사체가 걸렸을 때 엉뚱한 색이 나온다.
 */
export function sampleCornerColor(data: Uint8ClampedArray, width: number, height: number): Rgb {
  const at = (x: number, y: number): Rgb => {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)];
  const near = toleranceToDist2(8);
  let best = corners[0];
  let bestVotes = -1;
  for (const c of corners) {
    const votes = corners.filter((o) => dist2(c, o) <= near).length;
    if (votes > bestVotes) {
      best = c;
      bestVotes = votes;
    }
  }
  return best;
}

/** key 색과 허용치 안에 드는 화소를 투명하게 만든다. 바꾼 화소 수를 돌려준다. */
export function removeColor(data: Uint8ClampedArray, key: Rgb, tolerance: number): number {
  const limit = toleranceToDist2(tolerance);
  let changed = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const d = (data[i] - key[0]) ** 2 + (data[i + 1] - key[1]) ** 2 + (data[i + 2] - key[2]) ** 2;
    if (d <= limit) {
      data[i + 3] = 0;
      changed++;
    }
  }
  return changed;
}

export type WatermarkLayout = {
  fontSize: number;
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
  baseline: 'top' | 'middle' | 'bottom';
};

/** 워터마크 글자 크기(이미지 너비의 %)와 9칸 위치를 캔버스 좌표로 바꾼다. */
export function watermarkLayout(width: number, height: number, position: WatermarkPosition, sizePercent: number): WatermarkLayout {
  const fontSize = Math.max(1, Math.round((width * sizePercent) / 100));
  const margin = Math.min(Math.round(fontSize * 0.6), Math.floor(Math.min(width, height) / 4));
  const row = position[0];
  const col = position[1];
  const align = col === 'l' ? 'left' : col === 'c' ? 'center' : 'right';
  const baseline = row === 't' ? 'top' : row === 'm' ? 'middle' : 'bottom';
  const x = col === 'l' ? margin : col === 'c' ? width / 2 : width - margin;
  const y = row === 't' ? margin : row === 'm' ? height / 2 : height - margin;
  return { fontSize, x, y, align, baseline };
}

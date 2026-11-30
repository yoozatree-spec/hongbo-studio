import { uid } from '../lib/files';
import { DEFAULT_FONT } from './fonts';
import type { EllipseEl, Fill, ImageEl, LineEl, Page, Project, RectEl, TextEl } from './types';

const base = () => ({ id: uid(), rotation: 0, opacity: 1, locked: false, hidden: false, shadow: null });

export function makeText(p: Partial<TextEl> & { text: string; x: number; y: number; width: number; fontSize: number }): TextEl {
  return {
    ...base(),
    type: 'text',
    // 실제 높이는 그린 뒤에 잰 값으로 바뀐다. 그 전까지 쓰는 어림값.
    height: p.fontSize * 1.3,
    fontFamily: DEFAULT_FONT,
    fontWeight: 400,
    fill: '#1a1d21',
    align: 'left',
    lineHeight: 1.3,
    letterSpacing: 0,
    ...p,
    // 속성 창에 소수점이 길게 보이지 않게 정수로 둔다.
    fontSize: Math.max(6, Math.round(p.fontSize)),
  };
}

export function makeRect(p: Partial<RectEl> & { x: number; y: number; width: number; height: number }): RectEl {
  return { ...base(), type: 'rect', fill: '#2f55d4', stroke: '#1a1d21', strokeWidth: 0, radius: 0, ...p };
}

export function makeEllipse(p: Partial<EllipseEl> & { x: number; y: number; width: number; height: number }): EllipseEl {
  return { ...base(), type: 'ellipse', fill: '#f2b705', stroke: '#1a1d21', strokeWidth: 0, ...p };
}

export function makeLine(p: Partial<LineEl> & { x: number; y: number; width: number }): LineEl {
  const strokeWidth = p.strokeWidth ?? 6;
  return { ...base(), type: 'line', height: Math.max(24, strokeWidth), stroke: '#1a1d21', strokeWidth, dashed: false, ...p };
}

export function makeImage(p: Partial<ImageEl> & { assetId: string; x: number; y: number; width: number; height: number }): ImageEl {
  return { ...base(), type: 'image', radius: 0, stroke: '#1a1d21', strokeWidth: 0, ...p };
}

export function makePage(background: Fill = { kind: 'solid', color: '#ffffff' }, elements: Page['elements'] = []): Page {
  return { id: uid(), background, elements };
}

export function makeProject(name: string, presetId: string, width: number, height: number, pages: Page[]): Project {
  const now = Date.now();
  return { id: uid(), name, presetId, width, height, pages: pages.length ? pages : [makePage()], createdAt: now, updatedAt: now };
}

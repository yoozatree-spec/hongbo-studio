export type Fill = { kind: 'solid'; color: string } | { kind: 'linear'; from: string; to: string; angle: number };

export type Shadow = { color: string; blur: number; offsetX: number; offsetY: number };

type Base = {
  id: string;
  /** 회전하기 전 상자의 왼쪽 위. 회전은 이 점을 축으로 한다. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  hidden: boolean;
  shadow: Shadow | null;
};

export type TextEl = Base & {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fill: string;
  align: 'left' | 'center' | 'right';
  lineHeight: number;
  letterSpacing: number;
};

export type RectEl = Base & { type: 'rect'; fill: string; stroke: string; strokeWidth: number; radius: number };
export type EllipseEl = Base & { type: 'ellipse'; fill: string; stroke: string; strokeWidth: number };
export type LineEl = Base & { type: 'line'; stroke: string; strokeWidth: number; dashed: boolean };
export type ImageEl = Base & { type: 'image'; assetId: string; radius: number; stroke: string; strokeWidth: number };

export type El = TextEl | RectEl | EllipseEl | LineEl | ImageEl;
export type ElType = El['type'];

export type Page = { id: string; background: Fill; elements: El[] };

export type Project = {
  id: string;
  name: string;
  presetId: string;
  width: number;
  height: number;
  pages: Page[];
  createdAt: number;
  updatedAt: number;
};

/** 여러 종류의 요소에 한꺼번에 적용하는 부분 수정. 해당 속성이 없는 요소에는 무시된다. */
export type ElPatch = Partial<Omit<TextEl, 'type' | 'id'>> &
  Partial<Omit<RectEl, 'type' | 'id'>> &
  Partial<Omit<LineEl, 'type' | 'id'>> &
  Partial<Omit<ImageEl, 'type' | 'id'>>;

export const MIN_SIZE = 100;
export const MAX_SIZE = 8000;

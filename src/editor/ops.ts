// 편집기의 계산 로직. 화면과 무관해서 단위 테스트로 검증한다.
import type { El, ElPatch } from './types';

export type Box = { x: number; y: number; width: number; height: number };
export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type OrderMode = 'front' | 'forward' | 'backward' | 'back';

export function boundsOf(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * 하나만 골랐으면 페이지 기준으로, 여러 개면 고른 것들의 바깥 상자 기준으로 맞춘다.
 * 회전은 고려하지 않고 회전 전 상자로 계산한다.
 */
export function alignElements(els: El[], ids: string[], mode: AlignMode, page: { width: number; height: number }): El[] {
  const targets = els.filter((e) => ids.includes(e.id) && !e.locked);
  if (targets.length === 0) return els;
  const frame: Box = targets.length === 1 ? { x: 0, y: 0, width: page.width, height: page.height } : boundsOf(targets);
  return els.map((e) => {
    if (!targets.includes(e)) return e;
    switch (mode) {
      case 'left':
        return { ...e, x: frame.x };
      case 'center':
        return { ...e, x: frame.x + (frame.width - e.width) / 2 };
      case 'right':
        return { ...e, x: frame.x + frame.width - e.width };
      case 'top':
        return { ...e, y: frame.y };
      case 'middle':
        return { ...e, y: frame.y + (frame.height - e.height) / 2 };
      case 'bottom':
        return { ...e, y: frame.y + frame.height - e.height };
    }
  });
}

/** 배열 뒤쪽일수록 위에 그려진다. 고른 것들끼리의 순서는 유지한다. */
export function reorderElements(els: El[], ids: string[], mode: OrderMode): El[] {
  const picked = els.filter((e) => ids.includes(e.id));
  if (picked.length === 0) return els;
  const rest = els.filter((e) => !ids.includes(e.id));
  if (mode === 'front') return [...rest, ...picked];
  if (mode === 'back') return [...picked, ...rest];
  const out = [...els];
  if (mode === 'forward') {
    for (let i = out.length - 2; i >= 0; i--) {
      if (ids.includes(out[i].id) && !ids.includes(out[i + 1].id)) [out[i], out[i + 1]] = [out[i + 1], out[i]];
    }
  } else {
    for (let i = 1; i < out.length; i++) {
      if (ids.includes(out[i].id) && !ids.includes(out[i - 1].id)) [out[i], out[i - 1]] = [out[i - 1], out[i]];
    }
  }
  return out;
}

/** 요소 종류에 없는 속성은 버리고 적용한다. (예: 도형에 fontSize 를 넣지 않는다) */
export function applyPatch(el: El, patch: ElPatch): El {
  const out = { ...el } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined && key in el) out[key] = value;
  }
  return out as El;
}

export type Guide = { axis: 'x' | 'y'; pos: number };

/**
 * 끌고 있는 상자의 왼쪽·가운데·오른쪽(위·가운데·아래)이 다른 상자나 페이지의 같은 선에
 * threshold 안으로 다가오면 그 선에 붙인다. 붙은 선을 guides 로 돌려준다.
 */
export function snapBox(box: Box, others: Box[], page: { width: number; height: number }, threshold: number): { x: number; y: number; guides: Guide[] } {
  const targetsX = [0, page.width / 2, page.width];
  const targetsY = [0, page.height / 2, page.height];
  for (const o of others) {
    targetsX.push(o.x, o.x + o.width / 2, o.x + o.width);
    targetsY.push(o.y, o.y + o.height / 2, o.y + o.height);
  }
  const best = (points: number[], targets: number[]) => {
    let found: { delta: number; pos: number } | null = null;
    for (const p of points) {
      for (const t of targets) {
        const delta = t - p;
        if (Math.abs(delta) <= threshold && (!found || Math.abs(delta) < Math.abs(found.delta))) found = { delta, pos: t };
      }
    }
    return found;
  };
  const sx = best([box.x, box.x + box.width / 2, box.x + box.width], targetsX);
  const sy = best([box.y, box.y + box.height / 2, box.y + box.height], targetsY);
  const guides: Guide[] = [];
  if (sx) guides.push({ axis: 'x', pos: sx.pos });
  if (sy) guides.push({ axis: 'y', pos: sy.pos });
  return { x: box.x + (sx?.delta ?? 0), y: box.y + (sy?.delta ?? 0), guides };
}

/** 상자를 꽉 채우도록 원본에서 잘라 낼 영역 (가운데 기준). */
export function coverCrop(naturalW: number, naturalH: number, boxW: number, boxH: number): Box {
  if (naturalW <= 0 || naturalH <= 0 || boxW <= 0 || boxH <= 0) return { x: 0, y: 0, width: naturalW, height: naturalH };
  const boxRatio = boxW / boxH;
  const natRatio = naturalW / naturalH;
  if (natRatio > boxRatio) {
    const width = naturalH * boxRatio;
    return { x: (naturalW - width) / 2, y: 0, width, height: naturalH };
  }
  const height = naturalW / boxRatio;
  return { x: 0, y: (naturalH - height) / 2, width: naturalW, height };
}

/** 화면 영역 안에 페이지가 다 보이는 배율. */
export function fitZoom(page: { width: number; height: number }, viewport: { width: number; height: number }, padding: number): number {
  const w = Math.max(1, viewport.width - padding * 2);
  const h = Math.max(1, viewport.height - padding * 2);
  return clampZoom(Math.min(w / page.width, h / page.height));
}

export function clampZoom(zoom: number): number {
  return Math.min(4, Math.max(0.05, zoom));
}

/** 그라데이션 각도(도, 0 = 위→아래)를 상자 안의 시작점과 끝점으로 바꾼다. */
export function gradientPoints(angle: number, width: number, height: number): { start: { x: number; y: number }; end: { x: number; y: number } } {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = Math.cos(rad);
  const half = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
  const cx = width / 2;
  const cy = height / 2;
  return { start: { x: cx - dx * half, y: cy - dy * half }, end: { x: cx + dx * half, y: cy + dy * half } };
}

/** 내보낼 때 브라우저 캔버스 한계를 넘지 않는 가장 큰 배율. */
export function safePixelRatio(width: number, height: number, wanted: number, maxSide = 16000, maxArea = 120_000_000): number {
  const bySide = maxSide / Math.max(width, height);
  const byArea = Math.sqrt(maxArea / (width * height));
  return Math.max(0.1, Math.min(wanted, bySide, byArea));
}

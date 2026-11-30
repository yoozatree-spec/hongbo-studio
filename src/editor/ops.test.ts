import { describe, expect, it } from 'vitest';
import { alignElements, applyPatch, boundsOf, clampZoom, coverCrop, fitZoom, gradientPoints, reorderElements, safePixelRatio, snapBox } from './ops';
import type { El, RectEl } from './types';

function rect(id: string, x: number, y: number, width = 100, height = 50, extra: Partial<RectEl> = {}): RectEl {
  return { id, type: 'rect', x, y, width, height, rotation: 0, opacity: 1, locked: false, hidden: false, shadow: null, fill: '#000000', stroke: '#000000', strokeWidth: 0, radius: 0, ...extra };
}
const page = { width: 1000, height: 800 };
const ids = (els: El[]) => els.map((e) => e.id).join('');

describe('boundsOf', () => {
  it('여러 상자를 감싸는 상자를 구한다', () => {
    expect(boundsOf([rect('a', 10, 20), rect('b', 200, 100, 50, 50)])).toEqual({ x: 10, y: 20, width: 240, height: 130 });
  });
});

describe('alignElements', () => {
  it('하나만 고르면 페이지 기준으로 맞춘다', () => {
    const els = [rect('a', 10, 20)];
    expect(alignElements(els, ['a'], 'center', page)[0].x).toBe(450);
    expect(alignElements(els, ['a'], 'right', page)[0].x).toBe(900);
    expect(alignElements(els, ['a'], 'middle', page)[0].y).toBe(375);
    expect(alignElements(els, ['a'], 'bottom', page)[0].y).toBe(750);
    expect(alignElements(els, ['a'], 'left', page)[0].x).toBe(0);
    expect(alignElements(els, ['a'], 'top', page)[0].y).toBe(0);
  });

  it('여러 개를 고르면 고른 것들의 바깥 상자 기준으로 맞춘다', () => {
    const els = [rect('a', 100, 0), rect('b', 300, 200, 200, 50), rect('c', 900, 700)];
    const out = alignElements(els, ['a', 'b'], 'right', page);
    expect(out[0].x).toBe(400);
    expect(out[1].x).toBe(300);
    expect(out[2]).toBe(els[2]);
  });

  it('잠긴 요소는 움직이지 않는다', () => {
    const els = [rect('a', 10, 20, 100, 50, { locked: true })];
    expect(alignElements(els, ['a'], 'right', page)).toBe(els);
  });
});

describe('reorderElements', () => {
  const els = [rect('a', 0, 0), rect('b', 0, 0), rect('c', 0, 0), rect('d', 0, 0)];
  it('맨 앞·맨 뒤로 보낸다', () => {
    expect(ids(reorderElements(els, ['b'], 'front'))).toBe('acdb');
    expect(ids(reorderElements(els, ['c'], 'back'))).toBe('cabd');
  });
  it('한 칸씩 옮긴다', () => {
    expect(ids(reorderElements(els, ['b'], 'forward'))).toBe('acbd');
    expect(ids(reorderElements(els, ['b'], 'backward'))).toBe('bacd');
  });
  it('끝에 있으면 그대로 둔다', () => {
    expect(ids(reorderElements(els, ['d'], 'forward'))).toBe('abcd');
    expect(ids(reorderElements(els, ['a'], 'backward'))).toBe('abcd');
  });
  it('여러 개를 옮겨도 서로의 순서는 유지한다', () => {
    expect(ids(reorderElements(els, ['a', 'b'], 'forward'))).toBe('cabd');
    expect(ids(reorderElements(els, ['a', 'c'], 'front'))).toBe('bdac');
  });
});

describe('applyPatch', () => {
  it('요소에 없는 속성은 넣지 않는다', () => {
    const out = applyPatch(rect('a', 0, 0), { fontSize: 40, fill: '#ff0000', opacity: 0.5 });
    expect(out).toMatchObject({ fill: '#ff0000', opacity: 0.5 });
    expect('fontSize' in out).toBe(false);
  });
});

describe('snapBox', () => {
  it('페이지 가운데 선에 붙는다', () => {
    const out = snapBox({ x: 447, y: 300, width: 100, height: 50 }, [], page, 6);
    expect(out.x).toBe(450);
    expect(out.guides).toContainEqual({ axis: 'x', pos: 500 });
  });
  it('다른 요소의 가장자리에 붙는다', () => {
    const out = snapBox({ x: 203, y: 96, width: 100, height: 50 }, [{ x: 200, y: 100, width: 80, height: 80 }], page, 6);
    expect(out.x).toBe(200);
    expect(out.y).toBe(100);
    expect(out.guides).toHaveLength(2);
  });
  it('멀면 붙지 않는다', () => {
    const out = snapBox({ x: 333, y: 222, width: 100, height: 50 }, [], page, 6);
    expect(out).toEqual({ x: 333, y: 222, guides: [] });
  });
  it('가장 가까운 선을 고른다', () => {
    const out = snapBox({ x: 4, y: 300, width: 100, height: 50 }, [{ x: 2, y: 600, width: 10, height: 10 }], page, 6);
    expect(out.x).toBe(2);
  });
});

describe('coverCrop', () => {
  it('가로로 긴 사진을 세로 상자에 채우면 좌우를 자른다', () => {
    expect(coverCrop(2000, 1000, 500, 1000)).toEqual({ x: 750, y: 0, width: 500, height: 1000 });
  });
  it('세로로 긴 사진을 가로 상자에 채우면 위아래를 자른다', () => {
    expect(coverCrop(1000, 2000, 1000, 500)).toEqual({ x: 0, y: 750, width: 1000, height: 500 });
  });
  it('비율이 같으면 자르지 않는다', () => {
    expect(coverCrop(800, 600, 400, 300)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });
});

describe('zoom', () => {
  it('화면에 다 들어오는 배율을 구한다', () => {
    expect(fitZoom({ width: 1000, height: 2000 }, { width: 600, height: 1100 }, 50)).toBe(0.5);
  });
  it('배율을 범위 안으로 맞춘다', () => {
    expect(clampZoom(100)).toBe(4);
    expect(clampZoom(0)).toBe(0.05);
  });
});

describe('gradientPoints', () => {
  it('0도는 위에서 아래로', () => {
    const { start, end } = gradientPoints(0, 100, 200);
    expect(start.x).toBeCloseTo(50);
    expect(start.y).toBeCloseTo(0);
    expect(end.y).toBeCloseTo(200);
  });
  it('90도는 왼쪽에서 오른쪽으로', () => {
    const { start, end } = gradientPoints(90, 100, 200);
    expect(start.x).toBeCloseTo(0);
    expect(end.x).toBeCloseTo(100);
    expect(start.y).toBeCloseTo(100);
  });
});

describe('safePixelRatio', () => {
  it('작은 캔버스는 원하는 배율 그대로', () => {
    expect(safePixelRatio(1080, 1350, 2)).toBe(2);
  });
  it('큰 캔버스는 한계 안으로 낮춘다', () => {
    const r = safePixelRatio(2480, 3508, 4);
    expect(r).toBeLessThan(4);
    expect(2480 * r * 3508 * r).toBeLessThanOrEqual(120_000_001);
  });
  it('한 변이 너무 길면 변 길이로 제한한다', () => {
    expect(safePixelRatio(860, 8000, 3)).toBe(2);
  });
});

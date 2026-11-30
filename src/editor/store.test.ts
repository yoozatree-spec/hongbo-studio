import { beforeEach, describe, expect, it, vi } from 'vitest';

// 글꼴 CSS 와 브라우저 API 는 이 테스트와 무관하다.
vi.mock('./fonts', () => ({ DEFAULT_FONT: 'Noto Sans KR' }));

import { makePage, makeProject, makeRect, makeText } from './factory';
import { currentPage, useEditor } from './store';

const s = () => useEditor.getState();
const els = () => currentPage(s())!.elements;

beforeEach(() => {
  useEditor.getState().open(makeProject('test', 'card-1x1', 1000, 1000, [makePage()]));
});

describe('editor store', () => {
  it('요소를 넣으면 선택되고 실행 취소로 사라진다', () => {
    const r = makeRect({ x: 10, y: 10, width: 100, height: 100 });
    s().addElements([r]);
    expect(els()).toHaveLength(1);
    expect(s().selectedIds).toEqual([r.id]);
    s().undo();
    expect(els()).toHaveLength(0);
    expect(s().selectedIds).toEqual([]);
    s().redo();
    expect(els()).toHaveLength(1);
  });

  it('같은 key 로 이어진 변경은 실행 취소 한 번으로 되돌아간다', () => {
    const r = makeRect({ x: 0, y: 0, width: 100, height: 100 });
    s().addElements([r]);
    s().updateSelected({ opacity: 0.8 }, 'opacity');
    s().updateSelected({ opacity: 0.6 }, 'opacity');
    s().updateSelected({ opacity: 0.4 }, 'opacity');
    expect(els()[0].opacity).toBe(0.4);
    s().undo();
    expect(els()[0].opacity).toBe(1);
  });

  it('key 가 다르면 따로 기록된다', () => {
    s().addElements([makeRect({ x: 0, y: 0, width: 100, height: 100 })]);
    s().updateSelected({ opacity: 0.5 }, 'opacity');
    s().updateSelected({ rotation: 30 }, 'rotation');
    s().undo();
    expect(els()[0]).toMatchObject({ opacity: 0.5, rotation: 0 });
  });

  it('새로 고치면 다시 실행 기록이 지워진다', () => {
    s().addElements([makeRect({ x: 0, y: 0, width: 100, height: 100 })]);
    s().undo();
    s().addElements([makeRect({ x: 5, y: 5, width: 10, height: 10 })]);
    expect(s().future).toHaveLength(0);
  });

  it('복제하면 조금 비껴난 자리에 새 id 로 생긴다', () => {
    const r = makeRect({ x: 100, y: 100, width: 50, height: 50 });
    s().addElements([r]);
    s().duplicateSelected();
    expect(els()).toHaveLength(2);
    expect(els()[1].id).not.toBe(r.id);
    expect(els()[1]).toMatchObject({ x: 124, y: 124 });
    expect(s().selectedIds).toEqual([els()[1].id]);
  });

  it('잠긴 요소는 지워지지 않고 움직이지 않는다', () => {
    s().addElements([makeRect({ x: 0, y: 0, width: 100, height: 100, locked: true })]);
    s().nudge(10, 0);
    expect(els()[0].x).toBe(0);
    s().deleteSelected();
    expect(els()).toHaveLength(1);
  });

  it('글 높이 측정값은 실행 취소 기록에 남지 않는다', () => {
    const t = makeText({ text: 'a', x: 0, y: 0, width: 200, fontSize: 40 });
    s().addElements([t]);
    const before = s().past.length;
    s().setMeasuredHeight(t.id, 123);
    expect(els()[0].height).toBe(123);
    expect(s().past.length).toBe(before);
  });

  it('페이지를 넣고, 복제하고, 옮기고, 지운다', () => {
    s().addElements([makeRect({ x: 0, y: 0, width: 100, height: 100 })]);
    s().addPage();
    expect(s().project!.pages).toHaveLength(2);
    expect(s().pageIndex).toBe(1);
    s().duplicatePage(0);
    expect(s().project!.pages).toHaveLength(3);
    expect(s().project!.pages[1].elements).toHaveLength(1);
    expect(s().project!.pages[1].elements[0].id).not.toBe(s().project!.pages[0].elements[0].id);
    const movedId = s().project!.pages[1].id;
    s().movePage(1, 1);
    expect(s().project!.pages[2].id).toBe(movedId);
    s().deletePage(2);
    expect(s().project!.pages).toHaveLength(2);
    expect(s().pageIndex).toBeLessThan(2);
  });

  it('마지막 한 장은 지울 수 없다', () => {
    s().deletePage(0);
    expect(s().project!.pages).toHaveLength(1);
  });

  it('붙여넣기를 거듭하면 계속 비껴난다', () => {
    s().addElements([makeRect({ x: 0, y: 0, width: 10, height: 10 })]);
    s().copy();
    s().paste();
    s().paste();
    expect(els().map((e) => e.x)).toEqual([0, 24, 48]);
  });

  it('도형에 글 속성을 넣어도 무시된다', () => {
    s().addElements([makeRect({ x: 0, y: 0, width: 10, height: 10 })]);
    s().updateSelected({ fontSize: 99 });
    expect('fontSize' in els()[0]).toBe(false);
  });
});

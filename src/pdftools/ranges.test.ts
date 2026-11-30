import { describe, expect, it } from 'vitest';
import { parseRangeGroups, parseRanges, rangeLabel, splitEvery } from './ranges';

describe('parseRanges', () => {
  it('reads single pages and ranges, 1-based in, 0-based out', () => {
    expect(parseRanges('1-3, 5', 10)).toEqual({ ok: true, pages: [0, 1, 2, 4] });
    expect(parseRanges('7', 10)).toEqual({ ok: true, pages: [6] });
    expect(parseRanges(' 2 - 4 ', 10)).toEqual({ ok: true, pages: [1, 2, 3] });
  });

  it('supports open ends', () => {
    expect(parseRanges('8-', 10)).toEqual({ ok: true, pages: [7, 8, 9] });
    expect(parseRanges('-4', 10)).toEqual({ ok: true, pages: [0, 1, 2, 3] });
    expect(parseRanges('1-3, 5, 8-', 9)).toEqual({ ok: true, pages: [0, 1, 2, 4, 7, 8] });
  });

  it('sorts and removes duplicates by default', () => {
    expect(parseRanges('5, 1-3, 2, 5', 10)).toEqual({ ok: true, pages: [0, 1, 2, 4] });
  });

  it('keeps the written order and duplicates when asked', () => {
    expect(parseRanges('5, 1-2, 5', 10, { order: 'given' })).toEqual({ ok: true, pages: [4, 0, 1, 4] });
  });

  it('accepts a trailing comma and look-alike dashes', () => {
    expect(parseRanges('1, 2,', 5)).toEqual({ ok: true, pages: [0, 1] });
    expect(parseRanges('1~3', 5)).toEqual({ ok: true, pages: [0, 1, 2] });
    expect(parseRanges('2–3', 5)).toEqual({ ok: true, pages: [1, 2] });
  });

  it('rejects pages outside the document', () => {
    expect(parseRanges('11', 10)).toEqual({ ok: false, reason: 'out-of-bounds', token: '11' });
    expect(parseRanges('0', 10)).toMatchObject({ ok: false, reason: 'out-of-bounds' });
    expect(parseRanges('3-12', 10)).toMatchObject({ ok: false, reason: 'out-of-bounds', token: '3-12' });
    expect(parseRanges('12-', 10)).toMatchObject({ ok: false, reason: 'out-of-bounds' });
    expect(parseRanges('1', 0)).toMatchObject({ ok: false, reason: 'out-of-bounds' });
  });

  it('rejects reversed ranges', () => {
    expect(parseRanges('5-2', 10)).toEqual({ ok: false, reason: 'reversed', token: '5-2' });
  });

  it('rejects garbage without throwing', () => {
    for (const bad of ['abc', '1-2-3', '1 3', '-', '1.5', '1-x', ',', '--2', '１']) {
      const result = parseRanges(bad, 10);
      expect(result.ok, bad).toBe(false);
      if (!result.ok) expect(result.reason, bad).toBe('syntax');
    }
  });

  it('reports empty input as its own reason', () => {
    expect(parseRanges('', 10)).toEqual({ ok: false, reason: 'empty' });
    expect(parseRanges('   ', 10)).toEqual({ ok: false, reason: 'empty' });
  });
});

describe('parseRangeGroups', () => {
  it('makes one group per comma part', () => {
    expect(parseRangeGroups('1-2, 5, 4-', 5)).toEqual({ ok: true, groups: [[0, 1], [4], [3, 4]] });
  });
  it('passes errors through', () => {
    expect(parseRangeGroups('1-2, 9', 5)).toEqual({ ok: false, reason: 'out-of-bounds', token: '9' });
  });
});

describe('splitEvery', () => {
  it('chunks pages and leaves a short last group', () => {
    expect(splitEvery(2, 5)).toEqual([[0, 1], [2, 3], [4]]);
    expect(splitEvery(1, 3)).toEqual([[0], [1], [2]]);
    expect(splitEvery(10, 3)).toEqual([[0, 1, 2]]);
  });
  it('treats nonsense sizes as 1 and zero pages as nothing', () => {
    expect(splitEvery(0, 2)).toEqual([[0], [1]]);
    expect(splitEvery(Number.NaN, 2)).toEqual([[0], [1]]);
    expect(splitEvery(3, 0)).toEqual([]);
  });
});

describe('rangeLabel', () => {
  it('compresses runs for file names', () => {
    expect(rangeLabel([0, 1, 2])).toBe('p1-3');
    expect(rangeLabel([4])).toBe('p5');
    expect(rangeLabel([0, 1, 2, 4, 7, 8])).toBe('p1-3_5_8-9');
  });
});

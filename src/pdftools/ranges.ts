export type RangeErrorReason = 'empty' | 'syntax' | 'out-of-bounds' | 'reversed';

export type RangeError_ = { ok: false; reason: RangeErrorReason; token?: string };
export type RangeResult = { ok: true; pages: number[] } | RangeError_;
export type GroupResult = { ok: true; groups: number[][] } | RangeError_;

export type RangeOptions = {
  /**
   * 'sorted' (기본): 오름차순, 겹친 쪽은 한 번만.
   * 'given': 적은 순서 그대로, 같은 쪽을 두 번 적으면 두 번 들어간다 (쪽을 복제해 뽑을 때 쓴다).
   */
  order?: 'sorted' | 'given';
};

const PART = /^(\d*)\s*(-?)\s*(\d*)$/;
// 하이픈 대신 붙여 넣기 쉬운 물결표·긴 줄표도 받아 준다.
const DASHES = /[~–—―]/g;

function parsePart(raw: string, pageCount: number): { ok: true; pages: number[] } | RangeError_ {
  const token = raw.trim();
  const m = PART.exec(token.replace(DASHES, '-'));
  if (!m) return { ok: false, reason: 'syntax', token };
  const [, a, dash, b] = m;
  if (a === '' && b === '') return { ok: false, reason: 'syntax', token };
  if (!dash && a !== '' && b !== '') return { ok: false, reason: 'syntax', token };

  let from: number;
  let to: number;
  if (!dash) {
    from = to = Number(a || b);
  } else {
    from = a === '' ? 1 : Number(a);
    to = b === '' ? pageCount : Number(b);
  }
  // "8-" 처럼 끝이 열려 있으면 시작이 쪽수를 넘는지 먼저 본다 (뒤집힘으로 잘못 알리지 않게).
  if (from < 1 || to < 1 || from > pageCount || to > pageCount) return { ok: false, reason: 'out-of-bounds', token };
  if (from > to) return { ok: false, reason: 'reversed', token };

  const pages: number[] = [];
  for (let p = from; p <= to; p++) pages.push(p - 1);
  return { ok: true, pages };
}

/** 쉼표로 나눈 조각마다 한 묶음. "1-3, 5, 8-" → [[0,1,2],[4],[7..]] */
export function parseRangeGroups(text: string, pageCount: number): GroupResult {
  if (text.trim() === '') return { ok: false, reason: 'empty' };
  if (!Number.isInteger(pageCount) || pageCount < 1) return { ok: false, reason: 'out-of-bounds' };
  const groups: number[][] = [];
  for (const raw of text.split(/[,，;]/)) {
    // 끝에 남은 쉼표 정도는 봐준다.
    if (raw.trim() === '') continue;
    const part = parsePart(raw, pageCount);
    if (!part.ok) return part;
    groups.push(part.pages);
  }
  if (groups.length === 0) return { ok: false, reason: 'syntax', token: text.trim() };
  return { ok: true, groups };
}

/** "1-3, 5, 8-" (1부터 셈) → 0부터 세는 쪽 번호 목록. 절대 throw 하지 않는다. */
export function parseRanges(text: string, pageCount: number, options: RangeOptions = {}): RangeResult {
  const parsed = parseRangeGroups(text, pageCount);
  if (!parsed.ok) return parsed;
  const flat = parsed.groups.flat();
  if (options.order === 'given') return { ok: true, pages: flat };
  return { ok: true, pages: [...new Set(flat)].sort((x, y) => x - y) };
}

/** n쪽씩 끊은 묶음. 마지막 묶음은 모자랄 수 있다. */
export function splitEvery(n: number, pageCount: number): number[][] {
  const size = Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
  const groups: number[][] = [];
  for (let start = 0; start < pageCount; start += size) {
    const group: number[] = [];
    for (let i = start; i < Math.min(start + size, pageCount); i++) group.push(i);
    groups.push(group);
  }
  return groups;
}

/** 파일 이름에 붙일 표시. [0,1,2,4] → "p1-3_5" */
export function rangeLabel(pages: number[]): string {
  if (pages.length === 0) return 'p0';
  const runs: string[] = [];
  let start = pages[0];
  let prev = pages[0];
  const flush = () => runs.push(start === prev ? `${start + 1}` : `${start + 1}-${prev + 1}`);
  for (const p of pages.slice(1)) {
    if (p === prev + 1) {
      prev = p;
      continue;
    }
    flush();
    start = prev = p;
  }
  flush();
  // 조각이 너무 많으면 이름이 끝없이 길어진다.
  const shown = runs.length > 6 ? [...runs.slice(0, 6), 'etc'] : runs;
  return `p${shown.join('_')}`;
}

// 모두 SIL Open Font License 글꼴이고 앱에 같이 묶여 오프라인에서도 나온다.
import '@fontsource/noto-sans-kr/400.css';
import '@fontsource/noto-sans-kr/700.css';
import '@fontsource/noto-sans-kr/900.css';
import '@fontsource/black-han-sans/400.css';
import '@fontsource/do-hyeon/400.css';
import '@fontsource/jua/400.css';
import '@fontsource/gowun-batang/400.css';
import '@fontsource/gowun-batang/700.css';
import '@fontsource/nanum-myeongjo/400.css';
import '@fontsource/nanum-myeongjo/800.css';
import '@fontsource/nanum-pen-script/400.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/900.css';
import '@fontsource/playfair-display/400.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/playfair-display/900.css';
import { useEffect, useState } from 'react';
import type { Page } from './types';

export type FontInfo = { family: string; weights: number[]; label: { ko: string; en: string } };

export const FONTS: FontInfo[] = [
  { family: 'Noto Sans KR', weights: [400, 700, 900], label: { ko: '본고딕', en: 'Noto Sans KR' } },
  { family: 'Black Han Sans', weights: [400], label: { ko: '검은고딕', en: 'Black Han Sans' } },
  { family: 'Do Hyeon', weights: [400], label: { ko: '도현', en: 'Do Hyeon' } },
  { family: 'Jua', weights: [400], label: { ko: '주아', en: 'Jua' } },
  { family: 'Gowun Batang', weights: [400, 700], label: { ko: '고운바탕', en: 'Gowun Batang' } },
  { family: 'Nanum Myeongjo', weights: [400, 800], label: { ko: '나눔명조', en: 'Nanum Myeongjo' } },
  { family: 'Nanum Pen Script', weights: [400], label: { ko: '나눔손글씨 펜', en: 'Nanum Pen Script' } },
  { family: 'Inter', weights: [400, 700, 900], label: { ko: 'Inter (영문)', en: 'Inter' } },
  { family: 'Playfair Display', weights: [400, 700, 900], label: { ko: 'Playfair (영문)', en: 'Playfair Display' } },
];

export const DEFAULT_FONT = 'Noto Sans KR';

/** 그 글꼴이 가진 굵기 중 원하는 값에 가장 가까운 것. */
export function nearestWeight(family: string, wanted: number): number {
  const weights = FONTS.find((f) => f.family === family)?.weights ?? [400];
  return weights.reduce((best, w) => (Math.abs(w - wanted) < Math.abs(best - wanted) ? w : best), weights[0]);
}

const spec = (family: string, weight: number) => `${weight} 16px "${family}"`;

export function isFontReady(family: string, weight: number, text: string): boolean {
  try {
    return document.fonts.check(spec(family, weight), text);
  } catch {
    return true;
  }
}

/** 한글 글꼴은 글자 범위별 조각으로 나뉘어 있어, 실제로 쓸 글자를 넘겨야 필요한 조각이 온다. */
export async function loadFont(family: string, weight: number, text: string): Promise<void> {
  try {
    await document.fonts.load(spec(family, weight), text || 'A');
  } catch {
    // 못 불러오면 대체 글꼴로 그린다.
  }
}

/**
 * 캔버스는 글꼴이 늦게 도착해도 다시 그리지 않는다. 준비되기 전에는 false 를 돌려주고
 * 준비되면 true 로 바뀌어, 쓰는 쪽이 글꼴 이름을 바꿔 다시 그리게 한다.
 */
export function useFontReady(family: string, weight: number, text: string): boolean {
  const [, bump] = useState(0);
  const ready = isFontReady(family, weight, text);
  useEffect(() => {
    if (ready) return;
    let alive = true;
    loadFont(family, weight, text).then(() => alive && bump((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [family, weight, text, ready]);
  return ready;
}

export async function ensureFontsForPages(pages: Page[]): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const page of pages) for (const el of page.elements) if (el.type === 'text') jobs.push(loadFont(el.fontFamily, el.fontWeight, el.text));
  await Promise.all(jobs);
}

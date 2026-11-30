// 시작용 템플릿. 전부 이 프로젝트에서 새로 만든 구성과 문구다.
// 규격이 달라도 쓸 수 있게 위치와 크기를 비율로 잡는다.
import type { Lang } from '../i18n';
import { makeEllipse, makeLine, makePage, makeRect, makeText } from './factory';
import type { Page } from './types';

export type Template = {
  id: string;
  label: { ko: string; en: string };
  /** 세로로 아주 긴 규격(상세페이지) 전용인지 */
  tall?: boolean;
  build: (width: number, height: number, lang: Lang) => Page[];
};

const pick = (lang: Lang, ko: string, en: string) => (lang === 'ko' ? ko : en);

const sale: Template = {
  id: 'sale',
  label: { ko: '할인 알림', en: 'Sale announcement' },
  build: (W, H, lang) => {
    const u = Math.min(W, H) / 100;
    const m = W * 0.08;
    return [
      makePage({ kind: 'linear', from: '#1b2a6b', to: '#0d1338', angle: 20 }, [
        makeEllipse({ x: W - u * 46, y: -u * 18, width: u * 60, height: u * 60, fill: '#f2b705', opacity: 0.95 }),
        makeText({ text: pick(lang, '이번 주만', 'This week only'), x: m, y: H * 0.16, width: W - m * 2, fontSize: u * 6, fontWeight: 700, fill: '#f2b705' }),
        makeText({ text: pick(lang, '전 품목\n20% 할인', 'Everything\n20% off'), x: m, y: H * 0.24, width: W - m * 2, fontSize: u * 17, fontWeight: 900, fill: '#ffffff', lineHeight: 1.1, fontFamily: lang === 'ko' ? 'Black Han Sans' : 'Inter' }),
        makeRect({ x: m, y: H * 0.68, width: u * 52, height: u * 9, radius: u * 4.5, fill: '#ffffff' }),
        makeText({ text: pick(lang, '11. 28 – 12. 4', 'Nov 28 – Dec 4'), x: m, y: H * 0.68 + u * 2, width: u * 52, fontSize: u * 4.4, fontWeight: 700, fill: '#0d1338', align: 'center' }),
        makeText({ text: pick(lang, '가게 이름 · 연락처를 적어 주세요', 'Your shop name and contact'), x: m, y: H * 0.88, width: W - m * 2, fontSize: u * 3.6, fill: '#c9d2f5' }),
      ]),
    ];
  },
};

const product: Template = {
  id: 'product',
  label: { ko: '신상품 소개', en: 'New product' },
  build: (W, H, lang) => {
    const u = Math.min(W, H) / 100;
    const m = W * 0.08;
    return [
      makePage({ kind: 'solid', color: '#f7f2ea' }, [
        makeRect({ x: m, y: H * 0.07, width: W - m * 2, height: H * 0.48, radius: u * 3, fill: '#e3d9c8' }),
        makeText({ text: pick(lang, '여기에 사진을 끌어다 놓으세요', 'Drop your photo here'), x: m, y: H * 0.29, width: W - m * 2, fontSize: u * 3.6, fill: '#7a6a52', align: 'center' }),
        makeText({ text: 'NEW', x: m, y: H * 0.6, width: W - m * 2, fontSize: u * 3.6, fontWeight: 700, fill: '#b5521b', letterSpacing: u * 0.8, fontFamily: 'Inter' }),
        makeText({ text: pick(lang, '상품 이름', 'Product name'), x: m, y: H * 0.645, width: W - m * 2, fontSize: u * 9, fontWeight: 800, fill: '#2b2118', fontFamily: lang === 'ko' ? 'Nanum Myeongjo' : 'Playfair Display' }),
        makeText({ text: pick(lang, '어떤 점이 좋은지 두 줄로 적어 보세요.\n재료, 크기, 쓰는 방법처럼 손님이 궁금해할 것부터.', 'Say what makes it good in two lines.\nStart with what customers ask first: material, size, how to use it.'), x: m, y: H * 0.76, width: W - m * 2, fontSize: u * 3.4, fill: '#5c4d3c', lineHeight: 1.5 }),
        makeLine({ x: m, y: H * 0.885, width: W - m * 2, stroke: '#2b2118', strokeWidth: Math.max(2, u * 0.3) }),
        makeText({ text: pick(lang, '15,000원', '$15.00'), x: m, y: H * 0.915, width: W - m * 2, fontSize: u * 5.4, fontWeight: 700, fill: '#2b2118', align: 'right' }),
      ]),
    ];
  },
};

const notice: Template = {
  id: 'notice',
  label: { ko: '영업 안내', en: 'Opening hours notice' },
  build: (W, H, lang) => {
    const u = Math.min(W, H) / 100;
    const m = W * 0.09;
    return [
      makePage({ kind: 'solid', color: '#ffffff' }, [
        makeRect({ x: 0, y: 0, width: W, height: H * 0.2, fill: '#0f6b5c' }),
        makeText({ text: pick(lang, '영업 안내', 'Opening hours'), x: m, y: H * 0.065, width: W - m * 2, fontSize: u * 9, fontWeight: 900, fill: '#ffffff' }),
        makeText({ text: pick(lang, '평일', 'Weekdays'), x: m, y: H * 0.29, width: W * 0.3, fontSize: u * 4.6, fontWeight: 700, fill: '#0f6b5c' }),
        makeText({ text: '10:00 – 21:00', x: m + W * 0.3, y: H * 0.29, width: W * 0.52, fontSize: u * 4.6, fill: '#1a1d21', align: 'right' }),
        makeLine({ x: m, y: H * 0.36, width: W - m * 2, stroke: '#d9dde3', strokeWidth: Math.max(2, u * 0.25) }),
        makeText({ text: pick(lang, '주말', 'Weekends'), x: m, y: H * 0.41, width: W * 0.3, fontSize: u * 4.6, fontWeight: 700, fill: '#0f6b5c' }),
        makeText({ text: '11:00 – 20:00', x: m + W * 0.3, y: H * 0.41, width: W * 0.52, fontSize: u * 4.6, fill: '#1a1d21', align: 'right' }),
        makeLine({ x: m, y: H * 0.48, width: W - m * 2, stroke: '#d9dde3', strokeWidth: Math.max(2, u * 0.25) }),
        makeText({ text: pick(lang, '쉬는 날', 'Closed'), x: m, y: H * 0.53, width: W * 0.3, fontSize: u * 4.6, fontWeight: 700, fill: '#0f6b5c' }),
        makeText({ text: pick(lang, '매주 월요일', 'Mondays'), x: m + W * 0.3, y: H * 0.53, width: W * 0.52, fontSize: u * 4.6, fill: '#1a1d21', align: 'right' }),
        makeRect({ x: m, y: H * 0.68, width: W - m * 2, height: H * 0.18, radius: u * 2.5, fill: '#eef6f4' }),
        makeText({ text: pick(lang, '알려 드릴 내용을 여기에 적어 주세요.\n예: 재료가 떨어지면 일찍 닫을 수 있어요.', 'Add anything customers should know.\nExample: we may close early when we sell out.'), x: m + u * 4, y: H * 0.715, width: W - m * 2 - u * 8, fontSize: u * 3.4, fill: '#24443e', lineHeight: 1.5 }),
      ]),
    ];
  },
};

const tips: Template = {
  id: 'tips',
  label: { ko: '정보 카드 3장', en: '3-card tips series' },
  build: (W, H, lang) => {
    const u = Math.min(W, H) / 100;
    const m = W * 0.09;
    const bg = '#fff7e0';
    const ink = '#2a2118';
    const accent = '#e8590c';
    const inner = (n: string, title: string, body: string): Page =>
      makePage({ kind: 'solid', color: bg }, [
        makeText({ text: n, x: m, y: H * 0.1, width: W * 0.4, fontSize: u * 22, fontWeight: 900, fill: accent, fontFamily: 'Inter', lineHeight: 1 }),
        makeText({ text: title, x: m, y: H * 0.36, width: W - m * 2, fontSize: u * 8, fontWeight: 900, fill: ink, lineHeight: 1.25 }),
        makeLine({ x: m, y: H * 0.56, width: u * 16, stroke: accent, strokeWidth: Math.max(4, u * 1) }),
        makeText({ text: body, x: m, y: H * 0.62, width: W - m * 2, fontSize: u * 4, fill: '#4d4033', lineHeight: 1.55 }),
      ]);
    return [
      makePage({ kind: 'solid', color: accent }, [
        makeRect({ x: m, y: H * 0.12, width: u * 30, height: u * 7, radius: u * 3.5, fill: '#ffffff' }),
        makeText({ text: pick(lang, '알아 두면 좋아요', 'Good to know'), x: m, y: H * 0.12 + u * 1.7, width: u * 30, fontSize: u * 3.2, fontWeight: 700, fill: accent, align: 'center' }),
        makeText({ text: pick(lang, '처음 오신 분이\n자주 묻는 것\n두 가지', 'Two things\nfirst-time visitors\nalways ask'), x: m, y: H * 0.3, width: W - m * 2, fontSize: u * 11, fontWeight: 900, fill: '#ffffff', lineHeight: 1.2 }),
        makeText({ text: pick(lang, '옆으로 넘겨 보세요  →', 'Swipe to read  →'), x: m, y: H * 0.86, width: W - m * 2, fontSize: u * 3.8, fontWeight: 700, fill: '#ffe8cc' }),
      ]),
      inner('01', pick(lang, '첫 번째 질문을\n적어 주세요', 'Write the first\nquestion here'), pick(lang, '답은 짧게, 한 장에 한 가지만 담으면 끝까지 읽어요.', 'Keep the answer short. One idea per card gets read to the end.')),
      inner('02', pick(lang, '두 번째 질문을\n적어 주세요', 'Write the second\nquestion here'), pick(lang, '마지막 장에는 예약 방법이나 위치처럼 다음에 할 일을 적어 주세요.', 'End with the next step: how to book, or where to find you.')),
    ];
  },
};

const detail: Template = {
  id: 'detail',
  tall: true,
  label: { ko: '상세페이지 기본', en: 'Basic product page' },
  build: (W, _H, lang) => {
    const u = W / 100;
    const m = W * 0.08;
    const section = (y: number, title: string, body: string) => [
      makeText({ text: title, x: m, y, width: W - m * 2, fontSize: u * 5.6, fontWeight: 900, fill: '#1a1d21' }),
      makeText({ text: body, x: m, y: y + u * 10, width: W - m * 2, fontSize: u * 3.4, fill: '#4a5058', lineHeight: 1.6 }),
      makeRect({ x: m, y: y + u * 26, width: W - m * 2, height: u * 56, radius: u * 2, fill: '#eef0f3' }),
    ];
    return [
      makePage({ kind: 'solid', color: '#ffffff' }, [
        makeRect({ x: 0, y: 0, width: W, height: u * 90, fill: '#eef0f3' }),
        makeText({ text: pick(lang, '대표 사진을 넣어 주세요', 'Add your main photo'), x: m, y: u * 42, width: W - m * 2, fontSize: u * 3.6, fill: '#6b727c', align: 'center' }),
        makeText({ text: pick(lang, '상품 이름', 'Product name'), x: m, y: u * 100, width: W - m * 2, fontSize: u * 8, fontWeight: 900, fill: '#1a1d21' }),
        makeText({ text: pick(lang, '한 문장으로 무엇을 해결해 주는지 적어 주세요.', 'One sentence on the problem it solves.'), x: m, y: u * 114, width: W - m * 2, fontSize: u * 3.8, fill: '#4a5058', lineHeight: 1.5 }),
        makeLine({ x: m, y: u * 130, width: W - m * 2, stroke: '#d9dde3', strokeWidth: 2 }),
        ...section(u * 142, pick(lang, '이런 점이 좋아요', 'Why people like it'), pick(lang, '장점을 한 가지씩, 사진과 함께 보여 주세요.', 'Show one benefit at a time, with a photo.')),
        ...section(u * 236, pick(lang, '크기와 구성', 'Size and what you get'), pick(lang, '치수, 무게, 들어 있는 것을 숫자로 적어 주세요.', 'Give sizes, weight and contents in numbers.')),
      ]),
    ];
  },
};

export const TEMPLATES: Template[] = [sale, product, notice, tips, detail];

/** 그 규격에 어울리는 템플릿만 고른다. */
export function templatesFor(width: number, height: number): Template[] {
  const tall = height / width > 2;
  return TEMPLATES.filter((t) => !!t.tall === tall);
}

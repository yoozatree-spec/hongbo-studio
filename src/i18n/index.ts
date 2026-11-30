import { create } from 'zustand';

export type Lang = 'ko' | 'en';
export type Dict<T> = { ko: T; en: T };

const KEY = 'app.lang';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'ko' || saved === 'en') return saved;
  } catch {
    // 저장소를 못 쓰는 환경이면 브라우저 언어를 따른다.
  }
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

export const useLang = create<{ lang: Lang; setLang: (lang: Lang) => void }>((set) => ({
  lang: initialLang(),
  setLang: (lang) => {
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      // 기억하지 못해도 이번 세션에서는 바뀐다.
    }
    document.documentElement.lang = lang;
    set({ lang });
  },
}));

/** 모듈마다 자기 문구 사전을 두고 이 훅으로 현재 언어 쪽을 꺼내 쓴다. */
export function useStrings<T>(dict: Dict<T>): T {
  return dict[useLang((s) => s.lang)];
}

/** "{n}장" 같은 자리표시를 채운다. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));
}

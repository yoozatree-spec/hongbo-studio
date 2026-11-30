import { create } from 'zustand';
import { uid } from '../lib/files';
import { makePage } from './factory';
import { alignElements, applyPatch, clampZoom, reorderElements, type AlignMode, type OrderMode } from './ops';
import type { El, ElPatch, Fill, Page, Project } from './types';

const HISTORY_LIMIT = 100;
const COALESCE_MS = 700;

type State = {
  project: Project | null;
  pageIndex: number;
  selectedIds: string[];
  editingId: string | null;
  zoom: number;
  past: Page[][];
  future: Page[][];
  /** 저장할 내용이 바뀔 때마다 1씩 오른다. 자동 저장이 이 값을 본다. */
  rev: number;
  lastKey: string | null;
  lastAt: number;
  clipboard: El[];

  open: (project: Project) => void;
  close: () => void;
  setName: (name: string) => void;
  setZoom: (zoom: number) => void;
  setPageIndex: (index: number) => void;
  select: (ids: string[]) => void;
  toggleSelect: (id: string) => void;
  setEditing: (id: string | null) => void;

  addElements: (els: El[]) => void;
  updateEach: (patches: Record<string, ElPatch>, key?: string) => void;
  updateSelected: (patch: ElPatch, key?: string) => void;
  setMeasuredHeight: (id: string, height: number) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  copy: () => void;
  paste: () => void;
  nudge: (dx: number, dy: number) => void;
  align: (mode: AlignMode) => void;
  reorder: (mode: OrderMode) => void;
  setBackground: (background: Fill, key?: string) => void;
  resizeCanvas: (width: number, height: number) => void;

  addPage: () => void;
  duplicatePage: (index: number) => void;
  deletePage: (index: number) => void;
  movePage: (index: number, delta: number) => void;

  undo: () => void;
  redo: () => void;
};

export const useEditor = create<State>((set, get) => {
  /**
   * 페이지 배열을 바꾸고 실행 취소 기록에 남긴다.
   * 같은 key 로 짧은 간격에 이어지는 변경(슬라이더 끌기 등)은 기록 한 칸으로 합친다.
   */
  const commit = (pages: Page[], key?: string, extra: Partial<State> = {}) => {
    const s = get();
    if (!s.project || pages === s.project.pages) return;
    const now = Date.now();
    const merge = !!key && key === s.lastKey && now - s.lastAt < COALESCE_MS && s.past.length > 0;
    set({
      project: { ...s.project, pages, updatedAt: now },
      past: merge ? s.past : [...s.past, s.project.pages].slice(-HISTORY_LIMIT),
      future: [],
      rev: s.rev + 1,
      lastKey: key ?? null,
      lastAt: now,
      ...extra,
    });
  };

  const mapCurrent = (fn: (els: El[], page: Page) => El[]): Page[] | null => {
    const s = get();
    if (!s.project) return null;
    const page = s.project.pages[s.pageIndex];
    if (!page) return null;
    const elements = fn(page.elements, page);
    if (elements === page.elements) return s.project.pages;
    return s.project.pages.map((p, i) => (i === s.pageIndex ? { ...p, elements } : p));
  };

  const restore = (pages: Page[], extra: Partial<State>) => {
    const s = get();
    if (!s.project) return;
    const pageIndex = Math.min(s.pageIndex, pages.length - 1);
    const alive = new Set(pages[pageIndex].elements.map((e) => e.id));
    set({
      project: { ...s.project, pages, updatedAt: Date.now() },
      pageIndex,
      selectedIds: s.selectedIds.filter((id) => alive.has(id)),
      editingId: null,
      rev: s.rev + 1,
      lastKey: null,
      ...extra,
    });
  };

  const cloneWithOffset = (els: El[], offset: number): El[] => els.map((e) => ({ ...e, id: uid(), x: e.x + offset, y: e.y + offset, locked: false }));

  return {
    project: null,
    pageIndex: 0,
    selectedIds: [],
    editingId: null,
    zoom: 0.5,
    past: [],
    future: [],
    rev: 0,
    lastKey: null,
    lastAt: 0,
    clipboard: [],

    open: (project) => set({ project, pageIndex: 0, selectedIds: [], editingId: null, past: [], future: [], rev: 0, lastKey: null }),
    close: () => set({ project: null, selectedIds: [], editingId: null, past: [], future: [] }),
    setName: (name) => {
      const s = get();
      if (s.project) set({ project: { ...s.project, name, updatedAt: Date.now() }, rev: s.rev + 1 });
    },
    setZoom: (zoom) => set({ zoom: clampZoom(zoom) }),
    setPageIndex: (index) => {
      const s = get();
      if (!s.project) return;
      set({ pageIndex: Math.max(0, Math.min(index, s.project.pages.length - 1)), selectedIds: [], editingId: null });
    },
    select: (ids) => set({ selectedIds: ids }),
    toggleSelect: (id) => set((s) => ({ selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id] })),
    setEditing: (id) => set({ editingId: id }),

    addElements: (els) => {
      const pages = mapCurrent((list) => [...list, ...els]);
      if (pages) commit(pages, undefined, { selectedIds: els.map((e) => e.id) });
    },
    updateEach: (patches, key) => {
      const pages = mapCurrent((list) => {
        let changed = false;
        const next = list.map((e) => {
          const patch = patches[e.id];
          if (!patch) return e;
          changed = true;
          return applyPatch(e, patch);
        });
        return changed ? next : list;
      });
      if (pages) commit(pages, key);
    },
    updateSelected: (patch, key) => {
      const ids = get().selectedIds;
      get().updateEach(Object.fromEntries(ids.map((id) => [id, patch])), key);
    },
    // 글 상자 높이는 그려 봐야 안다. 화면이 알려 준 값을 기록 없이 반영한다.
    setMeasuredHeight: (id, height) => {
      const s = get();
      if (!s.project) return;
      let changed = false;
      const pages = s.project.pages.map((p) => {
        if (!p.elements.some((e) => e.id === id && Math.abs(e.height - height) > 0.5)) return p;
        changed = true;
        return { ...p, elements: p.elements.map((e) => (e.id === id ? { ...e, height } : e)) };
      });
      if (changed) set({ project: { ...s.project, pages } });
    },
    deleteSelected: () => {
      const ids = get().selectedIds;
      if (!ids.length) return;
      const pages = mapCurrent((list) => {
        const next = list.filter((e) => !ids.includes(e.id) || e.locked);
        return next.length === list.length ? list : next;
      });
      if (pages) commit(pages, undefined, { selectedIds: [], editingId: null });
    },
    duplicateSelected: () => {
      const s = get();
      const page = s.project?.pages[s.pageIndex];
      if (!page) return;
      const copies = cloneWithOffset(page.elements.filter((e) => s.selectedIds.includes(e.id)), 24);
      if (copies.length) get().addElements(copies);
    },
    copy: () => {
      const s = get();
      const page = s.project?.pages[s.pageIndex];
      if (page) set({ clipboard: page.elements.filter((e) => s.selectedIds.includes(e.id)) });
    },
    paste: () => {
      const copies = cloneWithOffset(get().clipboard, 24);
      if (!copies.length) return;
      get().addElements(copies);
      // 이어서 붙일 때 같은 자리에 겹치지 않게 한다.
      set({ clipboard: copies });
    },
    nudge: (dx, dy) => {
      const s = get();
      const page = s.project?.pages[s.pageIndex];
      if (!page) return;
      const patches: Record<string, ElPatch> = {};
      for (const e of page.elements) if (s.selectedIds.includes(e.id) && !e.locked) patches[e.id] = { x: e.x + dx, y: e.y + dy };
      get().updateEach(patches, 'nudge');
    },
    align: (mode) => {
      const s = get();
      if (!s.project) return;
      const size = { width: s.project.width, height: s.project.height };
      const pages = mapCurrent((list) => alignElements(list, s.selectedIds, mode, size));
      if (pages) commit(pages);
    },
    reorder: (mode) => {
      const ids = get().selectedIds;
      const pages = mapCurrent((list) => {
        const next = reorderElements(list, ids, mode);
        return next.every((e, i) => e === list[i]) ? list : next;
      });
      if (pages) commit(pages);
    },
    setBackground: (background, key) => {
      const s = get();
      if (!s.project) return;
      commit(s.project.pages.map((p, i) => (i === s.pageIndex ? { ...p, background } : p)), key);
    },
    resizeCanvas: (width, height) => {
      const s = get();
      if (s.project) set({ project: { ...s.project, width, height, presetId: 'custom', updatedAt: Date.now() }, rev: s.rev + 1 });
    },

    addPage: () => {
      const s = get();
      if (!s.project) return;
      const current = s.project.pages[s.pageIndex];
      const pages = [...s.project.pages];
      pages.splice(s.pageIndex + 1, 0, makePage(current?.background));
      commit(pages, undefined, { pageIndex: s.pageIndex + 1, selectedIds: [], editingId: null });
    },
    duplicatePage: (index) => {
      const s = get();
      const source = s.project?.pages[index];
      if (!s.project || !source) return;
      const copy: Page = { ...source, id: uid(), elements: source.elements.map((e) => ({ ...e, id: uid() })) };
      const pages = [...s.project.pages];
      pages.splice(index + 1, 0, copy);
      commit(pages, undefined, { pageIndex: index + 1, selectedIds: [], editingId: null });
    },
    deletePage: (index) => {
      const s = get();
      if (!s.project || s.project.pages.length <= 1) return;
      const pages = s.project.pages.filter((_, i) => i !== index);
      commit(pages, undefined, { pageIndex: Math.min(s.pageIndex > index ? s.pageIndex - 1 : s.pageIndex, pages.length - 1), selectedIds: [], editingId: null });
    },
    movePage: (index, delta) => {
      const s = get();
      if (!s.project) return;
      const to = index + delta;
      if (to < 0 || to >= s.project.pages.length) return;
      const pages = [...s.project.pages];
      [pages[index], pages[to]] = [pages[to], pages[index]];
      commit(pages, undefined, { pageIndex: s.pageIndex === index ? to : s.pageIndex === to ? index : s.pageIndex });
    },

    undo: () => {
      const s = get();
      if (!s.project || !s.past.length) return;
      restore(s.past[s.past.length - 1], { past: s.past.slice(0, -1), future: [s.project.pages, ...s.future] });
    },
    redo: () => {
      const s = get();
      if (!s.project || !s.future.length) return;
      restore(s.future[0], { past: [...s.past, s.project.pages], future: s.future.slice(1) });
    },
  };
});

export function currentPage(s: { project: Project | null; pageIndex: number }): Page | null {
  return s.project?.pages[s.pageIndex] ?? null;
}

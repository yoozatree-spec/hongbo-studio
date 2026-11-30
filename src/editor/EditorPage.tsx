import { ChevronLeft, ChevronRight, Copy, Download, Home, Maximize, Plus, Redo2, Save, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fill, useStrings } from '../i18n';
import { downloadBlob, safeFilename } from '../lib/files';
import { navigate } from '../router';
import { exportProjectFile, loadProject, saveProject } from '../storage/db';
import { Button, IconButton, Tabs, toast } from '../ui';
import { addImageFile } from './assets';
import './editor.css';
import { EditorStage, STAGE_PAD } from './EditorStage';
import { ExportDialog } from './ExportDialog';
import { pageThumbnail } from './exporter';
import { makeImage } from './factory';
import { AddPanel, LayersPanel } from './LeftPanel';
import { fitZoom } from './ops';
import { PropertiesPanel } from './PropertiesPanel';
import { useEditor } from './store';
import { strings } from './strings';
import type { El } from './types';

type LoadState = 'loading' | 'ready' | 'missing';
type PanelTab = 'add' | 'layers' | 'props';

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

export default function EditorPage({ id }: { id: string }) {
  const t = useStrings(strings);
  const project = useEditor((s) => s.project);
  const pageIndex = useEditor((s) => s.pageIndex);
  const zoom = useEditor((s) => s.zoom);
  const rev = useEditor((s) => s.rev);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const hasSelection = useEditor((s) => s.selectedIds.length > 0);

  const [load, setLoad] = useState<LoadState>('loading');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [exportOpen, setExportOpen] = useState(false);
  const [leftTab, setLeftTab] = useState<'add' | 'layers'>('add');
  const [mobileTab, setMobileTab] = useState<PanelTab>('add');
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const viewport = useRef({ width: 0, height: 0 });
  const fitted = useRef(false);

  // 불러오기
  useEffect(() => {
    let alive = true;
    setLoad('loading');
    fitted.current = false;
    loadProject(id).then((p) => {
      if (!alive) return;
      if (!p) return setLoad('missing');
      useEditor.getState().open(p);
      setLoad('ready');
    });
    return () => {
      alive = false;
      useEditor.getState().close();
    };
  }, [id]);

  const fit = useCallback(() => {
    const p = useEditor.getState().project;
    if (!p || viewport.current.width === 0) return;
    useEditor.getState().setZoom(fitZoom(p, viewport.current, STAGE_PAD + 8));
  }, []);

  const onViewport = useCallback(
    (size: { width: number; height: number }) => {
      viewport.current = size;
      if (!fitted.current && size.width > 0) {
        fitted.current = true;
        fit();
      }
    },
    [fit],
  );

  // 자동 저장: 마지막 변경 뒤 잠깐 기다렸다가 한 번에 저장한다.
  useEffect(() => {
    if (load !== 'ready' || rev === 0) return;
    setSaveState('saving');
    const timer = setTimeout(async () => {
      const p = useEditor.getState().project;
      if (!p) return;
      try {
        const thumb = await pageThumbnail(p, p.pages[0]).catch(() => undefined);
        await saveProject(p, thumb);
        setSaveState('saved');
      } catch (err) {
        console.error(err);
        setSaveState('failed');
        toast(t.saveFailed, 'error');
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [rev, load, t.saveFailed]);

  // 페이지 띠의 미리보기. 바뀐 쪽만 조금 늦게 다시 그린다.
  const currentPageObj = project?.pages[pageIndex];
  useEffect(() => {
    if (!project || load !== 'ready') return;
    let alive = true;
    const timer = setTimeout(async () => {
      for (const page of project.pages) {
        if (!alive) return;
        if (thumbsFor.current.get(page.id) === page) continue;
        thumbsFor.current.set(page.id, page);
        try {
          const url = await pageThumbnail(project, page, 160);
          if (alive) setThumbs((prev) => ({ ...prev, [page.id]: url }));
        } catch {
          // 미리보기가 없어도 편집에는 지장이 없다.
        }
      }
    }, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [project, load]);
  const thumbsFor = useRef(new Map<string, unknown>());

  const addImages = useCallback(
    async (files: File[]) => {
      const p = useEditor.getState().project;
      if (!p) return;
      const made: El[] = [];
      for (const [i, file] of files.entries()) {
        try {
          const { assetId, width, height } = await addImageFile(file);
          // 페이지의 60% 안에 들어오게 줄이되 원본보다 키우지는 않는다.
          const scale = Math.min((p.width * 0.6) / width, (p.height * 0.6) / height, 1);
          const w = width * scale;
          const h = height * scale;
          made.push(makeImage({ assetId, x: (p.width - w) / 2 + i * 24, y: (p.height - h) / 2 + i * 24, width: w, height: h }));
        } catch {
          toast(fill(t.photoFailed, { name: file.name || 'image' }), 'error');
        }
      }
      if (made.length) useEditor.getState().addElements(made);
    },
    [t.photoFailed],
  );

  // 단축키와 붙여넣기
  useEffect(() => {
    if (load !== 'ready') return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || exportOpen) return;
      const s = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        s.redo();
      } else if (mod && key === 'd') {
        e.preventDefault();
        s.duplicateSelected();
      } else if (mod && key === 'c') {
        s.copy();
      } else if (mod && key === 'a') {
        e.preventDefault();
        const page = s.project?.pages[s.pageIndex];
        if (page) s.select(page.elements.filter((el) => !el.locked && !el.hidden).map((el) => el.id));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        s.deleteSelected();
      } else if (e.key === 'Escape') {
        s.select([]);
      } else if (e.key.startsWith('Arrow') && s.selectedIds.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        s.nudge(e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (files.length) {
        e.preventDefault();
        void addImages(files);
      } else {
        useEditor.getState().paste();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, [load, exportOpen, addImages]);

  // 좁은 화면에서는 요소를 고르면 속성 탭을 보여 준다.
  useEffect(() => {
    if (hasSelection) setMobileTab('props');
  }, [hasSelection]);

  if (load === 'loading') return <div className="page muted">{t.loading}</div>;
  if (load === 'missing' || !project || !currentPageObj) {
    return (
      <div className="page">
        <div className="empty stack">
          <p>{t.notFound}</p>
          <div>
            <Button onClick={() => navigate('/')}>{t.back}</Button>
          </div>
        </div>
      </div>
    );
  }

  const store = useEditor.getState();
  const saveFile = async () => {
    const file = await exportProjectFile(project);
    downloadBlob(new Blob([JSON.stringify(file)], { type: 'application/json' }), `${safeFilename(project.name, 'design')}.hongbo.json`);
  };

  return (
    <div className="editor" data-mobile-tab={mobileTab}>
      <div className="editor-bar">
        <IconButton label={t.back} onClick={() => navigate('/')}>
          <Home size={18} />
        </IconButton>
        <input className="input editor-name" aria-label={t.nameLabel} value={project.name} placeholder={t.untitled} onChange={(e) => store.setName(e.target.value)} />
        <span className="editor-save muted" aria-live="polite">
          {saveState === 'saving' ? t.saving : saveState === 'failed' ? t.saveFailed : t.saved}
        </span>
        <span className="editor-bar-gap" />
        <IconButton label={t.undo} disabled={!canUndo} onClick={() => store.undo()}>
          <Undo2 size={18} />
        </IconButton>
        <IconButton label={t.redo} disabled={!canRedo} onClick={() => store.redo()}>
          <Redo2 size={18} />
        </IconButton>
        <IconButton label={t.zoomOut} onClick={() => store.setZoom(zoom / 1.25)}>
          <ZoomOut size={18} />
        </IconButton>
        <span className="editor-zoom">{Math.round(zoom * 100)}%</span>
        <IconButton label={t.zoomIn} onClick={() => store.setZoom(zoom * 1.25)}>
          <ZoomIn size={18} />
        </IconButton>
        <IconButton label={t.zoomFit} onClick={fit}>
          <Maximize size={18} />
        </IconButton>
        <IconButton label={t.saveFile} onClick={saveFile}>
          <Save size={18} />
        </IconButton>
        <Button variant="primary" icon={<Download size={16} />} onClick={() => setExportOpen(true)}>
          {t.export}
        </Button>
      </div>

      <div className="editor-body">
        <aside className="editor-left">
          <Tabs
            value={leftTab}
            onChange={setLeftTab}
            tabs={[
              { value: 'add', label: t.tabAdd },
              { value: 'layers', label: t.tabLayers },
            ]}
          />
          <div className="editor-panel-scroll">{leftTab === 'add' ? <AddPanel onFiles={addImages} /> : <LayersPanel />}</div>
        </aside>

        <main className="editor-center">
          <EditorStage onViewport={onViewport} onFiles={addImages} />
          <div className="page-strip">
            {project.pages.map((page, i) => (
              <button key={page.id} type="button" className="page-thumb" aria-current={i === pageIndex ? 'page' : undefined} aria-label={fill(t.pageN, { n: i + 1 })} onClick={() => store.setPageIndex(i)} style={{ aspectRatio: `${project.width} / ${project.height}` }}>
                {thumbs[page.id] && <img src={thumbs[page.id]} alt="" />}
                <span>{i + 1}</span>
              </button>
            ))}
            <span className="page-strip-tools">
              <IconButton label={t.addPage} onClick={() => store.addPage()}>
                <Plus size={16} />
              </IconButton>
              <IconButton label={t.duplicatePage} onClick={() => store.duplicatePage(pageIndex)}>
                <Copy size={16} />
              </IconButton>
              <IconButton label={t.movePageLeft} disabled={pageIndex === 0} onClick={() => store.movePage(pageIndex, -1)}>
                <ChevronLeft size={16} />
              </IconButton>
              <IconButton label={t.movePageRight} disabled={pageIndex === project.pages.length - 1} onClick={() => store.movePage(pageIndex, 1)}>
                <ChevronRight size={16} />
              </IconButton>
              <IconButton label={t.deletePage} disabled={project.pages.length <= 1} onClick={() => store.deletePage(pageIndex)}>
                <Trash2 size={16} />
              </IconButton>
            </span>
          </div>
        </main>

        <aside className="editor-right">
          <div className="editor-panel-scroll">
            <PropertiesPanel />
          </div>
        </aside>

        {/* 좁은 화면에서는 패널 하나만 캔버스 아래에 보여 준다. */}
        <div className="editor-mobile">
          <Tabs
            value={mobileTab}
            onChange={setMobileTab}
            tabs={[
              { value: 'add', label: t.tabAdd },
              { value: 'layers', label: t.tabLayers },
              { value: 'props', label: t.tabProps },
            ]}
          />
          <div className="editor-panel-scroll">{mobileTab === 'add' ? <AddPanel onFiles={addImages} /> : mobileTab === 'layers' ? <LayersPanel /> : <PropertiesPanel />}</div>
        </div>
      </div>

      {exportOpen && <ExportDialog open onClose={() => setExportOpen(false)} />}
    </div>
  );
}

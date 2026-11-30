import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Layer, Line, Rect, Stage, Transformer } from 'react-konva';
import type Konva from 'konva';
import { snapBox, type Guide } from './ops';
import { ElementNode, PageBackground, type ElementHandlers } from './PageContent';
import { currentPage, useEditor } from './store';
import type { El, ElPatch, TextEl } from './types';

/** 페이지 둘레에 두는 여백(화면 px). 가장자리의 손잡이가 잘리지 않게 한다. */
export const STAGE_PAD = 60;
const SNAP_PX = 6;
const TEXT_ANCHORS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'middle-left', 'middle-right'];
const LINE_ANCHORS = ['middle-left', 'middle-right'];

function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

type Props = { onViewport: (size: { width: number; height: number }) => void; onFiles: (files: File[]) => void };

export function EditorStage({ onViewport, onFiles }: Props) {
  const project = useEditor((s) => s.project)!;
  const page = useEditor(currentPage)!;
  const selectedIds = useEditor((s) => s.selectedIds);
  const editingId = useEditor((s) => s.editingId);
  const zoom = useEditor((s) => s.zoom);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const dragStart = useRef(new Map<string, { x: number; y: number }>());
  const activeAnchor = useRef<string | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const accent = useMemo(() => cssVar('--accent', '#2f55d4'), []);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const report = () => onViewport({ width: node.clientWidth, height: node.clientHeight });
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [onViewport]);

  // Ctrl + 휠로 확대·축소. 페이지 전체가 확대되는 브라우저 기본 동작은 막는다.
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const s = useEditor.getState();
      s.setZoom(s.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  // 선택이 바뀌거나 요소가 다시 그려지면 변형 손잡이를 다시 붙인다.
  useLayoutEffect(() => {
    const tr = trRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;
    const nodes = editingId
      ? []
      : selectedIds
          .map((id) => page.elements.find((e) => e.id === id))
          .filter((e): e is El => !!e && !e.locked && !e.hidden)
          .map((e) => stage.findOne(`#${e.id}`))
          .filter((n): n is Konva.Node => !!n);
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedIds, page.elements, editingId, zoom]);

  const single = selectedIds.length === 1 ? page.elements.find((e) => e.id === selectedIds[0]) : undefined;
  const anchors = single?.type === 'text' ? TEXT_ANCHORS : single?.type === 'line' ? LINE_ANCHORS : undefined;

  const handlers: ElementHandlers = {
    onSelect: (el, e) => {
      const s = useEditor.getState();
      if (s.editingId) return;
      const shift = 'shiftKey' in e.evt && e.evt.shiftKey;
      if (shift) s.toggleSelect(el.id);
      else if (!s.selectedIds.includes(el.id)) s.select([el.id]);
    },
    onEdit: (el) => {
      if (el.type === 'text' && !el.locked) {
        useEditor.getState().select([el.id]);
        useEditor.getState().setEditing(el.id);
      }
    },
    onDragStart: (el) => {
      const s = useEditor.getState();
      const ids = s.selectedIds.includes(el.id) ? s.selectedIds : [el.id];
      if (!s.selectedIds.includes(el.id)) s.select([el.id]);
      dragStart.current.clear();
      for (const id of ids) {
        const target = page.elements.find((e) => e.id === id);
        const node = stageRef.current?.findOne(`#${id}`);
        if (target && node && !target.locked) dragStart.current.set(id, { x: node.x(), y: node.y() });
      }
    },
    onDragMove: (el, e) => {
      const node = e.target;
      const start = dragStart.current.get(el.id);
      if (!start) return;
      if (dragStart.current.size === 1) {
        if (el.rotation !== 0) return;
        const others = page.elements.filter((o) => o.id !== el.id && !o.hidden && o.rotation === 0);
        const snapped = snapBox({ x: node.x(), y: node.y(), width: el.width, height: el.height }, others, project, SNAP_PX / zoom);
        node.position({ x: snapped.x, y: snapped.y });
        setGuides(snapped.guides);
        return;
      }
      // 여러 개를 골랐으면 끌고 있는 것과 같은 만큼 나머지도 옮긴다.
      const dx = node.x() - start.x;
      const dy = node.y() - start.y;
      for (const [id, pos] of dragStart.current) {
        if (id !== el.id) stageRef.current?.findOne(`#${id}`)?.position({ x: pos.x + dx, y: pos.y + dy });
      }
    },
    onDragEnd: () => {
      const patches: Record<string, ElPatch> = {};
      for (const id of dragStart.current.keys()) {
        const node = stageRef.current?.findOne(`#${id}`);
        if (node) patches[id] = { x: node.x(), y: node.y() };
      }
      dragStart.current.clear();
      setGuides([]);
      useEditor.getState().updateEach(patches);
    },
    onMeasure: (id, height) => useEditor.getState().setMeasuredHeight(id, height),
  };

  const onTransformEnd = () => {
    const tr = trRef.current;
    if (!tr) return;
    const anchor = activeAnchor.current ?? '';
    const sideways = anchor === 'middle-left' || anchor === 'middle-right';
    const patches: Record<string, ElPatch> = {};
    for (const node of tr.nodes()) {
      const el = page.elements.find((e) => e.id === node.id());
      if (!el) continue;
      const sx = node.scaleX();
      const sy = node.scaleY();
      // 배율을 크기 값으로 옮기고 배율은 1로 되돌린다. 그래야 테두리·글자 크기가 찌그러지지 않는다.
      node.scaleX(1);
      node.scaleY(1);
      const patch: ElPatch = { x: node.x(), y: node.y(), rotation: node.rotation() };
      if (el.type === 'text') {
        patch.width = Math.max(20, el.width * sx);
        if (!sideways) patch.fontSize = Math.max(6, Math.round(el.fontSize * sy));
      } else if (el.type === 'line') {
        patch.width = Math.max(8, el.width * sx);
      } else {
        patch.width = Math.max(8, el.width * sx);
        patch.height = Math.max(8, el.height * sy);
      }
      patches[el.id] = patch;
    }
    activeAnchor.current = null;
    useEditor.getState().updateEach(patches);
  };

  const editing = editingId ? (page.elements.find((e) => e.id === editingId && e.type === 'text') as TextEl | undefined) : undefined;
  const stageW = project.width * zoom + STAGE_PAD * 2;
  const stageH = project.height * zoom + STAGE_PAD * 2;

  return (
    <div
      ref={scrollRef}
      className="stage-scroll"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
        if (files.length) onFiles(files);
      }}
    >
      <div className="stage-wrap" style={{ width: stageW, height: stageH }}>
        <Stage
          ref={stageRef}
          width={stageW}
          height={stageH}
          onMouseDown={(e) => {
            if (e.target === e.target.getStage() || e.target.name() === 'bg' || e.target.name() === 'paper') useEditor.getState().select([]);
          }}
          onTouchStart={(e) => {
            if (e.target === e.target.getStage() || e.target.name() === 'bg') useEditor.getState().select([]);
          }}
        >
          <Layer x={STAGE_PAD} y={STAGE_PAD} scaleX={zoom} scaleY={zoom}>
            <Rect name="paper" width={project.width} height={project.height} fill="#ffffff" shadowColor="#14181f" shadowBlur={24 / zoom} shadowOpacity={0.18} shadowOffsetY={4 / zoom} />
            <PageBackground page={page} width={project.width} height={project.height} />
            {page.elements.map((el) => (
              <ElementNode key={el.id} el={el} interactive handlers={handlers} hideBody={el.id === editingId} />
            ))}
            {guides.map((g, i) => (
              <Line
                key={i}
                points={g.axis === 'x' ? [g.pos, 0, g.pos, project.height] : [0, g.pos, project.width, g.pos]}
                stroke={accent}
                strokeWidth={1 / zoom}
                dash={[6 / zoom, 4 / zoom]}
                listening={false}
              />
            ))}
            <Transformer
              ref={trRef}
              ignoreStroke
              keepRatio
              rotationSnaps={[0, 90, 180, 270]}
              rotationSnapTolerance={4}
              anchorSize={11}
              anchorCornerRadius={3}
              borderStroke={accent}
              anchorStroke={accent}
              enabledAnchors={anchors}
              boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 8 || Math.abs(newBox.height) < 8 ? oldBox : newBox)}
              onTransformStart={() => {
                activeAnchor.current = trRef.current?.getActiveAnchor() ?? null;
              }}
              onTransformEnd={onTransformEnd}
            />
          </Layer>
        </Stage>
        {editing && <TextEditor key={editing.id} el={editing} zoom={zoom} />}
      </div>
    </div>
  );
}

/** 캔버스 위의 글 자리에 겹쳐 놓는 입력 상자. 포커스가 나가면 내용을 반영한다. */
function TextEditor({ el, zoom }: { el: TextEl; zoom: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(el.text);
  const cancelled = useRef(false);

  const fitHeight = () => {
    const node = ref.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${node.scrollHeight}px`;
  };
  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
    fitHeight();
  }, []);
  useLayoutEffect(fitHeight, [value, zoom]);

  const finish = () => {
    const s = useEditor.getState();
    s.setEditing(null);
    if (cancelled.current) return;
    if (value.trim() === '') s.deleteSelected();
    else if (value !== el.text) s.updateEach({ [el.id]: { text: value } });
  };

  return (
    <textarea
      ref={ref}
      className="text-editor"
      value={value}
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          cancelled.current = true;
          e.currentTarget.blur();
        }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.blur();
      }}
      style={{
        left: STAGE_PAD + el.x * zoom,
        top: STAGE_PAD + el.y * zoom,
        width: el.width * zoom,
        fontFamily: `"${el.fontFamily}", sans-serif`,
        fontSize: el.fontSize * zoom,
        fontWeight: el.fontWeight,
        lineHeight: el.lineHeight,
        letterSpacing: el.letterSpacing * zoom,
        color: el.fill,
        textAlign: el.align,
        transform: `rotate(${el.rotation}deg)`,
      }}
    />
  );
}

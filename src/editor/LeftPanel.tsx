import { Circle, Eye, EyeOff, Image as ImageIcon, Lock, LockOpen, Minus, Square, Type } from 'lucide-react';
import type { ReactNode } from 'react';
import { useStrings } from '../i18n';
import { Button, DropZone, IconButton } from '../ui';
import { makeEllipse, makeLine, makeRect, makeText } from './factory';
import { currentPage, useEditor } from './store';
import { strings } from './strings';
import type { El } from './types';

export function AddPanel({ onFiles }: { onFiles: (files: File[]) => void }) {
  const t = useStrings(strings);
  const project = useEditor((s) => s.project)!;
  const add = useEditor((s) => s.addElements);
  const W = project.width;
  const H = project.height;
  const u = Math.min(W, H) / 100;
  const m = W * 0.1;
  const centerY = (h: number) => (H - h) / 2;

  const addText = (text: string, size: number, weight: number) => add([makeText({ text, x: m, y: centerY(size * 1.3), width: W - m * 2, fontSize: Math.round(size), fontWeight: weight })]);

  return (
    <div className="panel-body">
      <section className="panel-section">
        <h3 className="panel-title">{t.addText}</h3>
        <Button icon={<Type size={16} />} onClick={() => addText(t.sampleHeadline, u * 9, 900)}>
          {t.addHeadline}
        </Button>
        <Button icon={<Type size={14} />} onClick={() => addText(t.sampleSubhead, u * 5.5, 700)}>
          {t.addSubhead}
        </Button>
        <Button icon={<Type size={12} />} onClick={() => addText(t.sampleBody, u * 3.6, 400)}>
          {t.addBody}
        </Button>
      </section>
      <section className="panel-section">
        <h3 className="panel-title">{t.addShape}</h3>
        <div className="row-center">
          <Button icon={<Square size={16} />} onClick={() => add([makeRect({ x: (W - u * 40) / 2, y: centerY(u * 28), width: u * 40, height: u * 28 })])}>
            {t.rect}
          </Button>
          <Button icon={<Circle size={16} />} onClick={() => add([makeEllipse({ x: (W - u * 30) / 2, y: centerY(u * 30), width: u * 30, height: u * 30 })])}>
            {t.ellipse}
          </Button>
          <Button icon={<Minus size={16} />} onClick={() => add([makeLine({ x: m, y: centerY(24), width: W - m * 2, strokeWidth: Math.max(2, Math.round(u * 0.6)) })])}>
            {t.line}
          </Button>
        </div>
      </section>
      <section className="panel-section">
        <h3 className="panel-title">{t.addPhoto}</h3>
        <DropZone accept="image/*" onFiles={onFiles} label={t.photoDrop} hint={t.photoHint} compact />
      </section>
    </div>
  );
}

function layerLabel(el: El, t: (typeof strings)['ko']): string {
  if (el.type === 'text') return el.text.replace(/\s+/g, ' ').trim() || t.layerText;
  return { rect: t.layerRect, ellipse: t.layerEllipse, line: t.layerLine, image: t.layerImage }[el.type];
}

const ICONS: Record<El['type'], ReactNode> = {
  text: <Type size={14} />,
  rect: <Square size={14} />,
  ellipse: <Circle size={14} />,
  line: <Minus size={14} />,
  image: <ImageIcon size={14} />,
};

export function LayersPanel() {
  const t = useStrings(strings);
  const page = useEditor(currentPage)!;
  const selectedIds = useEditor((s) => s.selectedIds);
  const store = useEditor.getState();

  if (page.elements.length === 0) return <p className="muted panel-note">{t.layersEmpty}</p>;

  // 위에 그려지는 것이 목록에서도 위에 오게 뒤집어 보여 준다.
  const list = [...page.elements].reverse();
  return (
    <ul className="layer-list">
      {list.map((el) => (
        <li key={el.id} className="layer-row" data-selected={selectedIds.includes(el.id)}>
          <button type="button" className="layer-main" onClick={(e) => (e.shiftKey ? store.toggleSelect(el.id) : store.select([el.id]))}>
            {ICONS[el.type]}
            <span className="layer-name">{layerLabel(el, t)}</span>
          </button>
          <IconButton label={el.locked ? t.unlock : t.lock} aria-pressed={el.locked} onClick={() => store.updateEach({ [el.id]: { locked: !el.locked } })}>
            {el.locked ? <Lock size={14} /> : <LockOpen size={14} />}
          </IconButton>
          <IconButton label={el.hidden ? t.show : t.hide} aria-pressed={el.hidden} onClick={() => store.updateEach({ [el.id]: { hidden: !el.hidden } })}>
            {el.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
          </IconButton>
        </li>
      ))}
    </ul>
  );
}

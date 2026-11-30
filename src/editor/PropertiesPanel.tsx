import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  Trash2,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { fill as fillText, useLang, useStrings } from '../i18n';
import { ColorInput, Field, IconButton, NumberInput, Select, Slider, Toggle } from '../ui';
import { getCachedImage } from './assets';
import { FONTS, nearestWeight } from './fonts';
import { findPreset } from './presets';
import { currentPage, useEditor } from './store';
import { strings } from './strings';
import { MAX_SIZE, MIN_SIZE, type El, type ElPatch, type Fill } from './types';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel-section">
      <h3 className="panel-title">{title}</h3>
      {children}
    </section>
  );
}

export function PropertiesPanel() {
  const t = useStrings(strings);
  const lang = useLang((s) => s.lang);
  const project = useEditor((s) => s.project)!;
  const page = useEditor(currentPage)!;
  const selectedIds = useEditor((s) => s.selectedIds);
  const update = useEditor((s) => s.updateSelected);
  const store = useEditor.getState();

  const selected = page.elements.filter((e) => selectedIds.includes(e.id));

  if (selected.length === 0) {
    const bg = page.background;
    const setBg = (next: Fill, key: string) => store.setBackground(next, key);
    return (
      <div className="panel-body">
        <Section title={t.background}>
          <Field label={t.background}>
            <Select
              value={bg.kind}
              onChange={(kind) => setBg(kind === 'solid' ? { kind: 'solid', color: bg.kind === 'solid' ? bg.color : bg.from } : { kind: 'linear', from: bg.kind === 'solid' ? bg.color : bg.from, to: '#2f55d4', angle: 0 }, 'bg-kind')}
              options={[
                { value: 'solid', label: t.bgSolid },
                { value: 'linear', label: t.bgGradient },
              ]}
            />
          </Field>
          {bg.kind === 'solid' ? (
            <Field label={t.color}>
              <ColorInput value={bg.color} onChange={(color) => setBg({ kind: 'solid', color }, 'bg-color')} />
            </Field>
          ) : (
            <>
              <Field label={t.colorFrom}>
                <ColorInput value={bg.from} onChange={(from) => setBg({ ...bg, from }, 'bg-from')} />
              </Field>
              <Field label={t.colorTo}>
                <ColorInput value={bg.to} onChange={(to) => setBg({ ...bg, to }, 'bg-to')} />
              </Field>
              <Field label={`${t.angle} ${bg.angle}°`}>
                <Slider value={bg.angle} min={0} max={360} step={5} onChange={(angle) => setBg({ ...bg, angle }, 'bg-angle')} />
              </Field>
            </>
          )}
        </Section>
        <Section title={t.canvasSize}>
          <div className="grid-2">
            <Field label={t.width}>
              <NumberInput value={project.width} min={MIN_SIZE} max={MAX_SIZE} unit="px" onChange={(w) => store.resizeCanvas(Math.round(w), project.height)} />
            </Field>
            <Field label={t.height}>
              <NumberInput value={project.height} min={MIN_SIZE} max={MAX_SIZE} unit="px" onChange={(h) => store.resizeCanvas(project.width, Math.round(h))} />
            </Field>
          </div>
        </Section>
        <p className="muted panel-note">{t.nothingSelected}</p>
      </div>
    );
  }

  const first = selected[0];
  const sameType = selected.every((e) => e.type === first.type);
  const single = selected.length === 1 ? first : null;
  const set = (patch: ElPatch, key: string) => update(patch, key);

  const alignButtons: [Parameters<typeof store.align>[0], string, ReactNode][] = [
    ['left', t.alignLeft, <AlignStartVertical size={16} />],
    ['center', t.alignCenter, <AlignCenterVertical size={16} />],
    ['right', t.alignRight, <AlignEndVertical size={16} />],
    ['top', t.alignTop, <AlignStartHorizontal size={16} />],
    ['middle', t.alignMiddle, <AlignCenterHorizontal size={16} />],
    ['bottom', t.alignBottom, <AlignEndHorizontal size={16} />],
  ];
  const orderButtons: [Parameters<typeof store.reorder>[0], string, ReactNode][] = [
    ['front', t.toFront, <ArrowUpToLine size={16} />],
    ['forward', t.forward, <ArrowUp size={16} />],
    ['backward', t.backward, <ArrowDown size={16} />],
    ['back', t.toBack, <ArrowDownToLine size={16} />],
  ];

  return (
    <div className="panel-body">
      {selected.length > 1 && <p className="muted panel-note">{fillText(t.selectedCount, { n: selected.length })}</p>}

      <Section title={t.arrange}>
        <div className="icon-row">
          {alignButtons.map(([mode, label, icon]) => (
            <IconButton key={mode} label={label} onClick={() => store.align(mode)}>
              {icon}
            </IconButton>
          ))}
        </div>
        <div className="icon-row">
          {orderButtons.map(([mode, label, icon]) => (
            <IconButton key={mode} label={label} onClick={() => store.reorder(mode)}>
              {icon}
            </IconButton>
          ))}
          <IconButton label={t.duplicate} onClick={() => store.duplicateSelected()}>
            <Copy size={16} />
          </IconButton>
          <IconButton label={t.remove} className="btn-danger" onClick={() => store.deleteSelected()}>
            <Trash2 size={16} />
          </IconButton>
        </div>
      </Section>

      {single && (
        <Section title={t.position}>
          <div className="grid-2">
            <Field label="X">
              <NumberInput value={Math.round(single.x)} onChange={(x) => set({ x }, 'x')} />
            </Field>
            <Field label="Y">
              <NumberInput value={Math.round(single.y)} onChange={(y) => set({ y }, 'y')} />
            </Field>
            <Field label={t.width}>
              <NumberInput value={Math.round(single.width)} min={8} max={MAX_SIZE} onChange={(width) => set({ width }, 'w')} />
            </Field>
            {single.type !== 'text' && single.type !== 'line' && (
              <Field label={t.height}>
                <NumberInput value={Math.round(single.height)} min={8} max={MAX_SIZE} onChange={(height) => set({ height }, 'h')} />
              </Field>
            )}
            <Field label={t.rotation}>
              <NumberInput value={Math.round(single.rotation)} min={-360} max={360} unit="°" onChange={(rotation) => set({ rotation }, 'rot')} />
            </Field>
          </div>
        </Section>
      )}

      <Section title={`${t.opacity} ${Math.round(first.opacity * 100)}%`}>
        <Slider value={Math.round(first.opacity * 100)} min={5} max={100} onChange={(v) => set({ opacity: v / 100 }, 'opacity')} />
      </Section>

      {sameType && first.type === 'text' && (
        <Section title={t.text}>
          {single && single.type === 'text' && (
            <Field label={t.content}>
              <textarea className="textarea" rows={3} value={single.text} onChange={(e) => set({ text: e.target.value }, 'text')} />
            </Field>
          )}
          <Field label={t.font}>
            <Select
              value={first.fontFamily}
              onChange={(fontFamily) => set({ fontFamily, fontWeight: nearestWeight(fontFamily, first.fontWeight) }, 'font')}
              options={FONTS.map((f) => ({ value: f.family, label: f.label[lang] }))}
            />
          </Field>
          <div className="grid-2">
            <Field label={t.weight}>
              <Select
                value={String(first.fontWeight)}
                onChange={(w) => set({ fontWeight: Number(w) }, 'weight')}
                options={(FONTS.find((f) => f.family === first.fontFamily)?.weights ?? [400]).map((w) => ({ value: String(w), label: w >= 800 ? t.weightBlack : w >= 600 ? t.weightBold : t.weightRegular }))}
              />
            </Field>
            <Field label={t.fontSize}>
              <NumberInput value={first.fontSize} min={6} max={2000} unit="px" onChange={(fontSize) => set({ fontSize }, 'fontSize')} />
            </Field>
          </div>
          <Field label={t.textColor}>
            <ColorInput value={first.fill} onChange={(fill) => set({ fill }, 'fill')} />
          </Field>
          <Field label={t.alignment}>
            <Select
              value={first.align}
              onChange={(align) => set({ align }, 'align')}
              options={[
                { value: 'left', label: t.textLeft },
                { value: 'center', label: t.textCenter },
                { value: 'right', label: t.textRight },
              ]}
            />
          </Field>
          <div className="grid-2">
            <Field label={t.lineHeight}>
              <NumberInput value={first.lineHeight} min={0.8} max={3} step={0.05} onChange={(lineHeight) => set({ lineHeight }, 'lh')} />
            </Field>
            <Field label={t.letterSpacing}>
              <NumberInput value={first.letterSpacing} min={-20} max={200} step={0.5} unit="px" onChange={(letterSpacing) => set({ letterSpacing }, 'ls')} />
            </Field>
          </div>
        </Section>
      )}

      {sameType && (first.type === 'rect' || first.type === 'ellipse') && (
        <Section title={t.fill}>
          <Field label={t.color}>
            <ColorInput value={first.fill} onChange={(fill) => set({ fill }, 'fill')} />
          </Field>
        </Section>
      )}

      {sameType && first.type === 'line' && (
        <Section title={t.line}>
          <Field label={t.lineColor}>
            <ColorInput value={first.stroke} onChange={(stroke) => set({ stroke }, 'stroke')} />
          </Field>
          <Field label={t.lineWidth}>
            <NumberInput value={first.strokeWidth} min={1} max={200} unit="px" onChange={(strokeWidth) => set({ strokeWidth, height: Math.max(24, strokeWidth) }, 'sw')} />
          </Field>
          <Toggle checked={first.dashed} onChange={(dashed) => set({ dashed }, 'dash')} label={t.dashed} />
        </Section>
      )}

      {sameType && (first.type === 'rect' || first.type === 'ellipse' || first.type === 'image') && (
        <Section title={t.stroke}>
          <div className="grid-2">
            <Field label={t.strokeWidth}>
              <NumberInput value={first.strokeWidth} min={0} max={200} unit="px" onChange={(strokeWidth) => set({ strokeWidth }, 'sw')} />
            </Field>
            {first.type !== 'ellipse' && (
              <Field label={t.radius}>
                <NumberInput value={first.radius} min={0} max={4000} unit="px" onChange={(radius) => set({ radius }, 'radius')} />
              </Field>
            )}
          </div>
          {first.strokeWidth > 0 && (
            <Field label={t.strokeColor}>
              <ColorInput value={first.stroke} onChange={(stroke) => set({ stroke }, 'stroke')} />
            </Field>
          )}
        </Section>
      )}

      {single && single.type === 'image' && <LowResNote el={single} dpi={findPreset(project.presetId)?.dpi} text={t.lowRes} />}

      <Section title={t.shadow}>
        <Toggle checked={!!first.shadow} onChange={(on) => set({ shadow: on ? { color: '#000000', blur: 24, offsetX: 0, offsetY: 12 } : null }, 'shadow-on')} label={t.shadowOn} />
        {first.shadow && (
          <>
            <Field label={t.shadowColor}>
              <ColorInput value={first.shadow.color} onChange={(color) => set({ shadow: { ...first.shadow!, color } }, 'sh-c')} />
            </Field>
            <Field label={`${t.shadowBlur} ${first.shadow.blur}`}>
              <Slider value={first.shadow.blur} min={0} max={120} onChange={(blur) => set({ shadow: { ...first.shadow!, blur } }, 'sh-b')} />
            </Field>
            <div className="grid-2">
              <Field label={t.shadowX}>
                <NumberInput value={first.shadow.offsetX} min={-500} max={500} onChange={(offsetX) => set({ shadow: { ...first.shadow!, offsetX } }, 'sh-x')} />
              </Field>
              <Field label={t.shadowY}>
                <NumberInput value={first.shadow.offsetY} min={-500} max={500} onChange={(offsetY) => set({ shadow: { ...first.shadow!, offsetY } }, 'sh-y')} />
              </Field>
            </div>
          </>
        )}
      </Section>
    </div>
  );
}

/** 사진 원본이 놓인 크기보다 많이 작으면 알려 준다. 인쇄 규격에서만 의미가 있다. */
function LowResNote({ el, dpi, text }: { el: Extract<El, { type: 'image' }>; dpi?: number; text: string }) {
  const img = getCachedImage(el.assetId);
  if (!dpi || !img) return null;
  if (img.naturalWidth >= el.width * 0.6 && img.naturalHeight >= el.height * 0.6) return null;
  return <p className="panel-warning">{text}</p>;
}

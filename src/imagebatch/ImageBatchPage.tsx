import { useEffect, useId, useRef, useState } from 'react';
import { Download, FileArchive, Play, Square, Trash2, X } from 'lucide-react';
import { fill, useStrings } from '../i18n';
import { blobToBytes, downloadBlob, formatBytes, uid, zipEntries, dedupeNames, type ZipEntry } from '../lib/files';
import { Button, ColorInput, DropZone, Field, IconButton, NumberInput, Progress, Select, Slider, TextInput, Toggle, toast } from '../ui';
import {
  ACCEPT,
  MAX_PERCENT,
  MAX_SIDE,
  OUTPUT_FORMATS,
  RESIZE_MODES,
  WATERMARK_POSITIONS,
  buildFilename,
  computeTarget,
  detectImageType,
  mergeSettings,
  resolveFormat,
  validateSettings,
  type OutputFormat,
  type ResizeMode,
  type Settings,
} from './logic';
import { ProcessError, processImage, readImageInfo, type ProcessErrorCode } from './process';
import { strings, type Strings } from './strings';
import './imagebatch.css';

const STORAGE_KEY = 'imagebatch.settings';

type Output = { blob: Blob; name: string; width: number; height: number };

type Item = {
  id: string;
  file: File;
  mime: string;
  width?: number;
  height?: number;
  thumbUrl?: string;
  status: 'waiting' | 'working' | 'done' | 'failed';
  out?: Output;
  error?: ProcessErrorCode | 'unknown';
};

type Summary = { done: number; failed: number; skipped: number };

function loadSettings(): Settings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return mergeSettings(saved ? JSON.parse(saved) : null);
  } catch {
    return mergeSettings(null);
  }
}

function errorText(t: Strings, code: Item['error']): string {
  if (code === 'decode') return t.errDecode;
  if (code === 'tooLarge') return t.errTooLarge;
  if (code === 'encode') return t.errEncode;
  return t.errUnknown;
}

function summaryText(t: Strings, s: Summary): string {
  const parts = [fill(t.summaryDone, { done: s.done })];
  if (s.failed > 0) parts.push(fill(t.summaryFailed, { failed: s.failed }));
  if (s.skipped > 0) parts.push(fill(t.summarySkipped, { skipped: s.skipped }));
  return parts.join(', ');
}

export default function ImageBatchPage() {
  const t = useStrings(strings);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [showIssues, setShowIssues] = useState(false);

  // 비동기 작업이 "지금" 목록을 봐야 해서, 화면 상태와 같은 값을 ref 에도 둔다.
  const itemsRef = useRef<Item[]>([]);
  const cancelRef = useRef(false);
  const aliveRef = useRef(true);
  const readQueue = useRef<Promise<void>>(Promise.resolve());
  const posLabelId = useId();

  const update = (fn: (list: Item[]) => Item[]) => {
    itemsRef.current = fn(itemsRef.current);
    setItems(itemsRef.current);
  };
  const patch = (id: string, change: Partial<Item>) => update((list) => list.map((it) => (it.id === id ? { ...it, ...change } : it)));
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setSettings((s) => ({ ...s, [key]: value }));

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // 기억하지 못해도 이번에는 그대로 쓸 수 있다.
    }
  }, [settings]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      cancelRef.current = true;
      for (const it of itemsRef.current) if (it.thumbUrl) URL.revokeObjectURL(it.thumbUrl);
    };
  }, []);

  const addFiles = (files: File[]) => {
    const accepted: Item[] = [];
    const rejected: string[] = [];
    for (const file of files) {
      const mime = detectImageType(file.name, file.type);
      if (mime) accepted.push({ id: uid(), file, mime, status: 'waiting' });
      else rejected.push(file.name);
    }
    if (rejected.length > 0) {
      const names = rejected.slice(0, 3).join(', ') + (rejected.length > 3 ? ' …' : '');
      toast(fill(t.toastUnsupported, { n: rejected.length, names }), 'error');
    }
    if (accepted.length === 0) return;
    update((list) => [...list, ...accepted]);
    setSummary(null);

    // 큰 사진 여러 장을 한꺼번에 풀면 메모리가 치솟는다. 크기 확인도 한 장씩 한다.
    readQueue.current = readQueue.current.then(async () => {
      for (const item of accepted) {
        if (!aliveRef.current) return;
        if (!itemsRef.current.some((it) => it.id === item.id)) continue;
        try {
          const info = await readImageInfo(item.file);
          if (aliveRef.current && itemsRef.current.some((it) => it.id === item.id)) patch(item.id, info);
          else URL.revokeObjectURL(info.thumbUrl);
        } catch {
          if (!aliveRef.current) return;
          update((list) => list.filter((it) => it.id !== item.id));
          toast(fill(t.toastUnreadable, { name: item.file.name }), 'error');
        }
      }
    });
  };

  const removeItem = (id: string) => {
    const target = itemsRef.current.find((it) => it.id === id);
    if (target?.thumbUrl) URL.revokeObjectURL(target.thumbUrl);
    update((list) => list.filter((it) => it.id !== id));
    setSummary(null);
  };

  const clearAll = () => {
    for (const it of itemsRef.current) if (it.thumbUrl) URL.revokeObjectURL(it.thumbUrl);
    update(() => []);
    setSummary(null);
  };

  const issues = validateSettings(settings);
  const visibleIssues = showIssues ? issues : [];

  const run = async () => {
    if (issues.length > 0) {
      setShowIssues(true);
      toast(t.toastFixSettings, 'error');
      return;
    }
    const snapshot = settings;
    update((list) => list.map((it) => ({ ...it, status: 'waiting', out: undefined, error: undefined })));
    const queue = itemsRef.current;
    const total = queue.length;
    cancelRef.current = false;
    setCancelling(false);
    setSummary(null);
    setShowIssues(false);
    setProgress({ done: 0, total });
    setRunning(true);

    const rawNames: string[] = [];
    let done = 0;
    let failed = 0;
    // 한 번에 한 장만 메모리에 올린다.
    for (let i = 0; i < total; i++) {
      if (cancelRef.current) break;
      const item = queue[i];
      patch(item.id, { status: 'working' });
      try {
        const result = await processImage(item.file, item.mime, snapshot);
        rawNames.push(
          buildFilename(snapshot.pattern, { original: item.file.name, index: i + 1, total, width: result.width, height: result.height, format: result.format }),
        );
        const name = dedupeNames(rawNames)[rawNames.length - 1];
        patch(item.id, { status: 'done', out: { blob: result.blob, name, width: result.width, height: result.height } });
        done++;
      } catch (err) {
        failed++;
        patch(item.id, { status: 'failed', error: err instanceof ProcessError ? err.code : 'unknown' });
      }
      if (!aliveRef.current) return;
      setProgress({ done: done + failed, total });
    }

    if (!aliveRef.current) return;
    const result: Summary = { done, failed, skipped: total - done - failed };
    setRunning(false);
    setCancelling(false);
    setSummary(result);
    if (result.failed === 0 && result.skipped === 0) toast(fill(t.toastDone, { n: done }), 'success');
    else toast(summaryText(t, result), result.failed > 0 ? 'error' : 'info');
  };

  const cancel = () => {
    cancelRef.current = true;
    setCancelling(true);
  };

  const finished = items.filter((it): it is Item & { out: Output } => it.out !== undefined);

  const downloadZip = async () => {
    setZipping(true);
    try {
      const entries: ZipEntry[] = [];
      for (const it of finished) entries.push({ name: it.out.name, data: await blobToBytes(it.out.blob) });
      downloadBlob(await zipEntries(entries), `${t.zipName}.zip`);
    } catch {
      toast(t.toastZipFailed, 'error');
    } finally {
      setZipping(false);
    }
  };

  const first = items[0];
  const reading = items.some((it) => it.width === undefined);
  const usesBox = settings.resizeMode === 'fit' || settings.resizeMode === 'cover' || settings.resizeMode === 'exact';
  const lossy = settings.format !== 'png';
  const mayBeJpeg = settings.format === 'jpeg' || (settings.format === 'keep' && items.some((it) => it.mime === 'image/jpeg'));
  const showBackground = settings.format === 'jpeg' || settings.format === 'keep';

  // 이름 규칙 예시. 설정이 잘못된 동안에는 크기를 계산하지 않는다.
  const sizeOk = !issues.some((i) => i === 'width' || i === 'height' || i === 'percent' || i === 'pixels');
  const sample = sizeOk ? computeTarget(first?.width ?? 1600, first?.height ?? 1200, settings) : { width: 1600, height: 1200 };
  const example = buildFilename(settings.pattern, {
    original: first?.file.name ?? 'photo.jpg',
    index: 1,
    total: Math.max(1, items.length),
    width: sample.width,
    height: sample.height,
    format: resolveFormat(settings.format, first?.mime ?? 'image/jpeg'),
  });

  const modeLabels: Record<ResizeMode, string> = { none: t.modeNone, fit: t.modeFit, cover: t.modeCover, exact: t.modeExact, percent: t.modePercent };
  const formatLabels: Record<OutputFormat, string> = { keep: t.formatKeep, png: 'PNG', jpeg: 'JPEG', webp: 'WebP' };
  const sideError = fill(t.errSide, { max: MAX_SIDE });

  const statusLine = (it: Item) => {
    if (it.status === 'done' && it.out) {
      return <div className="ib-meta status-ok">{`→ ${it.out.name} · ${it.out.width}×${it.out.height} · ${formatBytes(it.out.blob.size)}`}</div>;
    }
    if (it.status === 'failed') return <div className="ib-meta status-err">{fill(t.statusFailed, { reason: errorText(t, it.error) })}</div>;
    if (it.status === 'working') return <div className="ib-meta ib-working">{t.statusWorking}</div>;
    return <div className="ib-meta muted">{t.statusWaiting}</div>;
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>{t.title}</h1>
        <p className="muted">{t.intro}</p>
      </header>

      <div className="ib-layout">
        <section className="stack ib-files" aria-label={fill(t.filesHeading, { n: items.length })}>
          {!running && (
            <DropZone accept={ACCEPT} onFiles={addFiles} label={items.length === 0 ? t.dropLabel : t.dropMore} hint={t.dropHint} compact={items.length > 0} />
          )}
          {items.length === 0 ? (
            <p className="muted">{t.emptyHelp}</p>
          ) : (
            <>
              <div className="ib-list-head">
                <h2>{fill(t.filesHeading, { n: items.length })}</h2>
                <Button variant="ghost" icon={<Trash2 size={16} aria-hidden />} onClick={clearAll} disabled={running}>
                  {t.clearAll}
                </Button>
              </div>
              <ul className="file-list">
                {items.map((it) => (
                  <li key={it.id} className="file-row">
                    {it.thumbUrl ? (
                      <img className="file-thumb" src={it.thumbUrl} alt={fill(t.thumbAlt, { name: it.file.name })} />
                    ) : (
                      <span className="file-thumb" aria-hidden="true" />
                    )}
                    <div className="ib-row-main">
                      <div className="file-name" title={it.file.name}>
                        {it.file.name}
                      </div>
                      <div className="ib-meta muted">
                        {it.width !== undefined ? `${it.width}×${it.height} · ${formatBytes(it.file.size)}` : `${t.reading} · ${formatBytes(it.file.size)}`}
                      </div>
                      {statusLine(it)}
                    </div>
                    {it.out && (
                      <IconButton label={fill(t.downloadOne, { name: it.out.name })} onClick={() => it.out && downloadBlob(it.out.blob, it.out.name)}>
                        <Download size={18} aria-hidden />
                      </IconButton>
                    )}
                    <IconButton label={fill(t.remove, { name: it.file.name })} onClick={() => removeItem(it.id)} disabled={running}>
                      <X size={18} aria-hidden />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <aside className="stack ib-side">
          <div className="card">
            <fieldset className="ib-fieldset stack" disabled={running}>
              <legend className="ib-legend">{t.settingsHeading}</legend>

              <section className="stack ib-section">
                <h3>{t.sectionResize}</h3>
                <Field label={t.resizeMode}>
                  <Select value={settings.resizeMode} onChange={(v) => set('resizeMode', v)} options={RESIZE_MODES.map((m) => ({ value: m, label: modeLabels[m] }))} />
                </Field>
                {usesBox && (
                  <div className="row ib-row-top">
                    <Field label={t.width} error={visibleIssues.includes('width') ? sideError : undefined}>
                      <NumberInput value={settings.width} onChange={(v) => set('width', Math.round(v))} min={1} max={MAX_SIDE} unit="px" />
                    </Field>
                    <Field label={t.height} error={visibleIssues.includes('height') ? sideError : undefined}>
                      <NumberInput value={settings.height} onChange={(v) => set('height', Math.round(v))} min={1} max={MAX_SIDE} unit="px" />
                    </Field>
                  </div>
                )}
                {usesBox && visibleIssues.includes('pixels') && (
                  <p className="field-error" role="alert">
                    {t.errPixels}
                  </p>
                )}
                {settings.resizeMode === 'percent' && (
                  <Field label={t.percent} error={visibleIssues.includes('percent') ? fill(t.errPercent, { max: MAX_PERCENT }) : undefined}>
                    <NumberInput value={settings.percent} onChange={(v) => set('percent', v)} min={1} max={MAX_PERCENT} unit="%" />
                  </Field>
                )}
                {(settings.resizeMode === 'fit' || settings.resizeMode === 'percent') && (
                  <Toggle checked={settings.neverEnlarge} onChange={(v) => set('neverEnlarge', v)} label={t.neverEnlarge} />
                )}
              </section>

              <section className="stack ib-section">
                <h3>{t.sectionFormat}</h3>
                <Field label={t.format} hint={settings.format === 'keep' ? t.formatKeepHint : undefined}>
                  <Select value={settings.format} onChange={(v) => set('format', v)} options={OUTPUT_FORMATS.map((f) => ({ value: f, label: formatLabels[f] }))} />
                </Field>
                {lossy && (
                  <Field label={fill(t.quality, { n: settings.quality })} hint={t.qualityHint}>
                    <Slider value={settings.quality} onChange={(v) => set('quality', v)} min={1} max={100} />
                  </Field>
                )}
                {showBackground && (
                  <Field label={t.background} hint={t.backgroundHint}>
                    <ColorInput value={settings.background} onChange={(v) => set('background', v)} />
                  </Field>
                )}
              </section>

              <section className="stack ib-section">
                <h3>{t.sectionWatermark}</h3>
                <Toggle checked={settings.wmEnabled} onChange={(v) => set('wmEnabled', v)} label={t.wmEnable} />
                {settings.wmEnabled && (
                  <>
                    <Field label={t.wmText} error={visibleIssues.includes('wmText') ? t.wmTextMissing : undefined}>
                      <TextInput value={settings.wmText} onChange={(v) => set('wmText', v)} placeholder={t.wmTextPlaceholder} invalid={visibleIssues.includes('wmText')} />
                    </Field>
                    <div className="field" role="group" aria-labelledby={posLabelId}>
                      <span className="field-label" id={posLabelId}>
                        {t.wmPosition}
                      </span>
                      <div className="ib-posgrid">
                        {WATERMARK_POSITIONS.map((p) => (
                          <IconButton key={p} label={t[`pos_${p}`]} aria-pressed={settings.wmPosition === p} onClick={() => set('wmPosition', p)}>
                            <span className="ib-dot" aria-hidden="true" />
                          </IconButton>
                        ))}
                      </div>
                    </div>
                    <Field label={fill(t.wmOpacity, { n: settings.wmOpacity })}>
                      <Slider value={settings.wmOpacity} onChange={(v) => set('wmOpacity', v)} min={5} max={100} step={5} />
                    </Field>
                    <Field label={fill(t.wmSize, { n: settings.wmSize })}>
                      <Slider value={settings.wmSize} onChange={(v) => set('wmSize', v)} min={1} max={30} />
                    </Field>
                    <Field label={t.wmColor}>
                      <ColorInput value={settings.wmColor} onChange={(v) => set('wmColor', v)} />
                    </Field>
                  </>
                )}
              </section>

              <section className="stack ib-section">
                <h3>{t.sectionBgRemove}</h3>
                <Toggle checked={settings.bgEnabled} onChange={(v) => set('bgEnabled', v)} label={t.bgEnable} />
                <p className="field-hint">{t.bgExplain}</p>
                {settings.bgEnabled && (
                  <>
                    <Toggle checked={settings.bgAuto} onChange={(v) => set('bgAuto', v)} label={t.bgAuto} />
                    {!settings.bgAuto && (
                      <Field label={t.bgColor}>
                        <ColorInput value={settings.bgColor} onChange={(v) => set('bgColor', v)} />
                      </Field>
                    )}
                    <Field label={fill(t.bgTolerance, { n: settings.bgTolerance })} hint={t.bgToleranceHint}>
                      <Slider value={settings.bgTolerance} onChange={(v) => set('bgTolerance', v)} min={0} max={100} />
                    </Field>
                    {mayBeJpeg && (
                      <p className="ib-note" role="note">
                        {t.bgJpegHint}
                      </p>
                    )}
                  </>
                )}
              </section>

              <section className="stack ib-section">
                <h3>{t.sectionName}</h3>
                <Field label={t.pattern} hint={t.patternHint}>
                  <TextInput value={settings.pattern} onChange={(v) => set('pattern', v)} placeholder="{name}" />
                </Field>
                <p className="field-hint ib-example">{fill(t.patternExample, { example })}</p>
              </section>
            </fieldset>
          </div>

          <div className="card stack ib-actions">
            {running ? (
              <>
                <Progress value={progress.total > 0 ? progress.done / progress.total : 0} />
                <p className="muted" role="status">
                  {cancelling ? t.cancelling : fill(t.progress, progress)}
                </p>
                <Button icon={<Square size={16} aria-hidden />} onClick={cancel} disabled={cancelling}>
                  {t.cancel}
                </Button>
              </>
            ) : (
              <>
                {summary && (
                  <p className={summary.failed > 0 ? 'status-err' : 'status-ok'} role="status">
                    <strong>{summaryText(t, summary)}</strong>
                  </p>
                )}
                <Button variant={finished.length > 0 ? 'secondary' : 'primary'} size="lg" icon={<Play size={16} aria-hidden />} onClick={run} disabled={items.length === 0 || reading || zipping}>
                  {summary ? t.runAgain : fill(t.run, { n: items.length })}
                </Button>
                {items.length === 1 && finished.length === 1 && (
                  <Button variant="primary" size="lg" icon={<Download size={16} aria-hidden />} onClick={() => downloadBlob(finished[0].out.blob, finished[0].out.name)}>
                    {t.downloadSingle}
                  </Button>
                )}
                {finished.length > 0 && (
                  <Button
                    variant={items.length === 1 ? 'secondary' : 'primary'}
                    size="lg"
                    icon={<FileArchive size={16} aria-hidden />}
                    onClick={downloadZip}
                    disabled={zipping}
                  >
                    {zipping ? t.zipping : fill(t.downloadZip, { n: finished.length })}
                  </Button>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

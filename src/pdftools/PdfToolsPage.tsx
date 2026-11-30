import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Copy, Download, X } from 'lucide-react';
import { fill, useStrings } from '../i18n';
import { blobToBytes, downloadBlob, formatBytes, safeFilename, uid, zipEntries } from '../lib/files';
import { Button, ColorInput, DropZone, Field, IconButton, NumberInput, Progress, Select, Slider, Tabs, TextInput, Toggle, toast } from '../ui';
import {
  ANCHORS,
  PdfOpenError,
  PdfOpsError,
  addPageNumbers,
  extractPages,
  imagesToPdf,
  inspectPdf,
  mergePdfs,
  rotatePages,
  sniffImageType,
  splitPdf,
  stampImage,
  type Anchor,
  type NumberPosition,
  type RotateAngle,
} from './ops';
import { parseRangeGroups, parseRanges, rangeLabel, splitEvery, type RangeError_ } from './ranges';
import { strings, type PdfToolsStrings } from './strings';
import { renderTextPng } from './textImage';
import './pdftools.css';

type T = PdfToolsStrings;
type TabId = 'merge' | 'split' | 'rotate' | 'images' | 'numbers' | 'stamp' | 'text';
type Kind = 'pdf' | 'image';

type Entry = {
  id: string;
  kind: Kind;
  name: string;
  size: number;
  bytes: Uint8Array;
  /** PDF 쪽수. 이미지이거나 열지 못했으면 null. */
  pages: number | null;
  error: 'encrypted' | 'invalid' | null;
  thumb?: string;
};

type Output = { name: string; bytes: Uint8Array; type: string };

/** 화면 문구로 바로 보여 줄 수 있는 오류 */
class UiError extends Error {
  key: keyof T;
  constructor(key: keyof T) {
    super(key);
    this.key = key;
  }
}

/* ───── 작은 도우미 ───── */

const PDF_MIME = 'application/pdf';
const MM = 72 / 25.4;

function baseName(name: string): string {
  return safeFilename(name.replace(/\.[^.]+$/, ''), 'document');
}

function pdfOut(name: string, bytes: Uint8Array): Output {
  return { name, bytes, type: PDF_MIME };
}

function toBlob(output: Output): Blob {
  return new Blob([output.bytes as Uint8Array<ArrayBuffer>], { type: output.type });
}

function isPdfFile(file: File): boolean {
  return file.type === PDF_MIME || /\.pdf$/i.test(file.name);
}

function isImageFile(file: File): boolean {
  return /^image\/(png|jpeg)$/.test(file.type) || /\.(png|jpe?g)$/i.test(file.name);
}

// 무거운 작업에 들어가기 전에 "작업 중" 화면이 먼저 그려지도록 한 박자 쉰다.
function breathe(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 16));
}

async function readEntry(file: File, kind: Kind): Promise<Entry> {
  const entry: Entry = { id: uid(), kind, name: file.name, size: file.size, bytes: new Uint8Array(0), pages: null, error: null };
  try {
    entry.bytes = await blobToBytes(file);
    if (kind === 'pdf') {
      entry.pages = (await inspectPdf(entry.bytes)).pageCount;
    } else if (!sniffImageType(entry.bytes)) {
      entry.error = 'invalid';
    } else {
      entry.thumb = URL.createObjectURL(file);
    }
  } catch (e) {
    // 한 파일이 안 열려도 나머지는 그대로 올라가야 한다.
    entry.error = e instanceof PdfOpenError ? e.code : 'invalid';
  }
  return entry;
}

function describeError(e: unknown, t: T, names: string[]): string {
  const named = (index: number | undefined) => (index !== undefined && names.length > 1 ? names[index] : undefined);
  if (e instanceof UiError) return t[e.key];
  if (e instanceof PdfOpenError) {
    const name = named(e.index);
    if (e.code === 'encrypted') return name ? fill(t.errEncryptedNamed, { name }) : t.errEncrypted;
    return name ? fill(t.errInvalidNamed, { name }) : t.errInvalid;
  }
  if (e instanceof PdfOpsError) {
    if (e.code === 'unsupported-image') {
      const name = named(e.index);
      return name ? fill(t.errImageNamed, { name }) : t.errImage;
    }
    if (e.code === 'page-out-of-range') return t.errPageRange;
  }
  return t.errUnknown;
}

function rangeMessage(t: T, error: RangeError_, entry: Entry, showName: boolean): string {
  const values = { token: error.token ?? '', count: entry.pages ?? 0 };
  const message = fill(error.reason === 'out-of-bounds' ? t.rangeErrBounds : error.reason === 'reversed' ? t.rangeErrReversed : t.rangeErrSyntax, values);
  return showName ? fill(t.rangeErrInFile, { message, name: entry.name }) : message;
}

/** 비워 둘 수 있는 범위 칸: 모든 파일에 대해 맞는지 보고 첫 오류를 돌려준다. */
function optionalRangeError(t: T, text: string, entries: Entry[]): string | undefined {
  if (text.trim() === '') return undefined;
  for (const entry of entries) {
    const result = parseRanges(text, entry.pages ?? 0);
    if (!result.ok) return rangeMessage(t, result, entry, entries.length > 1);
  }
  return undefined;
}

function optionalPages(text: string, entry: Entry): number[] | undefined {
  if (text.trim() === '') return undefined;
  const result = parseRanges(text, entry.pages ?? 0);
  if (!result.ok) throw new UiError('errPageRange');
  return result.pages;
}

/* ───── 파일 목록 상태 ───── */

function useEntries(kind: Kind, multiple: boolean, t: T) {
  const [items, setItems] = useState<Entry[]>([]);
  const [reading, setReading] = useState(0);
  const live = useRef<Entry[]>([]);
  live.current = items;

  const release = (entries: Entry[]) => entries.forEach((e) => e.thumb && URL.revokeObjectURL(e.thumb));
  useEffect(() => () => release(live.current), []);

  const add = async (files: File[]) => {
    const accepted = files.filter(kind === 'pdf' ? isPdfFile : isImageFile);
    const rejected = files.length - accepted.length;
    if (rejected > 0) toast(fill(kind === 'pdf' ? t.notPdf : t.notImage, { n: rejected }), 'error');
    const picked = multiple ? accepted : accepted.slice(0, 1);
    if (picked.length === 0) return;
    setReading((n) => n + 1);
    try {
      const loaded: Entry[] = [];
      for (const file of picked) loaded.push(await readEntry(file, kind));
      if (!multiple) release(live.current);
      setItems((prev) => (multiple ? [...prev, ...loaded] : loaded));
    } finally {
      setReading((n) => n - 1);
    }
  };

  const remove = (id: string) => {
    release(live.current.filter((e) => e.id === id));
    setItems((prev) => prev.filter((e) => e.id !== id));
  };

  const move = (id: string, delta: -1 | 1) =>
    setItems((prev) => {
      const from = prev.findIndex((e) => e.id === id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });

  const clear = () => {
    release(live.current);
    setItems([]);
  };

  const usable = useMemo(() => items.filter((e) => e.error === null), [items]);
  return { kind, multiple, items, usable, reading: reading > 0, add, remove, move, clear };
}

type Entries = ReturnType<typeof useEntries>;

/* ───── 작업 상태 ───── */

type Job = { status: 'idle' | 'working' | 'done' | 'error'; progress: number; outputs: Output[]; note: string; message: string };
const IDLE: Job = { status: 'idle', progress: 0, outputs: [], note: '', message: '' };

type Work = (progress: (value: number) => void) => Promise<{ outputs: Output[]; note?: string }>;

function useJob(t: T, entries: Entry[]) {
  const [job, setJob] = useState<Job>(IDLE);
  // 파일이 바뀌면 앞선 결과는 더는 맞지 않는다.
  useEffect(() => setJob(IDLE), [entries]);

  const run = useCallback(
    async (work: Work, names: string[] = []) => {
      setJob({ ...IDLE, status: 'working', progress: 0.05 });
      await breathe();
      try {
        const result = await work((value) => setJob((j) => (j.status === 'working' ? { ...j, progress: Math.max(j.progress, value) } : j)));
        setJob({ ...IDLE, status: 'done', progress: 1, outputs: result.outputs, note: result.note ?? '' });
      } catch (e) {
        setJob({ ...IDLE, status: 'error', message: describeError(e, t, names) });
      }
    },
    [t],
  );
  return { job, run, busy: job.status === 'working' };
}

/** 파일마다 같은 작업을 하고 "이름-꼬리표.pdf" 로 내놓는다. */
async function eachFile(entries: Entry[], suffix: string, progress: (v: number) => void, fn: (entry: Entry) => Promise<Uint8Array>): Promise<Output[]> {
  const outputs: Output[] = [];
  for (let i = 0; i < entries.length; i++) {
    try {
      outputs.push(pdfOut(`${baseName(entries[i].name)}-${suffix}.pdf`, await fn(entries[i])));
    } catch (e) {
      if (e instanceof PdfOpenError) e.index = i;
      throw e;
    }
    progress((i + 1) / entries.length);
    await breathe();
  }
  return outputs;
}

function skippedNote(t: T, files: Entries): string {
  const skipped = files.items.length - files.usable.length;
  return skipped > 0 ? fill(t.skippedNote, { n: skipped }) : '';
}

/* ───── 공통 부품 ───── */

function EntryList({ t, files, reorder }: { t: T; files: Entries; reorder?: boolean }) {
  const { items } = files;
  if (items.length === 0) {
    return <div className="empty">{files.reading ? t.reading : files.kind === 'pdf' ? t.emptyPdf : t.emptyImages}</div>;
  }
  return (
    <div className="stack">
      <ul className="file-list">
        {items.map((entry, index) => {
          const meta = entry.error
            ? entry.kind === 'image'
              ? t.imageUnsupported
              : entry.error === 'encrypted'
                ? t.filePasswordProtected
                : t.fileUnreadable
            : [entry.pages !== null ? fill(t.pages, { n: entry.pages }) : '', formatBytes(entry.size)].filter(Boolean).join(' · ');
          return (
            <li key={entry.id} className="file-row pt-row">
              {entry.thumb && <img className="file-thumb" src={entry.thumb} alt="" />}
              <span className="file-name" title={entry.name}>
                {entry.name}
              </span>
              <span className={`pt-meta ${entry.error ? 'status-err' : 'muted'}`}>{meta}</span>
              <span className="pt-actions">
                {reorder && (
                  <>
                    <IconButton label={fill(t.moveUp, { name: entry.name })} disabled={index === 0} onClick={() => files.move(entry.id, -1)}>
                      <ArrowUp size={16} />
                    </IconButton>
                    <IconButton label={fill(t.moveDown, { name: entry.name })} disabled={index === items.length - 1} onClick={() => files.move(entry.id, 1)}>
                      <ArrowDown size={16} />
                    </IconButton>
                  </>
                )}
                <IconButton label={fill(t.remove, { name: entry.name })} onClick={() => files.remove(entry.id)}>
                  <X size={16} />
                </IconButton>
              </span>
            </li>
          );
        })}
      </ul>
      {(items.length > 1 || files.reading) && (
        <div className="row-center">
          <span className="muted">{files.reading ? t.reading : fill(t.fileCount, { n: items.length })}</span>
          <Button variant="ghost" onClick={files.clear}>
            {t.clearAll}
          </Button>
        </div>
      )}
    </div>
  );
}

/** 끌어 놓는 곳 + 파일 목록 + 옵션. 작업 중에는 통째로 만질 수 없게 한다. */
function Inputs({ t, files, busy, reorder, orderHint, children }: { t: T; files: Entries; busy: boolean; reorder?: boolean; orderHint?: string; children?: ReactNode }) {
  const pdf = files.kind === 'pdf';
  return (
    <div className={`stack ${busy ? 'pt-busy' : ''}`} inert={busy}>
      <DropZone
        accept={pdf ? '.pdf,application/pdf' : '.png,.jpg,.jpeg,image/png,image/jpeg'}
        multiple={files.multiple}
        onFiles={(list) => void files.add(list)}
        label={pdf ? (files.multiple ? t.dropPdf : t.dropPdfOne) : t.dropImages}
        hint={pdf ? (files.multiple ? t.dropPdfHint : t.dropPdfOneHint) : t.dropImagesHint}
        compact={files.items.length > 0}
      />
      <EntryList t={t} files={files} reorder={reorder} />
      {reorder && orderHint && files.items.length > 1 && <p className="muted pt-note">{orderHint}</p>}
      {children && <div className="card pt-options">{children}</div>}
    </div>
  );
}

function RunBar({ label, disabled, hint, onRun }: { label: string; disabled: boolean; hint?: string; onRun: () => void }) {
  return (
    <div className="row-center">
      <Button variant="primary" size="lg" disabled={disabled} onClick={onRun}>
        {label}
      </Button>
      {hint && <span className="muted">{hint}</span>}
    </div>
  );
}

function JobResult({ t, job, zipName }: { t: T; job: Job; zipName: string }) {
  const [zipping, setZipping] = useState(false);
  const { outputs } = job;

  const downloadAll = async () => {
    if (outputs.length === 1) {
      downloadBlob(toBlob(outputs[0]), outputs[0].name);
      return;
    }
    setZipping(true);
    try {
      downloadBlob(await zipEntries(outputs.map((o) => ({ name: o.name, data: o.bytes }))), zipName);
    } catch {
      toast(t.errUnknown, 'error');
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="stack" aria-live="polite">
      {job.status === 'working' && (
        <>
          <Progress value={job.progress} />
          <span className="muted">{t.working}</span>
        </>
      )}
      {job.status === 'error' && (
        <p className="status-err pt-note" role="alert">
          {job.message}
        </p>
      )}
      {job.status === 'done' && outputs.length > 0 && (
        <div className="card stack">
          <strong className="status-ok">{outputs.length > 1 ? fill(t.doneFiles, { n: outputs.length }) : t.done}</strong>
          {job.note && <span className="muted">{job.note}</span>}
          <div className="row-center">
            <Button variant="primary" icon={<Download size={16} />} disabled={zipping} onClick={() => void downloadAll()}>
              {outputs.length > 1 ? t.downloadZip : t.download}
            </Button>
          </div>
          <ul className="file-list">
            {outputs.map((output, index) => (
              <li key={`${index}-${output.name}`} className="file-row pt-row">
                <span className="file-name" title={output.name}>
                  {output.name}
                </span>
                <span className="pt-meta muted">{formatBytes(output.bytes.length)}</span>
                {outputs.length > 1 && (
                  <span className="pt-actions">
                    <IconButton label={fill(t.downloadNamed, { name: output.name })} onClick={() => downloadBlob(toBlob(output), output.name)}>
                      <Download size={16} />
                    </IconButton>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ───── 합치기 ───── */

function MergePanel({ t }: { t: T }) {
  const files = useEntries('pdf', true, t);
  const { job, run, busy } = useJob(t, files.items);
  const { usable } = files;

  const start = () =>
    run(
      async (progress) => {
        progress(0.3);
        const bytes = await mergePdfs(usable.map((e) => e.bytes));
        return { outputs: [pdfOut(`${baseName(usable[0].name)}-merged.pdf`, bytes)], note: skippedNote(t, files) };
      },
      usable.map((e) => e.name),
    );

  return (
    <div className="stack">
      <Inputs t={t} files={files} busy={busy} reorder orderHint={t.mergeOrderHint} />
      <RunBar label={t.runMerge} disabled={busy || files.reading || usable.length < 2} hint={usable.length < 2 ? t.needTwo : undefined} onRun={start} />
      <JobResult t={t} job={job} zipName="merged.zip" />
    </div>
  );
}

/* ───── 나누기 · 뽑기 ───── */

type SplitMode = 'extract' | 'ranges' | 'every';

function SplitPanel({ t }: { t: T }) {
  const files = useEntries('pdf', false, t);
  const { job, run, busy } = useJob(t, files.items);
  const [mode, setMode] = useState<SplitMode>('extract');
  const [text, setText] = useState('');
  const [every, setEvery] = useState(1);
  const entry = files.usable[0] as Entry | undefined;
  const count = entry?.pages ?? 0;

  const plan = useMemo((): { error?: string; groups?: number[][] } => {
    if (!entry) return {};
    if (mode === 'every') return { groups: splitEvery(every, count) };
    const result = mode === 'extract' ? parseRanges(text, count, { order: 'given' }) : parseRangeGroups(text, count);
    if (!result.ok) return result.reason === 'empty' ? {} : { error: rangeMessage(t, result, entry, false) };
    return { groups: 'pages' in result ? [result.pages] : result.groups };
  }, [entry, mode, text, every, count, t]);

  const start = () => {
    const groups = plan.groups;
    if (!entry || !groups) return;
    const base = baseName(entry.name);
    void run(async (progress) => {
      progress(0.3);
      if (mode === 'extract') {
        return { outputs: [pdfOut(`${base}-${rangeLabel(groups[0])}.pdf`, await extractPages(entry.bytes, groups[0]))] };
      }
      const parts = await splitPdf(entry.bytes, groups);
      return { outputs: parts.map((bytes, i) => pdfOut(`${base}-${rangeLabel(groups[i])}.pdf`, bytes)) };
    });
  };

  const summary = !plan.groups ? undefined : mode === 'extract' ? fill(t.willExtract, { n: plan.groups[0].length }) : fill(t.willCreate, { n: plan.groups.length });

  return (
    <div className="stack">
      <Inputs t={t} files={files} busy={busy}>
        <Field label={t.splitMode}>
          <Select<SplitMode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'extract', label: t.splitModeExtract },
              { value: 'ranges', label: t.splitModeRanges },
              { value: 'every', label: t.splitModeEvery },
            ]}
          />
        </Field>
        {mode === 'every' ? (
          <Field label={t.everyLabel}>
            <NumberInput value={every} onChange={(v) => setEvery(Math.max(1, Math.round(v)))} min={1} max={Math.max(1, count)} unit={t.everyUnit} />
          </Field>
        ) : (
          <Field label={t.rangeLabel} hint={mode === 'extract' ? t.rangeHintExtract : t.rangeHintGroups} error={plan.error}>
            <TextInput value={text} onChange={setText} placeholder={t.rangePlaceholder} invalid={!!plan.error} />
          </Field>
        )}
      </Inputs>
      <RunBar label={mode === 'extract' ? t.runExtract : t.runSplit} disabled={busy || files.reading || !plan.groups || plan.groups.length === 0} hint={summary} onRun={start} />
      <JobResult t={t} job={job} zipName={`${entry ? baseName(entry.name) : 'pdf'}-split.zip`} />
    </div>
  );
}

/* ───── 돌리기 ───── */

function RotatePanel({ t }: { t: T }) {
  const files = useEntries('pdf', true, t);
  const { job, run, busy } = useJob(t, files.items);
  const [angle, setAngle] = useState<'90' | '180' | '270'>('90');
  const [text, setText] = useState('');
  const { usable } = files;
  const error = optionalRangeError(t, text, usable);

  const start = () =>
    run(
      async (progress) => ({
        outputs: await eachFile(usable, 'rotated', progress, (e) => rotatePages(e.bytes, Number(angle) as RotateAngle, optionalPages(text, e))),
        note: skippedNote(t, files),
      }),
      usable.map((e) => e.name),
    );

  return (
    <div className="stack">
      <Inputs t={t} files={files} busy={busy}>
        <Field label={t.angle}>
          <Select
            value={angle}
            onChange={setAngle}
            options={[
              { value: '90', label: t.angle90 },
              { value: '180', label: t.angle180 },
              { value: '270', label: t.angle270 },
            ]}
          />
        </Field>
        <Field label={t.rangeLabelOptional} hint={t.rangeHintOptional} error={error}>
          <TextInput value={text} onChange={setText} placeholder={t.rangePlaceholder} invalid={!!error} />
        </Field>
      </Inputs>
      <RunBar label={t.runRotate} disabled={busy || files.reading || usable.length === 0 || !!error} onRun={start} />
      <JobResult t={t} job={job} zipName="rotated.zip" />
    </div>
  );
}

/* ───── 이미지 → PDF ───── */

function ImagesPanel({ t }: { t: T }) {
  const files = useEntries('image', true, t);
  const { job, run, busy } = useJob(t, files.items);
  const [pageSize, setPageSize] = useState<'image' | 'a4'>('a4');
  const [orientation, setOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [marginMm, setMarginMm] = useState(10);
  const { usable } = files;

  const start = () =>
    run(
      async (progress) => {
        progress(0.3);
        const bytes = await imagesToPdf(
          usable.map((e) => e.bytes),
          { pageSize, orientation, margin: marginMm * MM },
        );
        return { outputs: [pdfOut(`${baseName(usable[0].name)}.pdf`, bytes)], note: skippedNote(t, files) };
      },
      usable.map((e) => e.name),
    );

  return (
    <div className="stack">
      <Inputs t={t} files={files} busy={busy} reorder orderHint={t.imagesOrderHint}>
        <Field label={t.pageSize}>
          <Select
            value={pageSize}
            onChange={setPageSize}
            options={[
              { value: 'a4', label: t.pageSizeA4 },
              { value: 'image', label: t.pageSizeImage },
            ]}
          />
        </Field>
        {pageSize === 'a4' && (
          <>
            <Field label={t.orientation}>
              <Select
                value={orientation}
                onChange={setOrientation}
                options={[
                  { value: 'auto', label: t.orientationAuto },
                  { value: 'portrait', label: t.orientationPortrait },
                  { value: 'landscape', label: t.orientationLandscape },
                ]}
              />
            </Field>
            <Field label={t.margin}>
              <NumberInput value={marginMm} onChange={setMarginMm} min={0} max={50} unit="mm" />
            </Field>
          </>
        )}
      </Inputs>
      <RunBar label={t.runImages} disabled={busy || files.reading || usable.length === 0} onRun={start} />
      <JobResult t={t} job={job} zipName="images.zip" />
    </div>
  );
}

/* ───── 쪽 번호 ───── */

function NumbersPanel({ t }: { t: T }) {
  const files = useEntries('pdf', true, t);
  const { job, run, busy } = useJob(t, files.items);
  const [position, setPosition] = useState<NumberPosition>('bottom-center');
  const [startAt, setStartAt] = useState(1);
  const [fontSize, setFontSize] = useState(10);
  const [format, setFormat] = useState<'{n}' | '{n} / {total}'>('{n}');
  const { usable } = files;

  const start = () =>
    run(
      async (progress) => ({
        outputs: await eachFile(usable, 'numbered', progress, (e) => addPageNumbers(e.bytes, { position, start: startAt, fontSize, format })),
        note: skippedNote(t, files),
      }),
      usable.map((e) => e.name),
    );

  return (
    <div className="stack">
      <Inputs t={t} files={files} busy={busy}>
        <Field label={t.numPosition}>
          <Select
            value={position}
            onChange={setPosition}
            options={[
              { value: 'bottom-center', label: t.posBottomCenter },
              { value: 'bottom-right', label: t.posBottomRight },
              { value: 'top-right', label: t.posTopRight },
            ]}
          />
        </Field>
        <Field label={t.numFormat}>
          <Select
            value={format}
            onChange={setFormat}
            options={[
              { value: '{n}', label: t.numFormatPlain },
              { value: '{n} / {total}', label: t.numFormatTotal },
            ]}
          />
        </Field>
        <Field label={t.numStart}>
          <NumberInput value={startAt} onChange={(v) => setStartAt(Math.round(v))} min={0} max={99999} />
        </Field>
        <Field label={t.numFontSize}>
          <NumberInput value={fontSize} onChange={setFontSize} min={6} max={48} unit="pt" />
        </Field>
      </Inputs>
      <RunBar label={t.runNumbers} disabled={busy || files.reading || usable.length === 0} onRun={start} />
      <JobResult t={t} job={job} zipName="numbered.zip" />
    </div>
  );
}

/* ───── 도장 ───── */

function StampPanel({ t }: { t: T }) {
  const files = useEntries('pdf', true, t);
  const { job, run, busy } = useJob(t, files.items);
  const [kind, setKind] = useState<'text' | 'image'>('text');
  const [stampWords, setStampWords] = useState(t.stampTextDefault);
  const [color, setColor] = useState('#c92a2a');
  const [picture, setPicture] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [anchor, setAnchor] = useState<Anchor>('c');
  const [opacity, setOpacity] = useState(30);
  const [scale, setScale] = useState(50);
  const [rotation, setRotation] = useState(30);
  const [text, setText] = useState('');
  const { usable } = files;
  const rangeError = optionalRangeError(t, text, usable);

  const anchorLabels: Record<Anchor, string> = {
    tl: t.anchorTl,
    tc: t.anchorTc,
    tr: t.anchorTr,
    ml: t.anchorMl,
    c: t.anchorC,
    mr: t.anchorMr,
    bl: t.anchorBl,
    bc: t.anchorBc,
    br: t.anchorBr,
  };

  const pickPicture = async (list: File[]) => {
    const bytes = await blobToBytes(list[0]).catch(() => new Uint8Array(0));
    if (!sniffImageType(bytes)) {
      toast(t.errImage, 'error');
      return;
    }
    setPicture({ name: list[0].name, bytes });
  };

  const missing = kind === 'text' ? (stampWords.trim() === '' ? t.stampNeedText : undefined) : picture ? undefined : t.stampNeedImage;

  const start = () =>
    run(
      async (progress) => {
        let image: Uint8Array;
        if (kind === 'text') {
          // 표준 PDF 글꼴은 한글을 못 그려서, 글자를 그림으로 바꿔 찍는다.
          image = await renderTextPng(stampWords.trim(), color).catch(() => {
            throw new UiError('errCanvas');
          });
        } else {
          if (!picture) throw new UiError('stampNeedImage');
          image = picture.bytes;
        }
        progress(0.15);
        const outputs = await eachFile(usable, 'stamped', progress, (e) =>
          stampImage(e.bytes, { image, anchor, opacity: opacity / 100, rotation, scale: scale / 100, pages: optionalPages(text, e) }),
        );
        return { outputs, note: skippedNote(t, files) };
      },
      usable.map((e) => e.name),
    );

  return (
    <div className="stack">
      <Inputs t={t} files={files} busy={busy}>
        <Field label={t.stampKind}>
          <Select
            value={kind}
            onChange={setKind}
            options={[
              { value: 'text', label: t.stampKindText },
              { value: 'image', label: t.stampKindImage },
            ]}
          />
        </Field>
        {kind === 'text' ? (
          <>
            <Field label={t.stampText}>
              <TextInput value={stampWords} onChange={setStampWords} placeholder={t.stampTextPlaceholder} />
            </Field>
            <Field label={t.stampColor}>
              <ColorInput value={color} onChange={setColor} />
            </Field>
          </>
        ) : (
          <div className="stack pt-wide">
            <DropZone accept=".png,.jpg,.jpeg,image/png,image/jpeg" multiple={false} onFiles={(list) => void pickPicture(list)} label={t.dropStampImage} hint={t.dropStampImageHint} compact />
            {picture && <span className="muted">{fill(t.stampImageChosen, { name: picture.name })}</span>}
          </div>
        )}
        <Field label={t.stampPosition}>
          <Select value={anchor} onChange={setAnchor} options={ANCHORS.map((value) => ({ value, label: anchorLabels[value] }))} />
        </Field>
        <Field label={t.stampRotation}>
          <NumberInput value={rotation} onChange={setRotation} min={-180} max={180} unit="°" />
        </Field>
        <Field label={fill(t.stampOpacity, { n: opacity })}>
          <Slider value={opacity} onChange={setOpacity} min={5} max={100} step={5} />
        </Field>
        <Field label={fill(t.stampScale, { n: scale })}>
          <Slider value={scale} onChange={setScale} min={5} max={100} step={5} />
        </Field>
        <Field label={t.rangeLabelOptional} hint={t.rangeHintOptional} error={rangeError}>
          <TextInput value={text} onChange={setText} placeholder={t.rangePlaceholder} invalid={!!rangeError} />
        </Field>
      </Inputs>
      <RunBar label={t.runStamp} disabled={busy || files.reading || usable.length === 0 || !!rangeError || !!missing} hint={usable.length > 0 ? missing : undefined} onRun={start} />
      <JobResult t={t} job={job} zipName="stamped.zip" />
    </div>
  );
}

/* ───── 글자 뽑기 ───── */

function TextPanel({ t }: { t: T }) {
  const files = useEntries('pdf', false, t);
  const { job, run, busy } = useJob(t, files.items);
  const [pages, setPages] = useState<string[]>([]);
  const [separators, setSeparators] = useState(true);
  const entry = files.usable[0] as Entry | undefined;

  const start = () => {
    if (!entry) return;
    void run(async (progress) => {
      // pdf.js 는 이 탭에서만 쓰므로 누를 때 불러온다.
      const { extractText } = await import('./extract');
      const result = await extractText(entry.bytes, (done, total) => progress(done / total));
      if (!result.hasText) throw new UiError('textImagesOnly');
      setPages(result.pages);
      return { outputs: [] };
    });
  };

  const done = job.status === 'done' && pages.length > 0;
  const combined = useMemo(() => pages.map((page, i) => (separators ? `${fill(t.textPageMark, { n: i + 1 })}\n${page}` : page)).join('\n\n'), [pages, separators, t]);
  const blank = pages.filter((p) => p === '').length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(combined);
      toast(t.textCopied, 'success');
    } catch {
      toast(t.textCopyFailed, 'error');
    }
  };

  return (
    <div className="stack">
      <Inputs t={t} files={files} busy={busy}>
        <Toggle checked={separators} onChange={setSeparators} label={t.textSeparators} />
      </Inputs>
      <RunBar label={t.runText} disabled={busy || files.reading || !entry} onRun={start} />
      <JobResult t={t} job={job} zipName="text.zip" />
      {done && entry && (
        <div className="card stack">
          <strong className="status-ok">{t.done}</strong>
          {blank > 0 && <span className="muted">{fill(t.textSomeEmpty, { n: blank })}</span>}
          <div className="row-center">
            <Button
              variant="primary"
              icon={<Download size={16} />}
              onClick={() => downloadBlob(new Blob([combined], { type: 'text/plain;charset=utf-8' }), `${baseName(entry.name)}.txt`)}
            >
              {t.download}
            </Button>
            <Button icon={<Copy size={16} />} onClick={() => void copy()}>
              {t.textCopy}
            </Button>
            <span className="muted">{`${baseName(entry.name)}.txt`}</span>
          </div>
          <Field label={t.textResult}>
            <textarea className="textarea pt-text" readOnly value={combined} rows={12} />
          </Field>
        </div>
      )}
    </div>
  );
}

/* ───── 화면 ───── */

export default function PdfToolsPage() {
  const t = useStrings(strings);
  const [tab, setTab] = useState<TabId>('merge');

  const tabs: { value: TabId; label: string; panel: ReactNode }[] = [
    { value: 'merge', label: t.tabMerge, panel: <MergePanel t={t} /> },
    { value: 'split', label: t.tabSplit, panel: <SplitPanel t={t} /> },
    { value: 'rotate', label: t.tabRotate, panel: <RotatePanel t={t} /> },
    { value: 'images', label: t.tabImages, panel: <ImagesPanel t={t} /> },
    { value: 'numbers', label: t.tabNumbers, panel: <NumbersPanel t={t} /> },
    { value: 'stamp', label: t.tabStamp, panel: <StampPanel t={t} /> },
    { value: 'text', label: t.tabText, panel: <TextPanel t={t} /> },
  ];

  return (
    <div className="page pt-page">
      <header className="page-head">
        <h1>{t.title}</h1>
        <p className="muted">{t.subtitle}</p>
      </header>
      <Tabs tabs={tabs.map(({ value, label }) => ({ value, label }))} value={tab} onChange={setTab} />
      {/* 탭을 옮겨도 올려 둔 파일이 남도록 모두 띄워 두고 감추기만 한다. */}
      {tabs.map(({ value, label, panel }) => (
        <section key={value} role="tabpanel" aria-label={label} hidden={value !== tab}>
          {panel}
        </section>
      ))}
    </div>
  );
}

import { useState } from 'react';
import { fill, useStrings } from '../i18n';
import { downloadBlob, safeFilename } from '../lib/files';
import { Button, Dialog, Field, Progress, Select, Slider, toast } from '../ui';
import { exportProject, type ExportOptions } from './exporter';
import { safePixelRatio } from './ops';
import { useEditor } from './store';
import { strings } from './strings';

type Scale = '0.5' | '1' | '2';

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useStrings(strings);
  const project = useEditor((s) => s.project)!;
  const pageIndex = useEditor((s) => s.pageIndex);
  const [format, setFormat] = useState<ExportOptions['format']>('png');
  const [scale, setScale] = useState<Scale>('1');
  const [quality, setQuality] = useState(90);
  const [range, setRange] = useState<'all' | 'current'>('all');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const many = project.pages.length > 1;
  const sizeAt = (s: number) => {
    const r = safePixelRatio(project.width, project.height, s);
    return { w: Math.round(project.width * r), h: Math.round(project.height * r) };
  };

  const run = async () => {
    const pageIndexes = many && range === 'all' ? project.pages.map((_, i) => i) : [pageIndex];
    setProgress({ done: 0, total: pageIndexes.length });
    try {
      const base = safeFilename(project.name, 'design');
      const { blob, filename } = await exportProject(project, base, { format, pixelRatio: Number(scale), quality: quality / 100, pageIndexes }, (done, total) => setProgress({ done, total }));
      downloadBlob(blob, filename);
      toast(fill(t.exportDone, { name: filename }), 'success');
      onClose();
    } catch (err) {
      console.error(err);
      toast(t.exportFailed, 'error');
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  return (
    <Dialog
      open={open}
      title={t.exportTitle}
      onClose={() => !busy && onClose()}
      closeLabel={t.close}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t.cancel}
          </Button>
          <Button variant="primary" onClick={run} disabled={busy}>
            {t.exportRun}
          </Button>
        </>
      }
    >
      <Field label={t.format}>
        <Select
          value={format}
          onChange={setFormat}
          options={[
            { value: 'png', label: t.formatPng },
            { value: 'jpeg', label: t.formatJpg },
            { value: 'pdf', label: t.formatPdf },
          ]}
        />
      </Field>
      <Field label={t.scale}>
        <Select
          value={scale}
          onChange={setScale}
          options={[
            { value: '0.5', label: fill(t.scaleHalf, sizeAt(0.5)) },
            { value: '1', label: fill(t.scale1, sizeAt(1)) },
            { value: '2', label: fill(t.scale2, sizeAt(2)) },
          ]}
        />
      </Field>
      {format === 'jpeg' && (
        <Field label={fill(t.quality, { n: quality })}>
          <Slider value={quality} min={40} max={100} onChange={setQuality} />
        </Field>
      )}
      {many && (
        <Field label={t.pages} hint={range === 'all' && format !== 'pdf' ? t.exportZipNote : undefined}>
          <Select
            value={range}
            onChange={setRange}
            options={[
              { value: 'all', label: fill(t.pagesAll, { n: project.pages.length }) },
              { value: 'current', label: t.pagesCurrent },
            ]}
          />
        </Field>
      )}
      {progress && (
        <div className="stack" aria-live="polite">
          <span className="muted">{fill(t.exporting, progress)}</span>
          <Progress value={progress.total ? progress.done / progress.total : 0} />
        </div>
      )}
    </Dialog>
  );
}

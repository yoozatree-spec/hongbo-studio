import { createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Layer, Stage } from 'react-konva';
import type Konva from 'konva';
import { PDFDocument } from 'pdf-lib';
import { blobToBytes, zipEntries, type ZipEntry } from '../lib/files';
import { loadAssetImage } from './assets';
import { ensureFontsForPages } from './fonts';
import { safePixelRatio } from './ops';
import { StaticPage } from './PageContent';
import { findPreset } from './presets';
import type { Page, Project } from './types';

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * 페이지 한 장을 화면 밖에서 그려 캔버스로 돌려준다.
 * 글꼴과 사진을 먼저 다 불러온 뒤에 그려서, 덜 불러온 상태로 찍히지 않게 한다.
 */
export async function renderPageToCanvas(project: Pick<Project, 'width' | 'height'>, page: Page, pixelRatio: number): Promise<HTMLCanvasElement> {
  await ensureFontsForPages([page]);
  await Promise.all(page.elements.filter((e) => e.type === 'image').map((e) => loadAssetImage(e.assetId).catch(() => null)));

  const host = document.createElement('div');
  const root = createRoot(host);
  const ref = createRef<Konva.Stage>();
  try {
    flushSync(() => {
      root.render(
        <Stage ref={ref} width={project.width} height={project.height}>
          <Layer listening={false}>
            <StaticPage page={page} width={project.width} height={project.height} />
          </Layer>
        </Stage>,
      );
    });
    // react-konva 가 노드를 다 붙일 때까지 기다린다. 못 붙으면 빈 그림을 내보내느니 실패로 알린다.
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      const stage = ref.current;
      ready = !!stage && !!stage.findOne('.bg') && stage.find('.el').length === page.elements.length;
      if (!ready) await nextFrame();
    }
    if (!ready || !ref.current) throw new Error('render timed out');
    ref.current.draw();
    return ref.current.toCanvas({ pixelRatio: safePixelRatio(project.width, project.height, pixelRatio) });
  } finally {
    root.unmount();
  }
}

export type ImageFormat = 'png' | 'jpeg';

function canvasToBlob(canvas: HTMLCanvasElement, format: ImageFormat, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))), `image/${format}`, quality);
  });
}

export async function pageToBlob(project: Project, page: Page, format: ImageFormat, pixelRatio: number, quality = 0.92): Promise<Blob> {
  return canvasToBlob(await renderPageToCanvas(project, page, pixelRatio), format, quality);
}

export async function pageThumbnail(project: Pick<Project, 'width' | 'height'>, page: Page, maxSide = 240): Promise<string> {
  const canvas = await renderPageToCanvas(project, page, maxSide / Math.max(project.width, project.height));
  return canvas.toDataURL('image/jpeg', 0.8);
}

export type ExportOptions = { format: ImageFormat | 'pdf'; pixelRatio: number; quality: number; pageIndexes: number[] };

const pad = (n: number, total: number) => String(n).padStart(Math.max(2, String(total).length), '0');

/** 고른 페이지를 파일 하나(이미지 한 장, ZIP, PDF)로 만든다. */
export async function exportProject(project: Project, baseName: string, options: ExportOptions, onProgress: (done: number, total: number) => void): Promise<{ blob: Blob; filename: string }> {
  const pages = options.pageIndexes.map((i) => project.pages[i]).filter(Boolean);
  if (pages.length === 0) throw new Error('no pages');
  const total = pages.length;
  onProgress(0, total);

  if (options.format === 'pdf') {
    const pdf = await PDFDocument.create();
    // 인쇄 규격은 실제 종이 크기로, 그 밖은 화면 기준(96dpi)으로 쪽 크기를 잡는다.
    const dpi = findPreset(project.presetId)?.dpi ?? 96;
    const w = (project.width * 72) / dpi;
    const h = (project.height * 72) / dpi;
    for (let i = 0; i < pages.length; i++) {
      const bytes = await blobToBytes(await pageToBlob(project, pages[i], 'jpeg', options.pixelRatio, 0.95));
      const image = await pdf.embedJpg(bytes);
      pdf.addPage([w, h]).drawImage(image, { x: 0, y: 0, width: w, height: h });
      onProgress(i + 1, total);
    }
    const out = await pdf.save();
    return { blob: new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), filename: `${baseName}.pdf` };
  }

  const ext = options.format === 'jpeg' ? 'jpg' : 'png';
  if (pages.length === 1) {
    const blob = await pageToBlob(project, pages[0], options.format, options.pixelRatio, options.quality);
    onProgress(1, 1);
    return { blob, filename: `${baseName}.${ext}` };
  }
  const entries: ZipEntry[] = [];
  for (let i = 0; i < pages.length; i++) {
    const blob = await pageToBlob(project, pages[i], options.format, options.pixelRatio, options.quality);
    entries.push({ name: `${baseName}-${pad(options.pageIndexes[i] + 1, project.pages.length)}.${ext}`, data: await blobToBytes(blob) });
    onProgress(i + 1, total);
  }
  return { blob: await zipEntries(entries), filename: `${baseName}.zip` };
}

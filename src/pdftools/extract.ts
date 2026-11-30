import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PdfOpenError } from './ops';

export type ExtractedText = {
  /** 쪽마다 한 덩어리. 글자가 없는 쪽은 빈 문자열. */
  pages: string[];
  /** 한 쪽이라도 글자가 있었는지. false 면 스캔본(이미지뿐)으로 본다. */
  hasText: boolean;
};

type PdfJs = typeof import('pdfjs-dist');
let pdfjsPromise: Promise<PdfJs> | null = null;

// pdf.js 는 덩치가 커서 이 기능을 처음 쓸 때만 불러온다.
function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    return pdfjs;
  });
  return pdfjsPromise;
}

function errorName(e: unknown): string {
  return typeof e === 'object' && e !== null && 'name' in e ? String((e as { name: unknown }).name) : '';
}

/** 브라우저 전용. 글자 층이 없는 PDF 는 빈 쪽들과 hasText=false 를 돌려준다 (OCR 은 하지 않는다). */
export async function extractText(bytes: Uint8Array, onProgress?: (done: number, total: number) => void): Promise<ExtractedText> {
  const pdfjs = await loadPdfJs();
  // pdf.js 가 버퍼를 작업자에게 넘기면서 원본을 비워 버리므로 사본을 준다.
  const task = pdfjs.getDocument({ data: bytes.slice() });
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (e) {
    throw new PdfOpenError(errorName(e) === 'PasswordException' ? 'encrypted' : 'invalid');
  }

  try {
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        text += item.str;
        if (item.hasEOL) text += '\n';
      }
      pages.push(text.replace(/[ \t]+\n/g, '\n').trim());
      page.cleanup();
      onProgress?.(n, doc.numPages);
    }
    return { pages, hasText: pages.some((p) => p.length > 0) };
  } finally {
    await task.destroy();
  }
}

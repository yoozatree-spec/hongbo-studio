import { zip } from 'fflate';

export function uid(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
}

/** 브라우저의 내려받기를 시작한다. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export type ZipEntry = { name: string; data: Uint8Array };

/** 이름이 겹치면 "이름 (2).확장자"처럼 번호를 붙여 서로 덮어쓰지 않게 한다. */
export function dedupeNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count === 1) return name;
    const dot = name.lastIndexOf('.');
    return dot > 0 ? `${name.slice(0, dot)} (${count})${name.slice(dot)}` : `${name} (${count})`;
  });
}

export function zipEntries(entries: ZipEntry[]): Promise<Blob> {
  const names = dedupeNames(entries.map((e) => e.name));
  const input: Record<string, Uint8Array> = {};
  entries.forEach((e, i) => {
    input[names[i]] = e.data;
  });
  return new Promise((resolve, reject) => {
    // 이미지·PDF는 이미 압축돼 있어 다시 압축해도 줄지 않는다. 속도를 위해 저장만 한다.
    zip(input, { level: 0 }, (err, data) => {
      if (err) reject(err);
      else resolve(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
    });
  });
}

export async function blobToBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 파일 이름으로 쓸 수 없는 글자를 뺀다. */
export function safeFilename(name: string, fallback = 'untitled'): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
  return cleaned || fallback;
}

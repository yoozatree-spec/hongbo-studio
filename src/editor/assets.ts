import { useEffect, useState } from 'react';
import { getAsset, saveAsset } from '../storage/db';

const cache = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement>>();

function decode(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // 캐시에 계속 들고 있을 이미지라 object URL 은 해제하지 않는다.
    img.src = URL.createObjectURL(blob);
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
  });
}

export function getCachedImage(assetId: string): HTMLImageElement | null {
  return cache.get(assetId) ?? null;
}

export function loadAssetImage(assetId: string): Promise<HTMLImageElement> {
  const hit = cache.get(assetId);
  if (hit) return Promise.resolve(hit);
  let job = pending.get(assetId);
  if (!job) {
    job = (async () => {
      const asset = await getAsset(assetId);
      if (!asset) throw new Error(`asset ${assetId} is missing`);
      const img = await decode(asset.blob);
      cache.set(assetId, img);
      return img;
    })();
    job.catch(() => undefined).finally(() => pending.delete(assetId));
    pending.set(assetId, job);
  }
  return job;
}

/** 사진 파일을 저장소에 넣고 바로 쓸 수 있게 캐시에 올린다. */
export async function addImageFile(file: Blob): Promise<{ assetId: string; width: number; height: number }> {
  const img = await decode(file);
  const assetId = await saveAsset({ blob: file, mime: file.type, width: img.naturalWidth, height: img.naturalHeight });
  cache.set(assetId, img);
  return { assetId, width: img.naturalWidth, height: img.naturalHeight };
}

/** 불러오는 중이면 null, 못 찾으면 'missing'. */
export function useAssetImage(assetId: string): HTMLImageElement | null | 'missing' {
  const [state, setState] = useState<HTMLImageElement | null | 'missing'>(() => cache.get(assetId) ?? null);
  useEffect(() => {
    let alive = true;
    setState(cache.get(assetId) ?? null);
    loadAssetImage(assetId).then(
      (img) => alive && setState(img),
      () => alive && setState('missing'),
    );
    return () => {
      alive = false;
    };
  }, [assetId]);
  return state;
}

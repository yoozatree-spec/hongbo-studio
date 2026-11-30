// 프로젝트와 사진 원본을 브라우저 IndexedDB 에 둔다. 서버로 보내는 것은 없다.
import { del, get, keys, set } from 'idb-keyval';
import type { Project } from '../editor/types';
import { uid } from '../lib/files';

export type ProjectSummary = { id: string; name: string; width: number; height: number; pageCount: number; updatedAt: number; thumb?: string };
export type StoredAsset = { blob: Blob; mime: string; width: number; height: number };

const INDEX = 'index';
const projectKey = (id: string) => `project:${id}`;
const assetKey = (id: string) => `asset:${id}`;

export async function listProjects(): Promise<ProjectSummary[]> {
  const list = (await get<ProjectSummary[]>(INDEX)) ?? [];
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(project: Project, thumb?: string): Promise<void> {
  await set(projectKey(project.id), project);
  const list = (await get<ProjectSummary[]>(INDEX)) ?? [];
  const prev = list.find((p) => p.id === project.id);
  const summary: ProjectSummary = {
    id: project.id,
    name: project.name,
    width: project.width,
    height: project.height,
    pageCount: project.pages.length,
    updatedAt: project.updatedAt,
    thumb: thumb ?? prev?.thumb,
  };
  await set(INDEX, [summary, ...list.filter((p) => p.id !== project.id)]);
}

export function loadProject(id: string): Promise<Project | undefined> {
  return get<Project>(projectKey(id));
}

export async function deleteProject(id: string): Promise<void> {
  await del(projectKey(id));
  const list = (await get<ProjectSummary[]>(INDEX)) ?? [];
  await set(INDEX, list.filter((p) => p.id !== id));
}

export async function saveAsset(asset: StoredAsset, id: string = uid()): Promise<string> {
  await set(assetKey(id), asset);
  return id;
}

export function getAsset(id: string): Promise<StoredAsset | undefined> {
  return get<StoredAsset>(assetKey(id));
}

export function assetIdsOf(project: Project): string[] {
  const ids = new Set<string>();
  for (const page of project.pages) for (const el of page.elements) if (el.type === 'image') ids.add(el.assetId);
  return [...ids];
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob();
}

type AssetFile = { dataUrl: string; mime: string; width: number; height: number };
export type ProjectFile = { format: 'hongbo-project'; version: 1; project: Project; assets: Record<string, AssetFile> };
export type BackupFile = { format: 'hongbo-backup'; version: 1; exportedAt: number; projects: ProjectFile[] };

/** 프로젝트를 사진까지 넣은 파일 하나로 만든다. 다른 PC 로 옮기거나 보관할 때 쓴다. */
export async function exportProjectFile(project: Project): Promise<ProjectFile> {
  const assets: Record<string, AssetFile> = {};
  for (const id of assetIdsOf(project)) {
    const asset = await getAsset(id);
    if (asset) assets[id] = { dataUrl: await blobToDataUrl(asset.blob), mime: asset.mime, width: asset.width, height: asset.height };
  }
  return { format: 'hongbo-project', version: 1, project, assets };
}

export function isProjectFile(value: unknown): value is ProjectFile {
  const v = value as Partial<ProjectFile> | null;
  return !!v && v.format === 'hongbo-project' && v.version === 1 && !!v.project && Array.isArray(v.project.pages) && typeof v.assets === 'object';
}

export function isBackupFile(value: unknown): value is BackupFile {
  const v = value as Partial<BackupFile> | null;
  return !!v && v.format === 'hongbo-backup' && v.version === 1 && Array.isArray(v.projects);
}

/** 파일에서 가져온 프로젝트는 새 id 를 받아, 같은 이름의 기존 작업을 덮어쓰지 않는다. */
export async function importProjectFile(file: ProjectFile): Promise<Project> {
  const idMap = new Map<string, string>();
  for (const [oldId, asset] of Object.entries(file.assets)) {
    const blob = await dataUrlToBlob(asset.dataUrl);
    idMap.set(oldId, await saveAsset({ blob, mime: asset.mime, width: asset.width, height: asset.height }));
  }
  const project: Project = {
    ...file.project,
    id: uid(),
    updatedAt: Date.now(),
    pages: file.project.pages.map((page) => ({
      ...page,
      elements: page.elements.map((el) => (el.type === 'image' ? { ...el, assetId: idMap.get(el.assetId) ?? el.assetId } : el)),
    })),
  };
  await saveProject(project);
  return project;
}

export async function exportBackup(): Promise<BackupFile> {
  const projects: ProjectFile[] = [];
  for (const summary of await listProjects()) {
    const project = await loadProject(summary.id);
    if (project) projects.push(await exportProjectFile(project));
  }
  return { format: 'hongbo-backup', version: 1, exportedAt: Date.now(), projects };
}

export async function importBackup(backup: BackupFile): Promise<number> {
  let count = 0;
  for (const file of backup.projects) {
    if (!isProjectFile(file)) continue;
    await importProjectFile(file);
    count += 1;
  }
  return count;
}

/** 어떤 프로젝트도 쓰지 않는 사진을 지운다. 지운 개수를 돌려준다. */
export async function removeUnusedAssets(): Promise<number> {
  const used = new Set<string>();
  for (const summary of await listProjects()) {
    const project = await loadProject(summary.id);
    if (project) assetIdsOf(project).forEach((id) => used.add(id));
  }
  let removed = 0;
  for (const key of await keys()) {
    if (typeof key === 'string' && key.startsWith('asset:') && !used.has(key.slice(6))) {
      await del(key);
      removed += 1;
    }
  }
  return removed;
}

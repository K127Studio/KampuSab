import { SESSION_DAYS } from "./session";
import { BASE_PATH } from "./site";

/**
 * The videos chosen by the visitor, by project. This browser keeps a copy of the latest ones, so that
 * they can be saved again after a reload without asking for the file. Nothing is uploaded.
 */
interface Kept {
  project: string;
  file: File;
  at: number;
}
const KEPT = 5;
const chosen = new Map<string, File>();

function finished<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

let opening: Promise<IDBDatabase> | undefined;
async function videos(mode: IDBTransactionMode) {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("kampusab", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("videos", { keyPath: "project" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return (await opening).transaction("videos", mode).objectStore("videos");
}

/** The copy is a convenience: with no room for it, the page asks for the file again after a reload. */
export async function rememberVideo(project: string, file: File) {
  chosen.set(project, file);
  try {
    const oldest = Date.now() - SESSION_DAYS * 24 * 60 * 60 * 1000;
    const others: Kept[] = (await finished((await videos("readonly")).getAll())).filter((v) => v.project !== project);
    const old = others.sort((a, b) => b.at - a.at).filter((v, i) => i >= KEPT - 1 || v.at < oldest);
    for (const { project } of old) await finished((await videos("readwrite")).delete(project));
    await finished((await videos("readwrite")).put({ project, file, at: Date.now() } satisfies Kept));
  } catch (error) {
    console.warn("This browser cannot keep a copy of the video", error);
  }
}

export async function findVideo(project: string): Promise<File | undefined> {
  const known = chosen.get(project);
  if (known) return known;
  try {
    const kept: Kept | undefined = await finished((await videos("readonly")).get(project));
    return kept?.file;
  } catch {
    return undefined;
  }
}

/** Forgets the original, when it was moved or changed; the copy, if there is one, is still good. */
export const forgetOriginal = (project: string) => void chosen.delete(project);

export async function forgetVideo(project: string) {
  chosen.delete(project);
  await videos("readwrite").then((all) => finished(all.delete(project))).catch(() => undefined);
}

/** The font of the Khmer track: the server sends only the ones that are not among the public files. */
export async function khmerFont({ name, data }: { name: string; data?: Uint8Array }): Promise<Uint8Array> {
  if (data) return data;
  const response = await fetch(`${BASE_PATH}/fonts/${name}`);
  if (!response.ok) throw new Error("badFont");
  return new Uint8Array(await response.arrayBuffer());
}

/** Saves a file among the visitor's downloads. */
export function download(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  // The browser may still be copying a large video.
  setTimeout(() => URL.revokeObjectURL(link.href), 30 * 60 * 1000);
}

/** The visitor moved, changed or unplugged the file after choosing it. */
export const isUnreadable = (error: unknown) =>
  error instanceof DOMException && ["NotReadableError", "NotFoundError"].includes(error.name);

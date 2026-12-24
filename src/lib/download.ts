import { type DownloadState, fileName, YOUTUBE_PATH } from "./youtube";

const PAUSE = 2000;
/** The page tells the server it is still there, also while the file arrives. */
const PULSE = 20_000;

export type Progress = { phase: "checking" | "downloading" | "preparing" | "receiving"; done?: number };

const post = (action: string, body: object = {}, signal?: AbortSignal) =>
  fetch(`${YOUTUBE_PATH}/${action}`, { method: "POST", body: JSON.stringify(body), signal });

async function read<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "youtubeFailed");
  return data;
}

/** Stops the download on the server. It also works while the page is closing. */
export const cancelDownload = () => void navigator.sendBeacon(`${YOUTUBE_PATH}/cancel`);

/** A YouTube video as a file, as if the visitor had chosen it from the device. */
export async function downloadVideo(id: string, signal: AbortSignal, onProgress: (progress: Progress) => void): Promise<File> {
  onProgress({ phase: "checking" });
  await read(await post("start", { id }, signal));
  const status = async () => read<DownloadState>(await fetch(`${YOUTUBE_PATH}/status`, { signal }));

  let state = await status();
  for (; state.phase !== "ready"; state = await status()) {
    if (state.phase === "failed") throw new Error(state.error ?? "youtubeFailed");
    onProgress({ phase: state.phase, done: state.done });
    await new Promise((resolve) => setTimeout(resolve, PAUSE));
  }

  const pulse = setInterval(() => void status().catch(() => undefined), PULSE);
  try {
    onProgress({ phase: "receiving", done: 0 });
    const response = await fetch(`${YOUTUBE_PATH}/file`, { signal });
    if (!response.ok || !response.body) throw new Error("youtubeFailed");
    const size = state.size ?? 0;
    let received = 0, shown = 0;
    const counted = response.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        controller.enqueue(chunk);
        // Thousands of pieces arrive: the page needs only a few of the steps.
        if (size && received / size - shown < 0.01) return;
        shown = received / size;
        onProgress({ phase: "receiving", done: size ? shown : undefined });
      },
    }));
    // The browser may keep a large blob on disk, which an array of pieces never is.
    const blob = await new Response(counted).blob();
    if (size && blob.size !== size) throw new Error("youtubeFailed");
    return new File([blob], fileName(state.title ?? ""), { type: "video/x-matroska" });
  } finally {
    clearInterval(pulse);
  }
}

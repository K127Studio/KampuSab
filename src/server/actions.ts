"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { MAX_SUBTITLES } from "@/lib/site";
import { currentConnection, forgetConnection, saveConnection } from "./connection";
import { ask } from "./projects";
import { currentOwner } from "./session";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Production builds hide thrown messages from the client, so errors travel as data. */
async function attempt<T>(task: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await task() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function connectKey(text: string): Promise<Result<void>> {
  return attempt(async () => {
    const key = String(text).trim();
    await saveConnection({ key, models: await ask(await currentOwner(), "usableModels", key) });
    refresh();
  });
}
export async function chooseModel(model?: string): Promise<Result<void>> {
  return attempt(async () => {
    const connection = await currentConnection();
    if (!connection) throw new Error("noKey");
    const preferred = connection.models.find((m) => m === model);
    await saveConnection({ ...connection, preferred });
  });
}
export async function disconnectKey(): Promise<Result<void>> {
  return attempt(async () => {
    await forgetConnection();
    refresh();
  });
}

/** What the browser has read in the visitor's video. The video itself is never sent. */
const NewVideo = z.object({
  name: z.string().min(1).max(255).regex(/^[^\\/]+$/),
  size: z.number().int().positive(),
  track: z.number().int().nonnegative(),
  language: z.string().max(35).optional(),
  subtitles: z.string().max(MAX_SUBTITLES),
  glossary: z.record(z.string().max(200), z.string().max(200)),
  autoExport: z.boolean(),
});
export type NewVideo = z.infer<typeof NewVideo>;

export async function createProject(video: NewVideo) {
  return attempt(async () => {
    const { data } = NewVideo.safeParse(video);
    if (!data) throw new Error("badVideo");
    return ask(await currentOwner(), "createProject", await currentConnection(), data);
  });
}
export async function resumeProject(id: string) {
  return attempt(async () => ask(await currentOwner(), "resumeProject", id, await currentConnection()));
}
export async function stopProject(id: string) {
  return attempt(async () => ask(await currentOwner(), "stopProject", id));
}
export async function saveLine(id: string, line: number, text: string) {
  return attempt(async () => ask(await currentOwner(), "saveLine", id, line, text));
}
/** The Khmer track, for the browser to put into the video. */
export async function khmerTrack(id: string) {
  return attempt(async () => ask(await currentOwner(), "khmerTrack", id));
}
export async function recordExport(id: string) {
  return attempt(async () => ask(await currentOwner(), "recordExport", id));
}
export async function deleteProject(id: string) {
  return attempt(async () => ask(await currentOwner(), "deleteProject", id));
}

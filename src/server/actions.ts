"use server";

import { access, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { chooseTrack, probe, type SubtitleTrack } from "@/core/media";
import * as projects from "./projects";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Production builds hide thrown messages from the client, so errors travel as data. */
async function attempt<T>(task: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await task() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export interface FolderView {
  dir: string;
  parent?: string;
  drives: string[];
  folders: string[];
  videos: { name: string; size: number }[];
}

async function listDrives(): Promise<string[]> {
  if (process.platform !== "win32") return ["/"];
  const letters = "CDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((l) => `${l}:\\`);
  const found = await Promise.all(letters.map((d) => access(d).then(() => true, () => false)));
  return letters.filter((_, i) => found[i]);
}

export async function browse(target?: string): Promise<Result<FolderView>> {
  return attempt(async () => {
    const dir = path.resolve(target || homedir());
    const entries = await readdir(dir, { withFileTypes: true });
    const isVisible = (name: string) => !/^[.$]/.test(name);
    const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
    const names = entries
      .filter((e) => e.isFile() && isVisible(e.name) && /\.mkv$/i.test(e.name))
      .map((e) => e.name)
      .sort(byName);
    const parent = path.dirname(dir);
    return {
      dir,
      parent: parent === dir ? undefined : parent,
      drives: await listDrives(),
      folders: entries
        .filter((e) => e.isDirectory() && isVisible(e.name))
        .map((e) => e.name)
        .sort(byName),
      videos: await Promise.all(
        names.map(async (name) => ({ name, size: (await stat(path.join(dir, name))).size })),
      ),
    };
  });
}

export interface VideoView {
  input: string;
  tracks: SubtitleTrack[];
  suggested: number;
}

export async function inspectVideo(file: string): Promise<Result<VideoView>> {
  return attempt(async () => {
    // Paths copied from Explorer come wrapped in quotes.
    const input = path.resolve(file.trim().replace(/^"(.*)"$/, "$1"));
    if (!/\.mkv$/i.test(input)) throw new Error("notMkv");
    if (!(await stat(input).catch(() => undefined))?.isFile()) {
      throw new Error("notFound");
    }
    const { subtitles } = await probe(input);
    if (!subtitles.length) throw new Error("noTracks");
    if (!subtitles.some((t) => t.isText)) throw new Error("imageOnly");
    return { input, tracks: subtitles, suggested: chooseTrack(subtitles).index };
  });
}

export async function createProject(
  input: string, track: number, glossary: Record<string, string>, autoExport: boolean,
) {
  return attempt(() => projects.createProject(input, track, glossary, autoExport));
}
export async function resumeProject(id: string) {
  return attempt(() => projects.startTranslation(id));
}
export async function stopProject(id: string) {
  return attempt(() => projects.stopTranslation(id));
}
export async function saveLine(id: string, line: number, text: string) {
  return attempt(() => projects.saveLine(id, line, text));
}
export async function exportProject(id: string) {
  return attempt(() => projects.exportProject(id));
}
export async function deleteProject(id: string) {
  return attempt(() => projects.deleteProject(id));
}

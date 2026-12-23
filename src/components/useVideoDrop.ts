"use client";

import { useEffect, useEffectEvent, useState } from "react";

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/**
 * Takes a video dropped anywhere on the page: next to the card the browser would open the file, and leave.
 * Of several files it prefers an MKV. Returns whether files are being dragged over the page.
 */
export function useVideoDrop(isEnabled: boolean, onDrop: (file: File) => void): boolean {
  const [isOver, setIsOver] = useState(false);

  const over = useEffectEvent((event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = isEnabled ? "copy" : "none";
    setIsOver(isEnabled);
  });
  const leave = useEffectEvent((event: DragEvent) => {
    // Between two elements of the page there is always a next one; out of the window there is none.
    if (!event.relatedTarget) setIsOver(false);
  });
  const drop = useEffectEvent((event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setIsOver(false);
    const files = [...event.dataTransfer!.files];
    const file = files.find((f) => isMkv(f)) ?? files[0];
    if (isEnabled && file) onDrop(file);
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    window.addEventListener("dragover", (e) => over(e), { signal });
    window.addEventListener("dragleave", (e) => leave(e), { signal });
    window.addEventListener("drop", (e) => drop(e), { signal });
    return () => controller.abort();
  }, []);

  return isOver;
}

export const isMkv = (file: File) => /\.mkv$/i.test(file.name);

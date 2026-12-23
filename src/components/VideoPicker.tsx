"use client";

import { type ComponentProps, useRef } from "react";
import { Button } from "@dem-ui/core";

/** Asks the visitor's device for an MKV. The file is not uploaded. */
export function VideoPicker({ onPick, ...button }: { onPick: (file: File) => void } & ComponentProps<typeof Button>) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button {...button} onClick={() => input.current?.click()} />
      <input ref={input} type="file" accept=".mkv,video/x-matroska" hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // So that the same file can be chosen again.
          if (file) onPick(file);
        }} />
    </>
  );
}

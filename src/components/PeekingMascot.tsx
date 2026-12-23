"use client";

import { useEffect, useRef } from "react";
import { Box } from "@dem-ui/core";
import { Mascot } from "./Mascot";

/** Where the eyes were in peek.webp; peek-face.webp is the same picture without them. */
const EYES = [{ x: 162, y: 252, r: 15.4 }, { x: 288.5, y: 261.5, r: 15 }];
const REACH = { x: 9, up: 4, down: 6 };
/** At this distance, in pixels, the eyes are turned as far as they go. */
const FAR = 220;

/** The mascot behind the button. Its eyes follow the pointer, or the file being dragged, and open wide for a file. */
export function PeekingMascot({ isExcited = false }: { isExcited?: boolean }) {
  const eyes = useRef<SVGGElement>(null);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const controller = new AbortController();
    const { signal } = controller;
    const look = ({ clientX, clientY }: MouseEvent) => {
      const face = eyes.current?.ownerSVGElement?.getBoundingClientRect();
      if (!face) return;
      const dx = clientX - (face.left + face.width / 2);
      const dy = clientY - (face.top + face.height * 0.87);
      const turn = Math.min(1, Math.hypot(dx, dy) / FAR);
      const angle = Math.atan2(dy, dx);
      const x = Math.cos(angle) * turn * REACH.x;
      const y = Math.sin(angle) * turn * (dy < 0 ? REACH.up : REACH.down);
      eyes.current!.style.transform = `translate(${x}px, ${y}px)`;
    };
    // While a file is dragged there are no pointer events, only drag ones.
    window.addEventListener("pointermove", look, { signal, passive: true });
    window.addEventListener("dragover", look, { signal, passive: true });
    return () => controller.abort();
  }, []);

  return (
    <Box className="relative w-fit">
      <Mascot pose="peek-face" className="h-28 w-auto" />
      <svg aria-hidden viewBox="0 0 420 296" className="pointer-events-none absolute inset-0 size-full">
        <g ref={eyes} fill="#4f2916" className="transition-transform duration-150 ease-out">
          {EYES.map(({ x, y, r }) => (
            <g key={x} className={`ks-eye transition-transform duration-200 ${isExcited ? "scale-125" : ""}`}>
              <circle cx={x} cy={y} r={r} className="ks-eye ks-blink" />
            </g>
          ))}
        </g>
      </svg>
    </Box>
  );
}

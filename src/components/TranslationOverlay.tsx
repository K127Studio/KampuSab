"use client";

import { useEffect, useState } from "react";
import {
  Badge, Box, Button, Heading, Modal, ModalBody, ModalFooter, ModalHeader, Paragraph, Progress,
} from "@dem-ui/core";
import { useI18n } from "@/i18n/client";
import type { ProjectView } from "@/lib/project";
import { Mascot, type MascotPose } from "./Mascot";
import { StopButton } from "./StopButton";

/** One scene per phrase in `overlay.phrases`, in the same order; extra phrases start over. */
const SCENES: { pose: MascotPose; move: string }[] = [
  { pose: "work", move: "ks-type" },
  { pose: "wave", move: "ks-sway" },
  { pose: "talk", move: "ks-bob" },
  { pose: "pink", move: "ks-dance" },
  { pose: "sleep", move: "ks-breathe" },
  { pose: "sky", move: "ks-walk" },
  { pose: "oops", move: "ks-shake" },
  { pose: "grape", move: "ks-spin" },
  { pose: "happy", move: "ks-jump" },
  { pose: "flip", move: "ks-dance" },
];
const SCENE_SECONDS = 7;
const HEARTS = ["💚", "💛", "🧡"];

interface TranslationOverlayProps {
  project: ProjectView;
  done: number;
  isOpen: boolean;
  onHide: () => void;
}

export function TranslationOverlay({ project, done, isOpen, onHide }: TranslationOverlayProps) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  const [pats, setPats] = useState(0);
  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const total = project.lines.length;
  const isSaving = done === total;
  const run = project.run;
  const isRechecking = run?.isRechecking ?? false;
  const elapsed = run ? Math.max(0, (now - Date.parse(run.startedAt)) / 1000) : 0;
  const finished = done - (run?.done ?? 0);
  const minutesLeft = finished > 0 ? Math.ceil(((elapsed / finished) * (total - done)) / 60) : undefined;
  const step = Math.floor(elapsed / SCENE_SECONDS);
  const scene = SCENES[step % SCENES.length];

  return (
    <Modal isOpen={isOpen} onClose={onHide} size="lg" closeOnBackdrop={false}>
      <ModalHeader>{t.overlay.title}</ModalHeader>
      {/* It scrolls when a small phone has no room for all of it; the dances may only leave by the sides. */}
      <ModalBody className="grid grid-cols-1 content-center-safe justify-items-center gap-4 overflow-x-hidden text-center sm:gap-5">
        <Badge variant="warning" ping>{t.overlay.usual}</Badge>
        <Box className="relative">
          <Button variant="ghost" onClick={() => setPats((n) => n + 1)} aria-label={t.overlay.pat}
            className="h-auto border-transparent p-0 hover:border-transparent hover:bg-transparent">
            {/* The key restarts the jump on every pat. */}
            <Box as="span" key={pats} className={`block ${pats ? "ks-pat" : ""}`}>
              <Box as="span" key={step} className={`grid justify-items-center ${scene.move}`}>
                {/* Every pose stays loaded, so changing scene never shows a gap. */}
                {SCENES.map(({ pose }, i) => (
                  <Box as="span" key={i} className={`col-start-1 row-start-1 ${pose === scene.pose ? "" : "invisible"}`}>
                    <Mascot pose={pose} isPreloaded className="h-[clamp(7rem,25svh,14rem)] w-auto sm:h-56" />
                  </Box>
                ))}
              </Box>
            </Box>
          </Button>
          {pats > 0 && HEARTS.map((heart, i) => (
            <Box as="span" key={`${pats}-${heart}`} aria-hidden className="ks-heart"
              style={{ left: `${25 + i * 25}%`, animationDelay: `${i * 90}ms` }}>
              {heart}
            </Box>
          ))}
        </Box>
        {/* Every text sits unseen in the same cell, so the longest one sets the height and nothing moves when it changes. */}
        <Box className="grid items-center">
          {[...t.overlay.phrases, t.overlay.rechecking, t.overlay.saving].map((text) => (
            <Heading level={2} size="xl" key={text} aria-hidden className="invisible col-start-1 row-start-1 text-balance">{text}</Heading>
          ))}
          <Heading level={2} size="xl" key={step} className="ks-phrase col-start-1 row-start-1 text-balance">
            {isRechecking ? t.overlay.rechecking : isSaving ? t.overlay.saving : t.overlay.phrases[step % t.overlay.phrases.length]}
          </Heading>
        </Box>
        <Progress className="w-full" label={t.overlay.lines(done, total)} value={done} max={total} showValue />
        <Box className="grid">
          <Paragraph size="sm" aria-hidden className="invisible col-start-1 row-start-1">{t.overlay.warming} · {t.overlay.pats(99)}</Paragraph>
          <Paragraph size="sm" isMuted className="col-start-1 row-start-1">
            {isSaving ? t.overlay.almost : minutesLeft === undefined ? t.overlay.warming : t.overlay.left(minutesLeft)}
            {pats > 0 && ` · ${t.overlay.pats(pats)}`}
          </Paragraph>
        </Box>
      </ModalBody>
      <ModalFooter>
        <Box className="flex w-full justify-center gap-4">
          <StopButton id={project.id} className="max-sm:flex-1" />
          <Button variant="primary" onClick={onHide} className="max-sm:flex-1">{t.overlay.hide}</Button>
        </Box>
      </ModalFooter>
    </Modal>
  );
}

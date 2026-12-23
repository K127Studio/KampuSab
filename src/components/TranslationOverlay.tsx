"use client";

import { useEffect, useState } from "react";
import {
  Badge, Box, Button, Heading, Modal, ModalBody, ModalFooter, Paragraph, Progress, Small,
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
    <Modal isOpen={isOpen} onClose={onHide} size="lg" closeOnBackdrop={false} aria-label={t.overlay.title}>
      <ModalBody className="flex flex-col items-center gap-5 overflow-hidden text-center">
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
                    <Mascot pose={pose} isPreloaded className="h-56 w-auto" />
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
        <Box className="flex min-h-20 items-center">
          <Heading level={2} size="xl" key={step} className="ks-phrase text-balance">
            {isRechecking ? t.overlay.rechecking : isSaving ? t.overlay.saving : t.overlay.phrases[step % t.overlay.phrases.length]}
          </Heading>
        </Box>
        <Progress className="w-full" label={t.overlay.lines(done, total)} value={done} max={total} showValue />
        <Paragraph size="sm" isMuted>
          {isSaving ? t.overlay.almost : minutesLeft === undefined ? t.overlay.warming : t.overlay.left(minutesLeft)}
          {pats > 0 && ` · ${t.overlay.pats(pats)}`}
        </Paragraph>
      </ModalBody>
      <ModalFooter>
        <Box className="flex w-full flex-col items-center gap-3 text-center">
          <Small isMuted>{t.overlay.background}</Small>
          <Box className="flex flex-wrap justify-center gap-3">
            <StopButton id={project.id} />
            <Button variant="outline" onClick={onHide}>{t.overlay.hide}</Button>
          </Box>
        </Box>
      </ModalFooter>
    </Modal>
  );
}

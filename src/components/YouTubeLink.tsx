"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Button, Checkbox, Form, Input, Paragraph, Progress as ProgressBar } from "@dem-ui/core";
import { Link2, X } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { cancelDownload, downloadVideo, type Progress } from "@/lib/download";
import { videoId } from "@/lib/youtube";
import { PANEL } from "./StepCard";

/** Takes a video from YouTube instead of the device. `onBusy`: a download has begun or ended. */
export function YouTubeLink({ isDisabled, onBusy, onVideo, onError }: {
  isDisabled: boolean; onBusy: (isBusy: boolean) => void; onVideo: (file: File) => void; onError: (error: string) => void;
}) {
  const { t } = useI18n();
  const [link, setLink] = useState("");
  const [isAllowed, setIsAllowed] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const running = useRef<AbortController>(undefined);

  // Nobody would receive the video of a page that was left.
  useEffect(() => {
    const stop = () => {
      if (!running.current) return;
      running.current.abort();
      running.current = undefined;
      cancelDownload();
    };
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, []);

  async function start() {
    const id = videoId(link);
    if (!id) return onError("youtubeLink");
    const controller = running.current = new AbortController();
    onBusy(true);
    let steps = 0;
    try {
      const file = await downloadVideo(id, controller.signal, (now) => {
        steps++;
        if (running.current === controller) setProgress(now);
      });
      cancelDownload(); // The server can delete its copy.
      setLink("");
      onVideo(file);
    } catch (error) {
      if (controller.signal.aborted) return;
      // With one step only, the start was refused: another tab may be downloading, and must go on.
      if (steps > 1) cancelDownload();
      const code = error instanceof Error ? error.message : "";
      onError(/^(youtube\w+|noSession)$/.test(code) ? code : "youtubeFailed");
    } finally {
      if (running.current === controller) {
        running.current = undefined;
        setProgress(undefined);
        onBusy(false);
      }
    }
  }
  function cancel() {
    running.current?.abort();
    running.current = undefined;
    cancelDownload();
    setProgress(undefined);
    onBusy(false);
  }

  if (progress) {
    const { phase, done } = progress;
    return (
      <Box className={`${PANEL} flex flex-col gap-4`} role="status">
        <Paragraph className="font-bold">{t.youtube[phase]}</Paragraph>
        <ProgressBar label={t.youtube.progress} value={Math.round((done ?? 0) * 100)} max={100} showValue={done !== undefined} />
        <Box className="flex flex-wrap items-center justify-between gap-3">
          <Paragraph size="sm" isMuted>{t.youtube.stay}</Paragraph>
          <Button size="sm" variant="outline" icon={<X />} onClick={cancel}>{t.youtube.cancel}</Button>
        </Box>
      </Box>
    );
  }
  return (
    <Box className={PANEL}>
      <Form onSubmit={(e) => { e.preventDefault(); void start(); }}>
        <Box className="flex flex-col gap-4">
          <Box className="flex flex-col gap-3 md:flex-row md:items-end">
            <Box className="min-w-0 flex-1">
              <Input label={t.youtube.label} type="url" inputMode="url" autoComplete="off" placeholder="https://youtu.be/..."
                value={link} onChange={setLink} disabled={isDisabled} />
            </Box>
            <Button type="submit" icon={<Link2 />} disabled={isDisabled || !link.trim() || !isAllowed}>{t.youtube.use}</Button>
          </Box>
          <Checkbox label={t.youtube.allowed} checked={isAllowed} onChange={setIsAllowed} disabled={isDisabled} />
          <Paragraph size="sm" isMuted>{t.youtube.hint}</Paragraph>
        </Box>
      </Form>
    </Box>
  );
}

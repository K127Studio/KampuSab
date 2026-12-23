"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge, Box, Button, Code, Form, FormErrorDialog, Heading, Input, Paragraph, RadioGroup, SavingOverlay, Textarea,
  ToggleRow,
} from "@dem-ui/core";
import { FileVideo, Languages, LockKeyhole } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { errorText, languageName } from "@/i18n/messages";
import { parseGlossary } from "@/lib/project";
import { createProject, inspectVideo, type VideoView } from "@/server/actions";
import { FileBrowser } from "./FileBrowser";
import { Mascot } from "./Mascot";
import { PANEL, StepCard } from "./StepCard";

const SUBTITLES_STEP = "subtitles-step";

/** The steps after choosing how to translate. `isLocked`: nothing can translate yet. */
export function NewProject({ isLocked }: { isLocked: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [file, setFile] = useState("");
  const [video, setVideo] = useState<VideoView>();
  const [track, setTrack] = useState("");
  const [glossary, setGlossary] = useState("");
  const [wantsReview, setWantsReview] = useState(false);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  // The next step appears below the fold.
  useEffect(() => {
    if (!video) return;
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(SUBTITLES_STEP)?.scrollIntoView({ behavior: isCalm ? "auto" : "smooth" });
  }, [video]);

  function choose(path: string) {
    setFile(path);
    setVideo(undefined);
  }
  async function inspect(path: string) {
    setBusy(t.create.reading);
    const result = await inspectVideo(path);
    setBusy(undefined);
    if (!result.ok) return setError(result.error);
    setVideo(result.data);
    setTrack(String(result.data.suggested));
  }
  async function start() {
    if (!video) return;
    setBusy(t.create.extracting);
    const result = await createProject(video.input, Number(track), parseGlossary(glossary), !wantsReview);
    if (result.ok) return router.push(`/projects/${result.data}`);
    setBusy(undefined);
    setError(result.error);
    router.refresh();
  }

  const [, second, third, fourth] = t.create.numbers;
  return (
    <>
      <StepCard number={second} tint="mint" title={t.create.video} subtitle={t.create.videoHint}>
        <Box className={`${PANEL} flex flex-col gap-6 border-dashed`}>
          <Box className="flex flex-col items-center gap-4 text-center">
            <Box className={isLocked || video ? undefined : "-mb-5"}>
              <Mascot pose={isLocked ? "sleep" : video ? "happy" : "peek"} className="h-28 w-auto" />
            </Box>
            {isLocked && (
              <Paragraph className="flex items-center gap-2 font-bold">
                <LockKeyhole aria-hidden className="size-5 shrink-0" /> {t.create.locked}
              </Paragraph>
            )}
            {video && (
              <Box className="max-w-full">
                <Paragraph size="sm" isMuted>{t.create.chosen}</Paragraph>
                <Paragraph className="flex items-center justify-center gap-2 font-bold break-all">
                  <FileVideo aria-hidden className="size-5 shrink-0" /> {video.input.split(/[\\/]/).pop()}
                </Paragraph>
              </Box>
            )}
            <FileBrowser disabled={isLocked} onPick={(path) => { choose(path); void inspect(path); }} />
          </Box>
          <Form onSubmit={(e) => { e.preventDefault(); void inspect(file); }}>
            <Box className="flex flex-col gap-3 md:flex-row md:items-end">
              <Box className="min-w-0 flex-1">
                <Input label={t.create.or} value={file} onChange={choose} placeholder="D:\video\ep01.mkv" disabled={isLocked} />
              </Box>
              <Button type="submit" variant="outline" disabled={isLocked || !file.trim()}>{t.create.analyse}</Button>
            </Box>
          </Form>
        </Box>
        <Paragraph size="sm">{t.home.privacyNote}</Paragraph>
      </StepCard>
      {video && (
        <>
          <StepCard id={SUBTITLES_STEP} number={third} tint="sky" title={t.create.subtitles} subtitle={t.create.subtitlesHint}>
            <Box className={PANEL}>
              <RadioGroup
                name="track"
                value={track}
                onChange={setTrack}
                options={video.tracks.map((s) => ({
                  value: String(s.index),
                  disabled: !s.isText,
                  label: (
                    <Box as="span" className="inline-flex flex-wrap items-center gap-2">
                      {languageName(t, s.language)} {s.title && `· ${s.title}`}
                      <Badge size="sm" variant={s.isText ? "neutral" : "danger"}>{s.codec}</Badge>
                      {s.index === video.suggested && <Badge size="sm" variant="success">{t.create.recommended}</Badge>}
                    </Box>
                  ),
                  description: s.isText ? undefined : t.create.imageTrack,
                }))}
              />
            </Box>
          </StepCard>
          <StepCard number={fourth} tint="coral" title={t.create.last} subtitle={t.create.lastHint}>
            <ToggleRow title={t.create.review} description={t.create.reviewHint} checked={wantsReview} onChange={setWantsReview} className="bg-surface" />
            <Box className={PANEL}>
              <Heading level={3} size="md">{t.create.glossary}</Heading>
              <Paragraph size="sm" isMuted className="mb-4">{t.create.glossaryHint}</Paragraph>
              <Textarea label={t.create.glossaryLabel} value={glossary} onChange={setGlossary} rows={3}
                placeholder={"Phnom Penh = ភ្នំពេញ"} />
              <Paragraph size="sm" isMuted className="mt-2">{t.create.glossaryFormat} <Code>{t.create.glossaryExample}</Code></Paragraph>
            </Box>
            <Button size="lg" variant="success" fullWidth icon={<Languages />} disabled={isLocked} onClick={start}>{t.create.start}</Button>
          </StepCard>
        </>
      )}
      <SavingOverlay isVisible={busy !== undefined} label={busy} />
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)} title={t.errors.title} closeLabel={t.errors.ok} />
    </>
  );
}

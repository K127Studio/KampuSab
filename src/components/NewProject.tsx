"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge, Box, Button, Code, FormErrorDialog, Heading, Paragraph, RadioGroup, SavingOverlay, Textarea,
  ToggleRow,
} from "@dem-ui/core";
import { FileVideo, FolderSearch, Languages, LockKeyhole } from "lucide-react";
import { chooseTrack, readSubtitles, type SubtitleTrack, subtitleTracks } from "@/core/matroska";
import { useI18n } from "@/i18n/client";
import { errorText, languageName } from "@/i18n/messages";
import { parseGlossary } from "@/lib/project";
import { MAX_SUBTITLES } from "@/lib/site";
import { isUnreadable, rememberVideo } from "@/lib/video";
import { createProject } from "@/server/actions";
import { Mascot } from "./Mascot";
import { PeekingMascot } from "./PeekingMascot";
import { PANEL, StepCard } from "./StepCard";
import { isMkv, useVideoDrop } from "./useVideoDrop";
import { VideoPicker } from "./VideoPicker";
import { YouTubeLink } from "./YouTubeLink";

interface Video {
  file: File;
  tracks: SubtitleTrack[];
  suggested: number;
}

const SUBTITLES_STEP = "subtitles-step";

/** The steps after choosing how to translate. `isLocked`: nothing can translate yet. `hasYouTube`: a link will do too. */
export function NewProject({ isLocked, hasYouTube }: { isLocked: boolean; hasYouTube: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [video, setVideo] = useState<Video>();
  const [track, setTrack] = useState("");
  const [glossary, setGlossary] = useState("");
  const [wantsReview, setWantsReview] = useState(false);
  const [busy, setBusy] = useState<string>();
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string>();

  // The next step appears below the fold.
  useEffect(() => {
    if (!video) return;
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(SUBTITLES_STEP)?.scrollIntoView({ behavior: isCalm ? "auto" : "smooth" });
  }, [video]);

  /** The task returns true when it leaves the page: the overlay then stays until the next one is there. */
  async function attempt(label: string, task: () => Promise<boolean | void>) {
    setBusy(label);
    try {
      if (await task()) return;
    } catch (e) {
      setError(isUnreadable(e) ? "unreadable" : e instanceof Error ? e.message : String(e));
    }
    setBusy(undefined);
  }
  const inspect = (file: File) => attempt(t.create.reading, async () => {
    setVideo(undefined);
    const tracks = await subtitleTracks(file);
    const suggested = chooseTrack(tracks).index;
    setVideo({ file, tracks, suggested });
    setTrack(String(suggested));
  });
  const isOver = useVideoDrop(!isLocked && !busy && !isDownloading, (file) => (isMkv(file) ? void inspect(file) : setError("notMkv")));
  const start = () => attempt(t.create.extracting, async () => {
    if (!video) return;
    const { file, tracks } = video;
    const { index, language } = tracks[Number(track)];
    const subtitles = await readSubtitles(file, index);
    if (subtitles.length > MAX_SUBTITLES) throw new Error("tooLarge");
    const result = await createProject({
      name: file.name, size: file.size, track: index, language, subtitles,
      glossary: parseGlossary(glossary), autoExport: !wantsReview,
    });
    if (!result.ok) {
      router.refresh();
      throw new Error(result.error);
    }
    void rememberVideo(result.data, file);
    router.push(`/projects/${result.data}`);
    return true;
  });

  const [, second, third, fourth] = t.create.numbers;
  return (
    <>
      <StepCard number={second} tint="mint" title={t.create.video} subtitle={t.create.videoHint}>
        {/* It lights up while a file is dragged over the page. */}
        <Box className={`${PANEL} flex flex-col gap-6 border-dashed transition-colors ${isOver ? "text-on-primary [--ui-surface:var(--ui-primary)]" : ""}`}>
          <Box className="flex flex-col items-center gap-4 text-center">
            {isLocked || video
              ? <Mascot pose={isLocked ? "sleep" : "happy"} className="h-28 w-auto" />
              : <Box className="-mb-5"><PeekingMascot isExcited={isOver} /></Box>}
            {isLocked && (
              <Paragraph className="flex items-center gap-2 font-bold">
                <LockKeyhole aria-hidden className="size-5 shrink-0" /> {t.create.locked}
              </Paragraph>
            )}
            {video && (
              <Box className="max-w-full">
                <Paragraph size="sm" isMuted>{t.create.chosen}</Paragraph>
                <Paragraph className="flex items-center justify-center gap-2 font-bold break-all">
                  <FileVideo aria-hidden className="size-5 shrink-0" /> {video.file.name}
                </Paragraph>
              </Box>
            )}
            {/* Above the mascot, which peeks from behind it. */}
            <VideoPicker className="relative z-1" size="lg" variant="primary" icon={<FolderSearch />} disabled={isLocked || isDownloading} onPick={inspect}>
              {t.create.browse}
            </VideoPicker>
            {/* Nothing can be dragged with a finger. */}
            {!isLocked && (
              <Paragraph size="sm" isMuted={!isOver} isBold={isOver} className="hidden pointer-fine:block">
                {isOver ? t.create.drop : t.create.orDrag}
              </Paragraph>
            )}
          </Box>
        </Box>
        {hasYouTube && (
          <YouTubeLink isDisabled={isLocked} onBusy={setIsDownloading} onVideo={inspect} onError={setError} />
        )}
        <Paragraph size="sm">{t.home.privacyNote} {hasYouTube && t.youtube.privacy}</Paragraph>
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

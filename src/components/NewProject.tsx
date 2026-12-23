"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge, Box, Button, Code, Form, FormCard, FormErrorDialog, FormSectionHeading, Input,
  Paragraph, RadioGroup, SavingOverlay, Spacer, Textarea, ToggleRow,
} from "@dem-ui/core";
import { Captions, FileVideo, Languages, ScanSearch } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { errorText, languageName } from "@/i18n/messages";
import { parseGlossary } from "@/lib/project";
import { createProject, inspectVideo, type VideoView } from "@/server/actions";
import { FileBrowser } from "./FileBrowser";
import { Mascot } from "./Mascot";

/** `left`: videos this visitor may still translate today; undefined when there is no limit. */
export function NewProject({ left }: { left?: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const [file, setFile] = useState("");
  const [video, setVideo] = useState<VideoView>();
  const [track, setTrack] = useState("");
  const [glossary, setGlossary] = useState("");
  const [wantsReview, setWantsReview] = useState(false);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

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

  return (
    <Box className="relative pt-24">
      <Mascot pose="peek" className="absolute top-0 right-10 h-24 w-auto" />
      <FormCard className="relative">
        <Form onSubmit={(e) => { e.preventDefault(); void inspect(file); }}>
          <FormSectionHeading icon={FileVideo} title={t.create.video} subtitle={t.create.videoHint} />
          <Box className="flex flex-col gap-3 md:flex-row md:items-end">
            <Box className="min-w-0 flex-1">
              <Input label={t.create.path} value={file} onChange={choose} placeholder="D:\video\ep01.mkv" required />
            </Box>
            <FileBrowser onPick={(path) => { choose(path); void inspect(path); }} />
            <Button type="submit" icon={<ScanSearch />} disabled={!file.trim()}>{t.create.analyse}</Button>
          </Box>
        </Form>
        {left !== undefined && <Paragraph size="sm" isMuted className="mt-4">{t.create.left(left)}</Paragraph>}
        {video && (
          <>
            <Spacer height="sm" type="divider" />
            <FormSectionHeading icon={Captions} title={t.create.subtitles} subtitle={t.create.subtitlesHint} />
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
            <Spacer height="sm" type="divider" />
            <FormSectionHeading icon={Languages} title={t.create.glossary} subtitle={t.create.glossaryHint} />
            <Textarea label={t.create.glossaryLabel} value={glossary} onChange={setGlossary} rows={3}
              placeholder={"Phnom Penh = ភ្នំពេញ"} />
            <Paragraph size="sm" isMuted className="mt-2">{t.create.glossaryFormat} <Code>{t.create.glossaryExample}</Code></Paragraph>
            <Spacer height="sm" />
            <ToggleRow title={t.create.review} description={t.create.reviewHint} checked={wantsReview} onChange={setWantsReview} />
            <Spacer height="sm" />
            <Button size="lg" variant="success" icon={<Languages />} disabled={left === 0} onClick={start}>{t.create.start}</Button>
          </>
        )}
      </FormCard>
      <SavingOverlay isVisible={busy !== undefined} label={busy} />
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)} title={t.errors.title} closeLabel={t.errors.ok} />
    </Box>
  );
}

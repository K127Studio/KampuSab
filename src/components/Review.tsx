"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Badge, Box, Button, Card, CardContent, Code, DataTable, DescriptionList, FormErrorDialog,
  FormNote, List, Modal, ModalBody, ModalFooter, ModalHeader, Pagination, Paragraph, Progress, SavingOverlay,
  Link, SearchSortFilter, Spacer, TabHeading, Tabs, TabsContent, TabsList, TabsTrigger, Text, Time,
  type FilterValues,
} from "@dem-ui/core";
import { ArrowLeft, Download, FolderSearch, PencilLine, Play, TvMinimalPlay } from "lucide-react";
import { visibleLength } from "@/core/khmer";
import { addKhmerTrack } from "@/core/matroska";
import { useI18n } from "@/i18n/client";
import { errorText, languageName } from "@/i18n/messages";
import {
  formatDate, seconds, shownStatus, type ProjectLine, type ProjectView,
} from "@/lib/project";
import { download, findVideo, forgetOriginal, isUnreadable, khmerFont, rememberVideo } from "@/lib/video";
import { khmerTrack, recordExport, resumeProject, saveLine } from "@/server/actions";
import { AutoRefresh } from "./AutoRefresh";
import { LineEditor } from "./LineEditor";
import { Mascot } from "./Mascot";
import { TINTS } from "./StepCard";
import { StopButton } from "./StopButton";
import { TranslationOverlay } from "./TranslationOverlay";
import { VideoPicker } from "./VideoPicker";

/** Large, and most visits never open it. */
const Player = dynamic(() => import("./Player"), { ssr: false });

const PER_PAGE = 20;
/** Columns a phone has no room for: the original goes above the Khmer there, the line's own dialog shows the rest. */
const ON_WIDE = "hidden sm:table-cell";
/** Characters per second above which a line is hard to read. Indicative for Khmer. */
export const FAST = 20;

export function readingSpeed(line: ProjectLine, text = line.translated ?? ""): number {
  const duration = seconds(line.end) - seconds(line.start);
  return duration > 0 ? Math.round(visibleLength(text) / duration) : 0;
}
function Original({ line }: { line: ProjectLine }) {
  return <>{line.speaker && <Badge size="sm">{line.speaker}</Badge>} {plain(line.text)}</>;
}
/** Text without tag marks; a mark before a dash is the break between two speakers. */
const plain = (text: string) => text.replace(/⟦\d+⟧(?=[-–—])/g, " ").replace(/⟦\d+⟧/g, "").trim();

export function Review({ project }: { project: ProjectView }) {
  const { t } = useI18n();
  const router = useRouter();
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<FilterValues>({ doubtful: project.lines.some((l) => l.isDoubtful && !l.isReviewed) });
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number>();
  const [isExporting, setIsExporting] = useState(false);
  const [exported, setExported] = useState<string>();
  const [isOverlayHidden, setIsOverlayHidden] = useState(false);
  const [tab, setTab] = useState(
    project.status === "ready" && project.autoExport === false && !project.exports.length ? "lines" : "result",
  );
  const isTranslating = project.status === "translating";
  const [wasTranslating, setWasTranslating] = useState(isTranslating);
  const [justFinished, setJustFinished] = useState(false);
  if (wasTranslating !== isTranslating) {
    setWasTranslating(isTranslating);
    setIsOverlayHidden(false);
    setJustFinished(project.status === "ready");
    setFilters({ doubtful: project.lines.some((l) => l.isDoubtful) });
  }
  const [error, setError] = useState<string>();

  const lines = useMemo(
    () => project.lines.map((line) =>
      line.id in edits ? { ...line, translated: edits[line.id], isReviewed: true } : line),
    [project.lines, edits],
  );
  const doubtful = lines.filter((l) => l.isDoubtful && !l.isReviewed).length;
  const reviewed = lines.filter((l) => l.isReviewed).length;
  const done = lines.filter((l) => l.translated !== undefined).length;
  const needle = search.trim().toLowerCase();
  const visible = lines.filter((l) =>
    (!needle || `${plain(l.text)}\n${plain(l.translated ?? "")}\n${l.speaker ?? ""}`.toLowerCase().includes(needle)) &&
    (!filters.doubtful || l.isDoubtful) &&
    (!filters.todo || !l.isReviewed) &&
    (!filters.fast || readingSpeed(l) > FAST));
  const pageCount = Math.max(1, Math.ceil(visible.length / PER_PAGE));
  const current = Math.min(page, pageCount);
  const openLine = openId === undefined ? undefined : lines[openId];
  /** Older projects have no ratings, so nothing can be said about their doubts. */
  const isRated = lines.some((l) => l.confidence !== undefined);
  const isReady = project.status === "ready";
  const status = shownStatus(project);
  // Projects of older versions kept the whole path.
  const lastExport = exported ?? project.exports.at(-1)?.file.split(/[\\/]/).pop();
  const review = () => { setTab("lines"); setExported(undefined); setJustFinished(false); };

  async function save(text: string): Promise<string | undefined> {
    const result = await saveLine(project.id, openId!, text);
    if (!result.ok) return result.error;
    setEdits((e) => ({ ...e, [openId!]: text.trim() }));
  }
  const isSameVideo = (file: File) =>
    file.name === project.name && (project.size === undefined || file.size === project.size);
  /** Adds the Khmer track here, in the browser, and saves the new video on this device. */
  async function runExport(file: File) {
    setJustFinished(false);
    if (!isSameVideo(file)) return setError("otherVideo");
    setIsExporting(true);
    try {
      const track = await khmerTrack(project.id);
      if (!track.ok) throw new Error(track.error);
      const { font, ...rest } = track.data;
      const video = await addKhmerTrack(file, { ...rest, font: { name: font.name, data: await khmerFont(font) } });
      const saved = await recordExport(project.id);
      if (!saved.ok) throw new Error(saved.error);
      download(video, saved.data);
      setExported(saved.data);
      router.refresh();
    } catch (e) {
      if (isUnreadable(e)) {
        forgetOriginal(project.id);
        setChosen((await findVideo(project.id)) ?? null);
      }
      setError(isUnreadable(e) ? "unreadable" : e instanceof Error ? e.message : String(e));
    }
    setIsExporting(false);
  }
  /** The video chosen at the start: undefined while this browser looks for it, null when it has no copy. */
  const [chosen, setChosen] = useState<File | null>();
  useEffect(() => {
    let isHere = true;
    void findVideo(project.id).then((file) => { if (isHere) setChosen(file ?? null); });
    return () => { isHere = false; };
  }, [project.id]);
  const mustSave = isReady && project.autoExport !== false && !project.exports.length;
  const hasStarted = useRef(false);
  useEffect(() => {
    if (!mustSave || !chosen || hasStarted.current) return;
    hasStarted.current = true;
    void runExport(chosen);
  });
  function chooseAgain(file: File) {
    if (isSameVideo(file)) {
      setChosen(file);
      void rememberVideo(project.id, file);
    }
    void runExport(file);
  }
  const exportButton = chosen === null
    ? <VideoPicker variant="success" icon={<FolderSearch />} onPick={chooseAgain}>{t.review.chooseVideo}</VideoPicker>
    : (
      <Button variant="success" icon={<Download />} disabled={!chosen} onClick={() => chosen && runExport(chosen)}>
        {t.review.export}
      </Button>
    );
  const [isWatching, setIsWatching] = useState(false);
  function watchChosen(file: File) {
    if (!isSameVideo(file)) return setError("otherVideo");
    setChosen(file);
    void rememberVideo(project.id, file);
    setIsWatching(true);
  }
  const watch = () => { setExported(undefined); setJustFinished(false); setIsWatching(true); };
  const watchButton = chosen === null
    ? <VideoPicker variant="primary" icon={<TvMinimalPlay />} onPick={watchChosen}>{t.player.watch}</VideoPicker>
    : <Button variant="primary" icon={<TvMinimalPlay />} disabled={!chosen} onClick={watch}>{t.player.watch}</Button>;
  async function resume() {
    const result = await resumeProject(project.id);
    if (!result.ok) setError(result.error);
    router.refresh();
  }

  return (
    <>
      <AutoRefresh isActive={project.status === "translating"} />
      <Link href="/projects" underline="hover" className="mb-4 inline-flex items-center gap-2 font-bold">
        <ArrowLeft aria-hidden className="size-4" />{t.review.back}
      </Link>
      <TabHeading
        title={<Text className="wrap-anywhere">{project.name}</Text>}
        subtitle={<>{t.review.direction(languageName(t, project.sourceLanguage))} <Badge size="sm" variant={status.variant}>{t.status[status.name]}</Badge></>}
      >
        {isTranslating && isOverlayHidden && (
          // Stretched: a button with an icon is taller than one without.
          <Box className="flex items-stretch gap-4 whitespace-nowrap">
            <Button variant="primary" onClick={() => setIsOverlayHidden(false)}>{t.overlay.show}</Button>
            <StopButton id={project.id} />
          </Box>
        )}
        {project.status === "failed" && <Button icon={<Play />} onClick={resume}>{t.review.resume}</Button>}
        {isReady && (
          // On one row: a long file name must not push one below the other. Phones share the width between them.
          <Box className="flex flex-wrap gap-3 whitespace-nowrap max-md:w-full max-md:*:flex-auto max-md:*:px-2 md:flex-nowrap md:gap-4">{watchButton}{exportButton}</Box>
        )}
      </TabHeading>

      {project.isTest && (
        <FormNote tone="warning">{t.review.testNote}</FormNote>
      )}
      <Spacer height="xs" />
      <Card className={TINTS.plain}>
        <CardContent className="flex items-center gap-6">
          <Mascot
            pose={isReady ? "happy" : project.error === "stopped" ? "sleep" : project.status === "failed" ? "oops" : "work"}
            className={`h-24 w-auto shrink-0 ${project.status === "translating" ? "animate-ks-bob" : ""}`}
          />
          <Box className="flex-1">
            <Progress label={t.review.translated} value={done} max={lines.length} showValue />
            {project.error && <Paragraph variant={project.error === "stopped" ? "default" : "error"} className="mt-2">{errorText(t, project.error)}</Paragraph>}
          </Box>
        </CardContent>
      </Card>
      <Spacer height="xs" />

      <Tabs className="mt-4" value={tab} onValueChange={setTab} variant="pills">
        <TabsList className="flex-wrap">
          <TabsTrigger value="result">{t.review.result}</TabsTrigger>
          <TabsTrigger value="lines">{t.review.reviewTab}{doubtful > 0 && <Badge size="sm" variant="warning" className="ml-2">{doubtful}</Badge>}</TabsTrigger>
          <TabsTrigger value="details">{t.review.details}</TabsTrigger>
        </TabsList>
        <TabsContent value="result" className="pt-2">
          <Card variant="outline" className={lastExport ? TINTS.mint : undefined}>
            <CardContent className="flex flex-col items-start gap-4">
              {lastExport ? (
                <>
                  <Paragraph>{t.review.doneText}</Paragraph>
                  <Code className="bg-surface break-all">{lastExport}</Code>
                  {isRated && <Paragraph size="sm" isMuted>{t.review.doubts(doubtful)}</Paragraph>}
                  {reviewed > 0 && <Paragraph size="sm" isMuted>{t.review.exportAgain}</Paragraph>}
                </>
              ) : (
                <Paragraph>{isReady ? t.review.notExported : t.review.notFinished}</Paragraph>
              )}
              {isReady && chosen === null && <Paragraph size="sm" isMuted>{t.review.chooseAgain(project.name)}</Paragraph>}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="lines" keepMounted className="flex flex-col gap-5">
          <Paragraph align="right" isMuted>{t.review.optionalHint}</Paragraph>
          {isReady && <Progress label={t.review.reviewed} value={reviewed} max={lines.length} showValue />}
          <SearchSortFilter
            search={search}
            onSearchChange={(value) => { setSearch(value); setPage(1); }}
            searchPlaceholder={t.review.search}
            filters={[
              { type: "toggle", key: "doubtful", label: t.review.doubtfulOnly, description: t.review.doubtfulHint },
              { type: "toggle", key: "todo", label: t.review.todoOnly },
              { type: "toggle", key: "fast", label: t.review.fastOnly, description: t.review.fastHint(FAST) },
            ]}
            filterValues={filters}
            onFiltersChange={(values) => { setFilters(values); setPage(1); }}
          />
          <DataTable
            data={visible.slice((current - 1) * PER_PAGE, current * PER_PAGE)}
            keyExtractor={(l) => String(l.id)}
            onRowClick={isReady ? (l) => setOpenId(l.id) : undefined}
            columns={[
              { key: "start", header: t.review.time, className: ON_WIDE, render: (l) => <Time isMono size="xs">{l.start}</Time> },
              { key: "text", header: t.review.original, className: ON_WIDE, render: (l) => <Original line={l} /> },
              { key: "translated", header: <><Text className="sm:hidden">{t.review.original} / </Text>{t.languages.khm}</>, render: (l) => {
                const text = <Text lang="km">{plain(l.translated ?? "…")}</Text>;
                // The whole row answers a click, this button's too; the keyboard needs the button.
                return (
                  <>
                    <Box className="mb-1 text-foreground-muted wrap-anywhere sm:hidden"><Original line={l} /></Box>
                    {isReady ? (
                      <Box as="button" className="relative cursor-pointer rounded-sm text-left outline-offset-4 outline-focus wrap-anywhere focus-visible:outline-2">
                        <Text className="sr-only">{t.editor.open(l.id + 1)}</Text>{text}
                      </Box>
                    ) : text}
                  </>
                );
              } },
              { key: "speed", header: t.review.speed, align: "right", className: ON_WIDE, render: (l) => {
                const speed = readingSpeed(l);
                return speed > FAST ? <Badge size="sm" variant="warning">{speed}</Badge> : speed;
              } },
              { key: "state", header: t.review.state, render: (l) => (
                <Badge size="sm" variant={l.isReviewed ? "success" : l.isDoubtful ? "warning" : "neutral"}>
                  {l.isReviewed ? t.review.isReviewed : l.isDoubtful ? t.review.isDoubtful : t.review.isTodo}
                </Badge>
              ) },
            ]}
          />
          <Pagination page={current} onPageChange={setPage} pageCount={pageCount} hideOnSinglePage />
        </TabsContent>
        <TabsContent value="details">
          <Card variant="outline">
            <CardContent>
              <DescriptionList
                items={[
                  { term: t.review.file, description: <Code className="break-all">{project.name}</Code> },
                  { term: t.review.track, description: `${project.track} · ${languageName(t, project.sourceLanguage)}` },
                  { term: t.review.lines, description: t.review.lineCount(lines.length, project.skipped) },
                  { term: t.review.created, description: <Time dateTime={project.createdAt}>{formatDate(project.createdAt)}</Time> },
                  { term: t.review.model, description: project.isTest ? t.review.testModel : (project.models ?? []).join(", ") || "…" },
                  { term: t.review.glossary, description: Object.entries(project.glossary).map(([a, b]) => `${a} = ${b}`).join(", ") || t.review.emptyGlossary },
                  { term: t.review.exports, description: project.exports.length
                    ? <List items={project.exports.map((e) => <Code key={e.at} className="break-all">{e.file.split(/[\\/]/).pop()}</Code>)} />
                    : t.review.noExports },
                ]}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {openLine && (
        <LineEditor
          key={openLine.id}
          line={openLine}
          total={lines.length}
          onSave={save}
          onMove={setOpenId}
          onClose={() => setOpenId(undefined)}
        />
      )}
      <TranslationOverlay project={project} done={done} isOpen={isTranslating && !isOverlayHidden}
        onHide={() => setIsOverlayHidden(true)} />
      {isWatching && chosen && (
        <Player projectId={project.id} file={chosen} title={lastExport ?? project.name} track={project.track}
          sourceLanguage={project.sourceLanguage} onClose={() => setIsWatching(false)} />
      )}
      <SavingOverlay isVisible={isExporting} label={t.review.exporting} />
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)} title={t.errors.title} closeLabel={t.errors.ok} />
      <Modal isOpen={exported !== undefined || justFinished} onClose={() => { setExported(undefined); setJustFinished(false); }} size="lg">
        <ModalHeader>{t.review.done}</ModalHeader>
        <ModalBody className="flex flex-col items-center gap-4 text-center">
          <Box className="ks-jump mt-10"><Mascot pose="happy" className="h-48 w-auto" /></Box>
          <Paragraph>{lastExport ? t.review.doneText : t.review.notExported}</Paragraph>
          {lastExport && <Code className="break-all">{lastExport}</Code>}
          {!lastExport && chosen === null && <Paragraph size="sm" isMuted className="wrap-anywhere">{t.review.chooseAgain(project.name)}</Paragraph>}
          {isRated && <Paragraph size="sm" isMuted>{t.review.doubts(doubtful)}</Paragraph>}
        </ModalBody>
        <ModalFooter className="flex-col items-stretch gap-4">
          {watchButton}
          <Button icon={<PencilLine />} onClick={review}>{t.review.optional}</Button>
          {!lastExport && exportButton}
        </ModalFooter>
      </Modal>
    </>
  );
}

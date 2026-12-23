"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge, Box, Button, Card, CardContent, Code, DataTable, DescriptionList, FormErrorDialog,
  FormNote, List, Modal, ModalBody, ModalFooter, ModalHeader, Pagination, Paragraph, Progress, SavingOverlay,
  SearchSortFilter, Spacer, TabHeading, Tabs, TabsContent, TabsList, TabsTrigger, Text, Time,
  type FilterValues,
} from "@dem-ui/core";
import { Download, PencilLine, Play } from "lucide-react";
import { visibleLength } from "@/core/khmer";
import { useI18n } from "@/i18n/client";
import { errorText, languageName } from "@/i18n/messages";
import {
  STATUS_VARIANT, formatDate, seconds, type ProjectLine, type ProjectView,
} from "@/lib/project";
import { exportProject, resumeProject, saveLine } from "@/server/actions";
import { AutoRefresh } from "./AutoRefresh";
import { LineEditor } from "./LineEditor";
import { Mascot } from "./Mascot";
import { StopButton } from "./StopButton";
import { TranslationOverlay } from "./TranslationOverlay";

const PER_PAGE = 20;
/** Characters per second above which a line is hard to read. Indicative for Khmer. */
export const FAST = 20;

export function readingSpeed(line: ProjectLine, text = line.translated ?? ""): number {
  const duration = seconds(line.end) - seconds(line.start);
  return duration > 0 ? Math.round(visibleLength(text) / duration) : 0;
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
  const [tab, setTab] = useState(project.autoExport ? "result" : "lines");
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
  const lastExport = exported ?? project.exports.at(-1)?.file;
  const review = () => { setTab("lines"); setExported(undefined); setJustFinished(false); };

  async function save(text: string): Promise<string | undefined> {
    const result = await saveLine(project.id, openId!, text);
    if (!result.ok) return result.error;
    setEdits((e) => ({ ...e, [openId!]: text.trim() }));
  }
  async function runExport() {
    setIsExporting(true);
    const result = await exportProject(project.id);
    setIsExporting(false);
    if (!result.ok) return setError(result.error);
    setExported(result.data);
    router.refresh();
  }
  async function resume() {
    const result = await resumeProject(project.id);
    if (!result.ok) setError(result.error);
    router.refresh();
  }

  return (
    <>
      <AutoRefresh isActive={project.status === "translating"} />
      <TabHeading
        title={<Text className="wrap-anywhere">{project.name}</Text>}
        subtitle={<>{t.review.direction(languageName(t, project.sourceLanguage))} <Badge size="sm" variant={STATUS_VARIANT[project.status]}>{t.status[project.status]}</Badge></>}
      >
        {isTranslating && isOverlayHidden && (
          // Stretched: a button with an icon is taller than one without.
          <Box className="flex items-stretch gap-4 whitespace-nowrap">
            <Button variant="accent" onClick={() => setIsOverlayHidden(false)}>{t.overlay.show}</Button>
            <StopButton id={project.id} />
          </Box>
        )}
        {project.status === "failed" && <Button icon={<Play />} onClick={resume}>{t.review.resume}</Button>}
        {isReady && <Button variant="success" icon={<Download />} onClick={runExport}>{t.review.export}</Button>}
      </TabHeading>

      {project.isTest && (
        <FormNote tone="warning">{t.review.testNote}</FormNote>
      )}
      <Spacer height="xs" />
      <Card>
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

      <Tabs value={tab} onValueChange={setTab} variant="pills">
        <TabsList>
          <TabsTrigger value="result">{t.review.result}</TabsTrigger>
          <TabsTrigger value="lines">{t.review.optional}{doubtful > 0 && <Badge size="sm" variant="warning" className="ml-2">{doubtful}</Badge>}</TabsTrigger>
          <TabsTrigger value="details">{t.review.details}</TabsTrigger>
        </TabsList>
        <TabsContent value="result" className="pt-5">
          <Card variant="outline">
            <CardContent className="flex flex-col items-start gap-4">
              {lastExport ? (
                <>
                  <Paragraph>{t.review.doneText}</Paragraph>
                  <Code className="break-all">{lastExport}</Code>
                  {isRated && <Paragraph size="sm" isMuted>{t.review.doubts(doubtful)}</Paragraph>}
                  {reviewed > 0 && <Paragraph size="sm" isMuted>{t.review.exportAgain}</Paragraph>}
                </>
              ) : (
                <Paragraph>{isReady ? t.review.notExported : t.review.notFinished}</Paragraph>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="lines" keepMounted className="flex flex-col gap-5 pt-5">
          <Paragraph isMuted>{t.review.optionalHint}</Paragraph>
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
              { key: "start", header: t.review.time, render: (l) => <Time isMono size="xs">{l.start}</Time> },
              { key: "text", header: t.review.original, render: (l) => (
                <>{l.speaker && <Badge size="sm">{l.speaker}</Badge>} {plain(l.text)}</>
              ) },
              { key: "translated", header: t.languages.khm, render: (l) => <Text lang="km">{plain(l.translated ?? "…")}</Text> },
              { key: "speed", header: t.review.speed, align: "right", render: (l) => {
                const speed = readingSpeed(l);
                return speed > FAST ? <Badge size="sm" variant="danger">{speed}</Badge> : speed;
              } },
              { key: "state", header: t.review.state, render: (l) => (
                <Badge size="sm" variant={l.isReviewed ? "success" : l.isDoubtful ? "warning" : "neutral"}>
                  {l.isReviewed ? t.review.isReviewed : l.isDoubtful ? t.review.isDoubtful : t.review.isTodo}
                </Badge>
              ) },
            ]}
          />
          <Pagination page={current} onPageChange={setPage} pageCount={pageCount} />
        </TabsContent>
        <TabsContent value="details" className="pt-5">
          <Card variant="outline">
            <CardContent>
              <DescriptionList
                items={[
                  { term: t.review.file, description: <Code className="break-all">{project.input}</Code> },
                  { term: t.review.track, description: `${project.track} · ${languageName(t, project.sourceLanguage)}` },
                  { term: t.review.lines, description: t.review.lineCount(lines.length, project.skipped) },
                  { term: t.review.created, description: <Time dateTime={project.createdAt}>{formatDate(project.createdAt)}</Time> },
                  { term: t.review.model, description: project.isTest ? t.review.testModel : (project.models ?? []).join(", ") || "…" },
                  { term: t.review.glossary, description: Object.entries(project.glossary).map(([a, b]) => `${a} = ${b}`).join(", ") || t.review.emptyGlossary },
                  { term: t.review.exports, description: project.exports.length
                    ? <List items={project.exports.map((e) => <Code key={e.file} className="break-all">{e.file}</Code>)} />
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
      <SavingOverlay isVisible={isExporting} label={t.review.exporting} />
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)} title={t.errors.title} closeLabel={t.errors.ok} />
      <Modal isOpen={exported !== undefined || justFinished} onClose={() => { setExported(undefined); setJustFinished(false); }} size="lg">
        <ModalHeader>{t.review.done}</ModalHeader>
        <ModalBody className="flex flex-col items-center gap-4 text-center">
          <Box className="ks-jump mt-10"><Mascot pose="happy" className="h-48 w-auto" /></Box>
          <Paragraph>{lastExport ? t.review.doneText : t.review.notExported}</Paragraph>
          {lastExport && <Code className="break-all">{lastExport}</Code>}
          {isRated && <Paragraph size="sm" isMuted>{t.review.doubts(doubtful)}</Paragraph>}
        </ModalBody>
        <ModalFooter>
          <Button variant="outline" icon={<PencilLine />} onClick={review}>{t.review.optional}</Button>
          {!lastExport && (
            <Button variant="success" icon={<Download />} onClick={() => { setJustFinished(false); void runExport(); }}>
              {t.review.export}
            </Button>
          )}
        </ModalFooter>
      </Modal>
    </>
  );
}

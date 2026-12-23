"use client";

import { useRouter } from "next/navigation";
import {
  Badge, Box, Button, Card, CardContent, CardFooter, CardHeader, DeleteButton, Heading, Paragraph,
  Progress, Text, Time,
} from "@dem-ui/core";
import { FolderOpen, LockKeyhole } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { errorText, languageName } from "@/i18n/messages";
import { formatDate, shownStatus, type ProjectSummary } from "@/lib/project";
import { SESSION_DAYS } from "@/lib/session";
import { forgetVideo } from "@/lib/video";
import { deleteProject } from "@/server/actions";
import { AutoRefresh } from "./AutoRefresh";
import { Mascot } from "./Mascot";
import { TINTS } from "./StepCard";
import { StopButton } from "./StopButton";

const POSE = { translating: "work", ready: "happy", failed: "oops", stopped: "sleep" } as const;

export function ProjectList({ projects }: { projects: ProjectSummary[] }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <>
      <AutoRefresh isActive={projects.some((p) => p.status === "translating")} />
      <Box className="mb-6">
        <Heading level={1}>{t.projects.title}</Heading>
        <Paragraph size="lg" isMuted className="mt-2 ps-1">{t.projects.subtitle}</Paragraph>
      </Box>
      {!projects.length && (
        <Card variant="outline">
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <Mascot pose="sleep" className="h-56 w-auto" />
            <Paragraph size="lg" isBold>{t.projects.empty}</Paragraph>
            <Button href="/">{t.projects.first}</Button>
          </CardContent>
        </Card>
      )}
      <Box className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {projects.map((p) => {
          const status = shownStatus(p);
          return (
          <Card key={p.id} className={`flex flex-col ${TINTS.plain}`}>
            {/* Its own title would be a third level heading, right under the first. */}
            <CardHeader actions={<Badge variant={status.variant}>{t.status[status.name]}</Badge>}>
              <Heading level={2} size="lg" className="wrap-break-word">{p.name}</Heading>
              <Text size="sm" isMuted className="mt-1 block"><Time dateTime={p.createdAt}>{formatDate(p.createdAt)}</Time></Text>
            </CardHeader>
            <CardContent className="flex flex-1 items-center gap-5">
              <Mascot pose={POSE[status.name]} className="h-28 w-auto shrink-0" />
              <Box className="flex min-w-0 flex-1 flex-col gap-3">
                <Paragraph size="sm">
                  {t.projects.summary(languageName(t, p.sourceLanguage), p.total)}{p.isTest && ` · ${t.projects.testText}`}
                </Paragraph>
                {p.status !== "ready"
                  ? <Progress label={t.review.translated} value={p.done} max={p.total} showValue />
                  : p.wantsReview && !p.isExported
                    ? <Progress label={t.review.reviewed} value={p.reviewed} max={p.total} showValue />
                    : <Paragraph isBold>{p.isExported ? t.projects.exported : t.projects.toExport}</Paragraph>}
              </Box>
            </CardContent>
            <CardFooter hasBorder className="flex items-center justify-between pt-8 gap-3">
              {p.status === "translating" ? <StopButton id={p.id} /> : (
                <Box className="-ml-3">
                  <DeleteButton
                    question={t.projects.deleteQuestion}
                    detail={t.projects.deleteDetail}
                    onDelete={async () => {
                      const result = await deleteProject(p.id);
                      if (!result.ok) throw new Error(errorText(t, result.error));
                      await forgetVideo(p.id);
                    }}
                    onDeleted={() => router.refresh()}
                  />
                </Box>
              )}
              <Button href={`/projects/${p.id}`} icon={<FolderOpen />}>{t.projects.open}</Button>
            </CardFooter>
          </Card>
          );
        })}
      </Box>
      {/* On a surface of its own: the crosses of the page are right behind. */}
      <Box className="mx-auto mt-10 flex w-fit max-w-md items-center gap-4 rounded-(--ui-radius-control) border-(length:--ui-border-width) border-black bg-surface py-3 pr-6 pl-4">
        <Box as="span" className="grid size-10 shrink-0 place-items-center rounded-full border-(length:--ui-border-width) border-black bg-(--ks-fill-mint) text-on-primary">
          <LockKeyhole aria-hidden className="size-5" />
        </Box>
        <Paragraph size="sm" className="text-pretty">{t.projects.kept(SESSION_DAYS)}</Paragraph>
      </Box>
    </>
  );
}

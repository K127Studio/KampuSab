"use client";

import { useRouter } from "next/navigation";
import {
  Badge, Box, Button, Card, CardContent, CardFooter, CardHeader, DeleteButton, Paragraph,
  Progress, TabHeading, Text, Time,
} from "@dem-ui/core";
import { PencilLine } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { errorText, languageName } from "@/i18n/messages";
import { STATUS_VARIANT, formatDate, type ProjectSummary } from "@/lib/project";
import { SESSION_DAYS } from "@/lib/session";
import { deleteProject } from "@/server/actions";
import { AutoRefresh } from "./AutoRefresh";
import { Mascot } from "./Mascot";
import { StopButton } from "./StopButton";

const POSE = { translating: "work", ready: "happy", failed: "oops" } as const;

export function ProjectList({ projects }: { projects: ProjectSummary[] }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <>
      <AutoRefresh isActive={projects.some((p) => p.status === "translating")} />
      <TabHeading title={t.projects.title} subtitle={t.projects.subtitle}
        buttonLabel={t.nav.new} buttonHref="/" />
      <Paragraph size="sm" isMuted>{t.projects.kept(SESSION_DAYS)}</Paragraph>
      {!projects.length && (
        <Card variant="outline">
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <Mascot pose="sleep" className="h-56 w-auto" />
            <Paragraph size="lg" isBold>{t.projects.empty}</Paragraph>
            <Button href="/">{t.projects.first}</Button>
          </CardContent>
        </Card>
      )}
      <Box className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
        {projects.map((p) => (
          <Card key={p.id} className="flex flex-col">
            <CardHeader
              title={<Text className="wrap-break-word">{p.name}</Text>}
              subtitle={<Time dateTime={p.createdAt}>{formatDate(p.createdAt)}</Time>}
              actions={<Badge variant={STATUS_VARIANT[p.status]}>{t.status[p.status]}</Badge>}
            />
            <CardContent className="flex flex-1 items-center gap-5">
              <Mascot pose={POSE[p.status]} className="h-28 w-auto shrink-0" />
              <Box className="flex min-w-0 flex-1 flex-col gap-3">
                <Paragraph size="sm">
                  {t.projects.summary(languageName(t, p.sourceLanguage), p.total)}{p.isTest && ` · ${t.projects.testText}`}
                </Paragraph>
                {p.status === "ready"
                  ? <Progress label={t.review.reviewed} value={p.reviewed} max={p.total} showValue />
                  : <Progress label={t.review.translated} value={p.done} max={p.total} showValue />}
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
                    }}
                    onDeleted={() => router.refresh()}
                  />
                </Box>
              )}
              <Button href={`/projects/${p.id}`} icon={<PencilLine />}>{t.projects.open}</Button>
            </CardFooter>
          </Card>
        ))}
      </Box>
    </>
  );
}

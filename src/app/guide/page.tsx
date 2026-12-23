import {
  AccordionGroup, Article, Badge, Box, Card, CardContent, Heading, List, Paragraph, Quote,
  Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow, Text,
} from "@dem-ui/core";
import {
  AlignCenter, ArrowDown, ArrowRight, Cookie, FileOutput, FolderLock, KeyRound, Languages, PackageCheck, ShieldCheck,
  Lightbulb, Users,
} from "lucide-react";
import { Mascot, type MascotPose } from "@/components/Mascot";
import { CHIP, TINTS } from "@/components/StepCard";
import { pageMetadata } from "@/i18n/metadata";
import { getI18n } from "@/i18n/server";
import { SESSION_DAYS } from "@/lib/session";

/** One pose per step of `guide.steps`, and one icon per step of `guide.inside`, in the same order. */
const POSES: MascotPose[] = ["wave", "talk", "work", "happy"];
const ICONS = [FileOutput, Users, Languages, ShieldCheck, AlignCenter, PackageCheck];
/** One look per part of `guide.yours`, in the same order. */
const YOURS = [
  { icon: Cookie, tint: TINTS.sun },
  { icon: FolderLock, tint: TINTS.mint },
  { icon: KeyRound, tint: TINTS.honey },
  { icon: Lightbulb, tint: TINTS.coral },
];

export const generateMetadata = () => pageMetadata("guide");

export default async function GuidePage() {
  const t = (await getI18n()).t.guide;
  const formats = [
    { name: "SRT, WebVTT", works: true, notes: t.srt },
    { name: "ASS, SSA", works: true, notes: t.ass },
    { name: "PGS, VobSub", works: false, notes: t.pgs },
  ];
  return (
    <Article className="flex flex-col gap-6">
      <Box className="flex items-end justify-between gap-6">
        <Box>
          <Heading level={1}>{t.title}</Heading>
          <Paragraph size="lg" isMuted className="mt-2 ps-1">{t.intro}</Paragraph>
        </Box>
        <Mascot pose="pink" className="h-40 w-auto shrink-0" />
      </Box>
      <Box as="ol" className="grid gap-8 sm:grid-cols-2 2xl:grid-cols-4">
        {t.steps.map((step, i) => (
          <Box as="li" key={step.title} className="relative flex">
            <Card className={`flex-1 ${TINTS.plain}`}>
              <CardContent className="flex h-full flex-col items-center gap-3 text-center">
                <Mascot pose={POSES[i]} className="h-32 w-auto" />
                <Heading level={2} size="lg"><Text className="text-(--ks-mark)">{i + 1}.</Text> {step.title}</Heading>
                <Paragraph>{step.text}</Paragraph>
              </CardContent>
            </Card>
            {i < t.steps.length - 1 && (
              <Box as="span" aria-hidden className="absolute top-1/2 -right-8 hidden w-8 justify-center 2xl:flex">
                <ArrowRight strokeWidth={3} />
              </Box>
            )}
          </Box>
        ))}
      </Box>
      <Box className="mt-8">
        <Heading level={2}>{t.insideTitle}</Heading>
        <Paragraph isMuted className="mt-2 ps-1">{t.insideIntro}</Paragraph>
      </Box>
      <Card className={TINTS.leaf}>
        <CardContent>
          <Box as="ol" className="flex flex-col">
            {t.inside.map((step, i) => {
              const Icon = ICONS[i];
              return (
                <Box as="li" key={step.title} className="flex gap-5">
                  <Box className="flex flex-col items-center">
                    <Box as="span" className="grid size-14 shrink-0 place-items-center rounded-full border-(length:--ui-border-width) border-black bg-(--ks-chip) text-on-accent">
                      <Icon aria-hidden />
                    </Box>
                    {i < t.inside.length - 1 && <ArrowDown aria-hidden strokeWidth={3} className="my-4 shrink-0 text-(--ks-mark)" />}
                  </Box>
                  <Box className="pt-1 pb-5">
                    <Heading level={3} size="md">{step.title}{i >= 1 && i <= 3 && <Badge size="sm" className="ml-3">Gemini</Badge>}</Heading>
                    <Paragraph className="mt-1">{step.text}</Paragraph>
                  </Box>
                </Box>
              );
            })}
          </Box>
        </CardContent>
      </Card>
      <Box className="mt-8">
        <Heading level={2}>{t.yoursTitle}</Heading>
        <Paragraph isMuted className="mt-2 ps-1">{t.yoursIntro}</Paragraph>
      </Box>
      <Box className="grid gap-6 lg:grid-cols-2">
        {t.yours(SESSION_DAYS).map((part, i) => {
          const { icon: Icon, tint } = YOURS[i];
          return (
            <Card key={part.title} className={tint}>
              <CardContent className="flex flex-col gap-4">
                <Box className="flex items-center gap-4">
                  <Box as="span" className={CHIP}>
                    <Icon aria-hidden />
                  </Box>
                  <Heading level={3} size="md">{part.title}</Heading>
                </Box>
                <List items={part.points} className="marker:text-(--ks-mark)" />
              </CardContent>
            </Card>
          );
        })}
      </Box>
      <Heading level={2} className="mt-8">{t.formats}</Heading>
      <Table isBordered>
        <TableHead>
          <TableRow>
            <TableHeaderCell>{t.format}</TableHeaderCell>
            <TableHeaderCell>{t.works}</TableHeaderCell>
            <TableHeaderCell>{t.notes}</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {formats.map((row) => (
            <TableRow key={row.name}>
              <TableCell className="font-bold">{row.name}</TableCell>
              <TableCell><Badge size="sm" variant={row.works ? "success" : "warning"}>{row.works ? t.yes : t.no}</Badge></TableCell>
              <TableCell>{row.notes}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <AccordionGroup
        items={[
          { id: "stop", title: t.stopTitle, content: t.stop },
          { id: "doubts", title: t.doubtsTitle, content: t.doubts },
          { id: "font", title: t.fontTitle, content: t.font },
          { id: "marks", title: t.marksTitle, content: t.marks },
          { id: "skipped", title: t.skippedTitle, content: t.skipped },
        ]}
        
      />
      <Quote author="KampuSab" authorInfo={t.mascot}>{t.quote}</Quote>
    </Article>
  );
}

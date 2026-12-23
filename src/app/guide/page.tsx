import type { Metadata } from "next";
import {
  Article, Badge, Box, Card, CardContent, Details, Heading, Paragraph, Quote,
  Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow,
} from "@dem-ui/core";
import { AlignCenter, ArrowDown, ArrowRight, FileOutput, Languages, PackageCheck, ShieldCheck, Users } from "lucide-react";
import { Mascot, type MascotPose } from "@/components/Mascot";
import { getI18n } from "@/i18n/server";

/** One pose per step of `guide.steps`, and one icon per step of `guide.inside`, in the same order. */
const POSES: MascotPose[] = ["wave", "talk", "work", "happy"];
const ICONS = [FileOutput, Users, Languages, ShieldCheck, AlignCenter, PackageCheck];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.guide };
}

export default async function GuidePage() {
  const t = (await getI18n()).t.guide;
  const formats = [
    ["SRT, WebVTT", t.yes, t.srt],
    ["ASS, SSA", t.yes, t.ass],
    ["PGS, VobSub", t.no, t.pgs],
  ];
  return (
    <Article className="flex flex-col gap-6">
      <Box className="flex items-end justify-between gap-6">
        <Box>
          <Heading level={1}>{t.title}</Heading>
          <Paragraph size="lg" isMuted className="mt-2">{t.intro}</Paragraph>
        </Box>
        <Mascot pose="pink" className="h-40 w-auto shrink-0" />
      </Box>
      <Box as="ol" className="grid gap-8 sm:grid-cols-2 2xl:grid-cols-4">
        {t.steps.map((step, i) => (
          <Box as="li" key={step.title} className="relative flex">
            <Card className="flex-1">
              <CardContent className="flex h-full flex-col items-center gap-3 text-center">
                <Mascot pose={POSES[i]} className="h-32 w-auto" />
                <Heading level={2} size="lg">{i + 1}. {step.title}</Heading>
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
      <Box>
        <Heading level={2}>{t.insideTitle}</Heading>
        <Paragraph isMuted className="mt-2">{t.insideIntro}</Paragraph>
      </Box>
      <Card>
        <CardContent>
          <Box as="ol" className="flex flex-col">
            {t.inside.map((step, i) => {
              const Icon = ICONS[i];
              return (
                <Box as="li" key={step.title} className="flex gap-5">
                  <Box className="flex flex-col items-center">
                    <Box as="span" className="grid size-14 shrink-0 place-items-center rounded-full border-(length:--ui-border-width) border-black bg-accent text-on-accent">
                      <Icon aria-hidden />
                    </Box>
                    {i < t.inside.length - 1 && <ArrowDown aria-hidden strokeWidth={3} className="my-4 shrink-0" />}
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
      <Heading level={2}>{t.formats}</Heading>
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
            <TableRow key={row[0]}>{row.map((cell) => <TableCell key={cell}>{cell}</TableCell>)}</TableRow>
          ))}
        </TableBody>
      </Table>
      <Details summary={t.stopTitle}><Paragraph>{t.stop}</Paragraph></Details>
      <Details summary={t.doubtsTitle}><Paragraph>{t.doubts}</Paragraph></Details>
      <Details summary={t.fontTitle}><Paragraph>{t.font}</Paragraph></Details>
      <Details summary={t.marksTitle}><Paragraph>{t.marks}</Paragraph></Details>
      <Details summary={t.skippedTitle}><Paragraph>{t.skipped}</Paragraph></Details>
      <Quote author="KampuSab" authorInfo={t.mascot}>{t.quote}</Quote>
    </Article>
  );
}

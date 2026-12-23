import type { Metadata } from "next";
import {
  Article, Box, Card, CardContent, Details, Heading, List, Paragraph, Quote,
  Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow,
} from "@dem-ui/core";
import { Mascot } from "@/components/Mascot";
import { getI18n } from "@/i18n/server";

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
      <Card>
        <CardContent><List isOrdered spacing="md" size="lg" items={t.steps} /></CardContent>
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
      <Details summary={t.marksTitle}><Paragraph>{t.marks}</Paragraph></Details>
      <Details summary={t.skippedTitle}><Paragraph>{t.skipped}</Paragraph></Details>
      <Quote author="KampuCha" authorInfo={t.mascot}>{t.quote}</Quote>
    </Article>
  );
}

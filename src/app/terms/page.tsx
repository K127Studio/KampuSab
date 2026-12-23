import type { Metadata } from "next";
import { Article, Box, Card, CardContent, Heading, Paragraph } from "@dem-ui/core";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.terms.title };
}

export default async function TermsPage() {
  const t = (await getI18n()).t.terms;
  return (
    <Article className="flex flex-col gap-6">
      <Box>
        <Heading level={1}>{t.title}</Heading>
        <Paragraph size="lg" isMuted className="mt-2">{t.intro}</Paragraph>
      </Box>
      <Card>
        <CardContent className="flex flex-col gap-6">
          {t.sections.map((section) => (
            <Box key={section.title}>
              <Heading level={2} size="lg">{section.title}</Heading>
              <Paragraph className="mt-1">{section.text}</Paragraph>
            </Box>
          ))}
        </CardContent>
      </Card>
      <Paragraph size="sm" isMuted>{t.updated}</Paragraph>
    </Article>
  );
}

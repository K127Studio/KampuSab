import { AccordionGroup, Box, Button, Card, CardContent, Heading, Mark, Paragraph } from "@dem-ui/core";
import { BookOpen } from "lucide-react";
import { geminiFromEnv } from "@/core/gemini";
import { getI18n } from "@/i18n/server";
import { connectionView } from "@/server/connection";
import { currentOwner } from "@/server/session";
import { ask } from "@/server/projects";
import { dailyLimit } from "@/server/usage";
import { ChooseAccess } from "@/components/GeminiKey";
import { Mascot } from "@/components/Mascot";
import { NewProject } from "@/components/NewProject";
import { TINTS } from "@/components/StepCard";

export default async function HomePage() {
  const { t } = await getI18n();
  const connection = await connectionView();
  const left = await ask(await currentOwner(), "videosLeft");
  const free = geminiFromEnv() ? { left, total: left === undefined ? undefined : dailyLimit() } : undefined;
  return (
    <Box className="flex flex-col gap-8">
      <Box className="flex items-end gap-6">
        <Box className="min-w-0 flex-1">
          {/* On a phone it follows the width of the screen, to fill two lines; next to the side menu a tablet has little room. */}
          <Heading level={1} className="text-[clamp(2.25rem,11.4vw,4rem)] leading-[1.2] text-balance md:text-4xl lg:text-5xl xl:text-[3.25rem]">{t.home.titleStart} <Mark>{t.home.titleMark}</Mark></Heading>
          <Paragraph size="lg" className="mt-4 max-w-2xl">{t.home.intro}</Paragraph>
        </Box>
        <Mascot pose="talk" isPreloaded className="hidden h-44 w-auto shrink-0 md:block" />
      </Box>
      <ChooseAccess connection={connection} free={free} />
      <NewProject isLocked={!connection && (!free || left === 0)} hasYouTube={process.env.KAMPUSAB_YOUTUBE === "on"} />
      <AccordionGroup
        items={[
          { id: "which", title: t.home.whichTitle, content: t.home.which },
          { id: "where", title: t.home.whereTitle, content: t.home.where },
        ]}
      />
      <Card as="section" className={TINTS.sun}>
        <CardContent className="flex flex-col items-center gap-6 p-5 text-center md:flex-row md:p-8 md:text-left">
          <Mascot pose="flip" className="h-32 w-auto shrink-0" />
          <Box className="min-w-0 flex-1">
            <Heading level={2} size="xl">{t.home.curious}</Heading>
            <Paragraph className="mt-1">{t.home.curiousText}</Paragraph>
          </Box>
          <Button href="/guide" size="lg" icon={<BookOpen />} className="shrink-0">{t.home.toGuide}</Button>
        </CardContent>
      </Card>
    </Box>
  );
}

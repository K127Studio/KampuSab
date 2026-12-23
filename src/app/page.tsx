import { AccordionGroup, FormNote, GridHero, GridHeroPanel, Heading, Mark, Paragraph, Spacer } from "@dem-ui/core";
import { getI18n } from "@/i18n/server";
import { isGeminiReady } from "@/server/projects";
import { NewProject } from "@/components/NewProject";

export default async function HomePage() {
  const { t } = await getI18n();
  return (
    <>
      <GridHero
        imageSrc="/mascot/talk.webp"
        imageAlt=""
        imagePosition="right"
        className="min-h-0 rounded-(--ui-radius-card) border-(length:--ui-border-width) border-black bg-surface shadow-card"
        classNames={{ media: "min-h-64 bg-secondary", image: "object-contain p-6" }}
      >
        <GridHeroPanel>
          <Heading level={1} size="4xl">{t.home.titleStart} <Mark>{t.home.titleMark}</Mark></Heading>
          <Paragraph size="lg" className="mt-4">{t.home.intro}</Paragraph>
        </GridHeroPanel>
      </GridHero>
      <Spacer height="sm" />
      <FormNote tone={isGeminiReady() ? "info" : "warning"}>
        {isGeminiReady() ? t.home.privacyNote : t.home.testNote}
      </FormNote>
      <Spacer height="sm" />
      <NewProject />
      <Spacer height="sm" />
      <AccordionGroup
        items={[
          { id: "which", title: t.home.whichTitle, content: t.home.which },
          { id: "where", title: t.home.whereTitle, content: t.home.where },
        ]}
      />
    </>
  );
}

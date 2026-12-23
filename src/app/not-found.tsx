import { Box, Button, Heading, Paragraph } from "@dem-ui/core";
import { PeekingMascot } from "@/components/PeekingMascot";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <Box className="flex flex-col items-center gap-4 py-10 text-center">
      <Heading level={1}>{t.notFound.title}</Heading>
      <Paragraph isMuted>{t.notFound.text}</Paragraph>
      <Box className="mt-6 -mb-5"><PeekingMascot /></Box>
      {/* Above the mascot, which peeks from behind it. */}
      <Button href="/projects" size="lg" className="relative z-1 min-w-56">{t.notFound.back}</Button>
    </Box>
  );
}

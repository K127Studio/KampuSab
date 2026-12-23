import { Box, Button, Heading, Paragraph } from "@dem-ui/core";
import { Mascot } from "@/components/Mascot";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <Box className="flex flex-col items-center gap-4 py-10 text-center">
      <Mascot pose="oops" className="h-64 w-auto" />
      <Heading level={1}>{t.notFound.title}</Heading>
      <Paragraph isMuted>{t.notFound.text}</Paragraph>
      <Button href="/projects">{t.notFound.back}</Button>
    </Box>
  );
}

import type { ReactNode } from "react";
import { Box, Card, CardContent, Heading, Paragraph } from "@dem-ui/core";

export const TINTS = {
  sun: "ks-tint bg-(--ks-tint) [--ks-tint:var(--ks-sun)] [--ks-chip:var(--ks-sun-chip)]",
  mint: "ks-tint bg-(--ks-tint) [--ks-tint:var(--ks-mint)] [--ks-chip:var(--ks-mint-chip)]",
  sky: "ks-tint bg-(--ks-tint) [--ks-tint:var(--ks-sky)] [--ks-chip:var(--ks-sky-chip)]",
  coral: "ks-tint bg-(--ks-tint) [--ks-tint:var(--ks-coral)] [--ks-chip:var(--ks-coral-chip)]",
  honey: "ks-tint bg-(--ks-tint) [--ks-tint:var(--ks-honey)] [--ks-chip:var(--ks-honey-chip)]",
  plain: "ks-tint bg-(--ks-tint) [--ks-tint:var(--ks-plain)] [--ks-chip:var(--ks-sun-chip)]",
  leaf: "ks-tint bg-(--ks-tint) [--ks-tint:var(--ks-leaf)] [--ks-chip:var(--ks-leaf-chip)]",
};

/** The round icon or number of a tinted card. Its colour is always light, so its ink is always dark. */
export const CHIP =
  "grid size-12 shrink-0 place-items-center rounded-full border-(length:--ui-border-width) border-black bg-(--ks-chip) text-on-primary";

/** One step on the way to the new video, each with a colour of its own. */
export function StepCard({ id, number, title, subtitle, tint, children }: {
  id?: string; number: string; title: string; subtitle?: string; tint: keyof typeof TINTS; children: ReactNode;
}) {
  return (
    <Card as="section" id={id} className={`scroll-mt-6 ${TINTS[tint]}`}>
      <CardContent className="flex flex-col gap-6 p-5 md:p-8">
        <Box className="flex items-center gap-4">
          <Box aria-hidden className={`${CHIP} font-display text-xl font-bold`}>
            {number}
          </Box>
          <Box className="min-w-0">
            <Heading level={2} size="xl">{title}</Heading>
            {subtitle && <Paragraph size="sm" isMuted>{subtitle}</Paragraph>}
          </Box>
        </Box>
        {children}
      </CardContent>
    </Card>
  );
}

/** A plain area on top of a step's colour. */
export const PANEL = "rounded-(--ui-radius-control) border-(length:--ui-border-width) border-black bg-surface p-5";

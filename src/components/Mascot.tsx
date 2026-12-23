import { Image } from "@dem-ui/core";
import { BASE_PATH } from "@/lib/site";

const SIZES = {
  wave: [520, 711], flip: [520, 711], work: [520, 711], oops: [520, 711],
  pink: [520, 711], sky: [520, 711], grape: [520, 711],
  talk: [820, 708], happy: [520, 622], sleep: [520, 624], "peek-face": [420, 296], avatar: [192, 192],
} as const;

export type MascotPose = keyof typeof SIZES;

/** Decorative: whatever it says is always in the text next to it. */
export function Mascot({ pose, className, isPreloaded = false }: {
  pose: MascotPose; className?: string; isPreloaded?: boolean;
}) {
  const [width, height] = SIZES[pose];
  return (
    <Image src={`${BASE_PATH}/mascot/${pose}.webp`} alt="" width={width} height={height} fit="contain"
      roundness="none" priority={isPreloaded} className={className} />
  );
}

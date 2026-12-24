/** Downloads from YouTube: how many each visitor may make, and how many the site pays for. */
const DOWNLOADS = 3;
/** Attempts without a file are free, but each one still wakes a container. */
const ATTEMPTS = 10;
const SITE_DOWNLOADS = 10;
const SITE_ATTEMPTS = 50;
/** What Cloudflare includes in the paid plan is enough for about 75. */
const MONTH_DOWNLOADS = 70;
/** The month of the limit starts on this day: the function was born on 24 December 2026. */
const FIRST_DAY = 24;
const AT_ONCE = 2;
/** Longer than any download may take, for the ones nobody closes. */
const SLOT = 20 * 60 * 1000;

interface Count { attempts: number; downloads: number }
interface Slot { who: string[]; until: number }
export interface Tally {
  day: string;
  site: number;
  siteAttempts: number;
  month: string;
  monthDownloads: number;
  counts: Record<string, Count>;
  /** The downloads going on now, by visitor. */
  slots: Record<string, Slot>;
}
export const EMPTY: Tally = { day: "", site: 0, siteAttempts: 0, month: "", monthDownloads: 0, counts: {}, slots: {} };

/** The first day of the month of the limit that `day` belongs to, such as "2026-12-24". */
export function monthOf(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - (date < FIRST_DAY ? 2 : 1), FIRST_DAY)).toISOString().slice(0, 10);
}

const NOTHING: Count = { attempts: 0, downloads: 0 };

/** Asks for a download. `who` is everything the visitor is known by; one of them at its limit is enough to refuse. */
export function take(tally: Tally, who: string[], owner: string, day: string, now: number): { tally: Tally; error?: string } {
  const slots = Object.fromEntries(Object.entries(tally.slots).filter(([, slot]) => slot.until > now));
  const month = monthOf(day);
  const monthDownloads = tally.month === month ? tally.monthDownloads : 0;
  const today: Tally = { ...(tally.day === day ? tally : EMPTY), day, slots, month, monthDownloads };
  const going = Object.keys(slots).length;
  if (slots[owner] || going >= AT_ONCE) return { tally: today, error: "youtubeBusy" };
  // The ones going on may still count.
  if (monthDownloads + going >= MONTH_DOWNLOADS) return { tally: today, error: "youtubeMonthLimit" };
  if (today.site + going >= SITE_DOWNLOADS || today.siteAttempts >= SITE_ATTEMPTS) return { tally: today, error: "youtubeSiteLimit" };
  const counts = who.map((name) => today.counts[name] ?? NOTHING);
  if (counts.some((c) => c.downloads >= DOWNLOADS || c.attempts >= ATTEMPTS)) return { tally: today, error: "youtubeLimit" };
  return {
    tally: {
      ...today,
      siteAttempts: today.siteAttempts + 1,
      counts: { ...today.counts, ...Object.fromEntries(who.map((name, i) => [name, { ...counts[i], attempts: counts[i].attempts + 1 }])) },
      slots: { ...slots, [owner]: { who, until: now + SLOT } },
    },
  };
}

/** Ends a download. Only one that gave a file counts; asking again changes nothing. */
export function settle(tally: Tally, owner: string, hasFile: boolean): Tally {
  const { [owner]: slot, ...slots } = tally.slots;
  if (!slot) return tally;
  if (!hasFile) return { ...tally, slots };
  const counted = slot.who.map((name) => {
    const count = tally.counts[name] ?? NOTHING;
    return [name, { ...count, downloads: count.downloads + 1 }];
  });
  return {
    ...tally, slots, site: tally.site + 1, monthDownloads: tally.monthDownloads + 1,
    counts: { ...tally.counts, ...Object.fromEntries(counted) },
  };
}

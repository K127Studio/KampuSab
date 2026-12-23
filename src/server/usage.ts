const DEFAULT_LIMIT = 5;

/** `KAMPUSAB_DAILY_LIMIT`, new videos a day for each visitor who uses the site's key; 0 means no limit. */
export function dailyLimit(): number {
  const value = process.env.KAMPUSAB_DAILY_LIMIT?.trim();
  const limit = value ? Number(value) : DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 0) return DEFAULT_LIMIT;
  return limit === 0 ? Infinity : limit;
}

/** The day in Cambodia, such as "2026-12-23". */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Phnom_Penh" }).format(new Date());

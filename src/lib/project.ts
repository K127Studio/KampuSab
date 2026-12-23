import type { CastMember, Line } from "@/core/translator";

export { seconds } from "@/core/ass";

export type ProjectStatus = "translating" | "ready" | "failed";

export interface ProjectLine extends Line {
  start: string;
  end: string;
  translated?: string;
  isReviewed: boolean;
  /** The translator's own rating, 1 to 5; 0 when it could not translate the line. */
  confidence?: number;
  /** Still uncertain after the second reading: worth a look by a person. */
  isDoubtful?: boolean;
}

export interface Project {
  id: string;
  /** Hash of the session it belongs to. Missing in projects older than sessions. */
  owner?: string;
  /** It has cost its owner one of the daily videos translated with the site's key. */
  tookTurn?: boolean;
  name: string;
  input: string;
  track: number;
  trackLanguage?: string;
  sourceLanguage: string;
  sourceAss: string;
  skipped: number;
  glossary: Record<string, string>;
  /** Names and people found by reading the whole track before translating. */
  cast?: CastMember[];
  /** Romaji lyrics were left out. Projects made before this existed number their lines with them. */
  skipsRomaji?: boolean;
  /** Placeholder Khmer, not a real translation. */
  isTest: boolean;
  /** Gemini models that translated it, in order of use. */
  models?: string[];
  /** Review was not asked for: the MKV is written as soon as the translation ends. */
  autoExport?: boolean;
  /** The current or last translation run, and how many lines were already done when it began. */
  run?: { startedAt: string; done: number; isRechecking?: boolean };
  status: ProjectStatus;
  error?: string;
  createdAt: string;
  lines: ProjectLine[];
  exports: { file: string; at: string }[];
}

export type ProjectView = Omit<Project, "sourceAss" | "owner"> & { sourceAss?: undefined; owner?: undefined };

export interface ProjectSummary
  extends Pick<Project, "id" | "name" | "status" | "createdAt" | "sourceLanguage" | "isTest"> {
  total: number;
  done: number;
  reviewed: number;
}

export const STATUS_VARIANT = { translating: "warning", ready: "success", failed: "danger" } as const;

/**
 * "23/12/2026, 20:10" in both languages: browsers may lack Khmer month names that the server has,
 * and the two must print the same text. The time zone is fixed for the same reason.
 */
export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Phnom_Penh",
  }).format(new Date(iso));

/** One "source = khmer" pair per row. */
export function parseGlossary(text: string): Record<string, string> {
  const pairs = text
    .split("\n")
    .map((row) => row.split("=").map((s) => s.trim()))
    .filter(([source, target]) => source && target);
  return Object.fromEntries(pairs.map(([source, target]) => [source, target]));
}

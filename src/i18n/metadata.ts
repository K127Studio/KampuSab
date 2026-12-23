import "server-only";
import type { Metadata } from "next";
import { BASE_PATH, ORIGIN } from "@/lib/site";
import type { Locale } from "./messages";
import { getI18n } from "./server";

/**
 * Title and description of every page, for search results, link previews and browser tabs. Search
 * engines have no language cookie and so read the Khmer ones: these also name the subject in English.
 */
const en = {
  home: {
    title: "KampuSab · AI Khmer Subtitle Translator for MKV Videos",
    description: "KampuSab translates subtitles to Khmer with AI. Pick an MKV video and get it back with a Khmer subtitle track. The original video and audio stay untouched.",
  },
  guide: {
    title: "How to Add Khmer Subtitles to an MKV · KampuSab",
    description: "Learn how KampuSab adds Khmer subtitles to MKV videos in four steps: choose, translate with Gemini AI, review and watch. Works with SRT, ASS and WebVTT tracks.",
  },
  projects: {
    title: "Your Khmer Subtitle Projects · KampuSab",
    description: "Your KampuSab projects: follow each Khmer subtitle translation, review the lines and save the video with both subtitles.",
  },
  review: {
    title: "Review Khmer Subtitles · KampuSab",
    description: "Review and correct the Khmer subtitles of your video in KampuSab, then save the video with both subtitles.",
  },
  terms: {
    title: "Terms of Use · KampuSab",
    description: "Terms of use of KampuSab, the AI Khmer subtitle translator: copyright, privacy, Google Gemini and responsibility for the videos you translate.",
  },
};
type Page = keyof typeof en;

const km: typeof en = {
  home: {
    title: "KampuSab · បកប្រែអក្សររត់ខ្មែរដោយ AI (Khmer Subtitles)",
    description: "KampuSab បកប្រែអក្សររត់វីដេអូ MKV ជាភាសាខ្មែរដោយ AI។ ជ្រើសរើសវីដេអូ រួចទទួលបាន MKV ថ្មីដែលមានអក្សររត់ខ្មែរ (Khmer subtitles) ដោយរក្សារូបភាព និងសំឡេងដើម។",
  },
  guide: {
    title: "របៀបដាក់អក្សររត់ខ្មែរក្នុងវីដេអូ MKV · KampuSab",
    description: "រៀនបន្ថែមអក្សររត់ខ្មែរ (Khmer subtitles) ក្នុងវីដេអូ MKV ជាមួយ KampuSab ក្នុងបួនជំហាន៖ ជ្រើសរើស បកប្រែដោយ Gemini AI ពិនិត្យ និងទស្សនា។ គាំទ្រ SRT, ASS និង WebVTT។",
  },
  projects: {
    title: "គម្រោងអក្សររត់ខ្មែររបស់អ្នក · KampuSab",
    description: "គម្រោងរបស់អ្នកក្នុង KampuSab៖ តាមដានការបកប្រែអក្សររត់ខ្មែរ ពិនិត្យឃ្លា និងរក្សាទុកវីដេអូដែលមានអក្សររត់ទាំងពីរ។",
  },
  review: {
    title: "ពិនិត្យអក្សររត់ខ្មែរ · KampuSab",
    description: "ពិនិត្យ និងកែអក្សររត់ខ្មែរនៃវីដេអូរបស់អ្នកក្នុង KampuSab រួចរក្សាទុកវីដេអូដែលមានអក្សររត់ទាំងពីរ។",
  },
  terms: {
    title: "លក្ខខណ្ឌប្រើប្រាស់ · KampuSab",
    description: "លក្ខខណ្ឌប្រើប្រាស់ KampuSab កម្មវិធីបកប្រែអក្សររត់ខ្មែរដោយ AI៖ សិទ្ធិអ្នកនិពន្ធ ឯកជនភាព Google Gemini និងការទទួលខុសត្រូវលើវីដេអូ។",
  },
};

const TEXTS: Record<Locale, typeof en> = { km, en };
/** What a visitor sees here is only theirs, so search engines have nothing to find. */
const PRIVATE: Page[] = ["projects", "review"];

/** Drawn by scripts/preview.html. */
const PREVIEW = { url: `${BASE_PATH}/preview.png`, width: 1200, height: 630, alt: "KampuSab: your videos, in Khmer" };

/** `video` names the page after a video, which tells its browser tab from the others. */
export async function pageMetadata(page: Page, video?: string): Promise<Metadata> {
  const { locale } = await getI18n();
  const { title: usual, description } = TEXTS[locale][page];
  const title = video ? `${video.replace(/\.mkv$/i, "")} · KampuSab` : usual;
  return {
    // Link previews need full addresses.
    metadataBase: new URL(ORIGIN),
    title,
    description,
    applicationName: "KampuSab",
    openGraph: {
      title, description, siteName: "KampuSab", type: "website", images: PREVIEW,
      locale: locale === "km" ? "km_KH" : "en_US",
    },
    twitter: { card: "summary_large_image", title, description, images: PREVIEW },
    robots: PRIVATE.includes(page) ? { index: false, follow: false } : undefined,
  };
}

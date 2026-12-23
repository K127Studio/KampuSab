<p align="center">
  <img src="public/mascot/wave.webp" alt="The KampuSab mascot, waving" width="180">
</p>

# KampuSab

**An AI Khmer subtitle translator for MKV videos.** KampuSab reads a subtitle track already in the file, translates it into Khmer with Google Gemini, lets you review every line, and writes a new MKV with the Khmer track added.

It is a web app that runs on your own computer. The video is never uploaded and never re-encoded: only the subtitle text is sent to Gemini.

**Contents:** [Features](#features) · [Getting started](#getting-started) · [How to use it](#how-to-use-it) · [Supported subtitles](#supported-subtitles) · [Gemini keys](#gemini-keys) · [Configuration](#configuration) · [Known limits](#known-limits) · [Privacy and safety](#privacy-and-safety) · [How it works](#how-it-works) · [Development](#development)

## Features

- **Original left untouched.** Video, audio and existing subtitles are copied as they are into a new file. No existing file is overwritten.
- **Consistent names.** Gemini first reads the whole track to settle names, genders and recurring terms. You can also give a glossary of fixed translations.
- **Whole sentences.** A sentence split over several subtitles is translated as one, then cut again in Khmer word order.
- **Second reading.** The least certain lines are read again, and those still uncertain are marked "Doubtful" for you.
- **Optional review.** Correct lines next to the original text, see the reading speed, filter what is left to check, then export again as often as you like.
- **Stop and resume.** Finished lines are saved as the work goes on, so a translation you stop, or that is interrupted, picks up where it left off.
- **Formatting kept.** Italics, bold, positions, colours and styles survive the translation.
- **Readable Khmer.** Lines are broken at word boundaries, and a Khmer font is attached to the MKV for players that support attached fonts.
- **Your key or a shared one.** Connect a Gemini key in the browser, or set one for everybody who uses the app, with a daily limit.
- **Khmer and English interface.** Khmer is the default.

## Requirements

- [Node.js](https://nodejs.org) 24 or later
- [FFmpeg](https://ffmpeg.org), with `ffmpeg` and `ffprobe` on the PATH
- A [Gemini API key](https://aistudio.google.com/apikey) from Google AI Studio. A free one is enough

The fonts are included: there is nothing else to install.

## Getting started

```sh
git clone https://github.com/K127Studio/KampuSab.git
cd KampuSab
npm install
npm run dev
```

Open <http://localhost:3000>, paste your Gemini key and press **Connect**. The app checks which of its models the key can use.

To set a key for the command line, or to share one between several browsers, use `.env` instead: see [Gemini keys](#gemini-keys).

## How to use it

1. **Choose how to translate.** Use the free videos left today, if the app has a shared key, or connect your own.
2. **Choose a video.** Pick an MKV or paste its path.
3. **Check the subtitle track.** The best one is already selected: full English dialogue is preferred over forced or "Signs & Songs" tracks.
4. **Set the options and start.** Leave the review off to get the new MKV as soon as the translation ends, or turn it on to check the lines first. In the glossary, write one pair per line: `original = khmer`.

An episode usually takes about 5 minutes. You can leave the page while the app keeps running, or press **Stop** and **Resume** later.

The new video appears next to the original as `<video> [KampuSab Kh subbed].mkv`, with Khmer as the default subtitle track.

While reviewing, marks such as `⟦0⟧` hold the place of italics and styles. Keep each one exactly once, around the matching Khmer words.

### Command line

The same engine, without the review. It needs `GEMINI_API_KEY` in `.env`.

```sh
npm run translate -- "path/to/ep01.mkv"
```

| Option | Meaning |
| --- | --- |
| `--track n` | Subtitle track number, from 0. Chosen automatically by default |
| `--out file.mkv` | Output file. By default, next to the original |
| `--fake` | Placeholder Khmer instead of Gemini, to try the app without a key. The default file name then ends in `[KampuSab TEST]` |

## Supported subtitles

| Format | Supported | Notes |
| --- | --- | --- |
| SRT, WebVTT | Yes | Converted to ASS for the Khmer track |
| ASS / SSA | Yes | Positions, colours and styles are kept |
| PGS, VobSub | No | These are images and would need text recognition |
| Burned into the video | No | They are part of the picture |

The source language is detected from the text, with the track's language tag as a fallback. Karaoke, drawings and song lyrics in romaji stay as they were.

## Gemini keys

| | Connected in the browser | Shared, in `.env` |
| --- | --- | --- |
| Used by | That browser only | The command line, and every browser without a key of its own |
| Daily limit | None from the app | 5 new videos a day for each browser. You can change it |
| Models | Automatic, or the one you prefer | `GEMINI_MODEL`, or the defaults |
| Kept in | An `HttpOnly` cookie, for 30 days | The `.env` file |

- A key connected in the browser is never written to disk by the app. It is in memory only while a translation runs.
- The day of the limit changes at midnight in Cambodia. Resuming, editing and exporting do not count, except when a video begun with a browser's own key goes on with the shared one.
- Google's own limits still apply to every key.

## Configuration

Every setting is optional. Copy `.env.example` to `.env`, which is not tracked by git, and restart the app after changing it.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GEMINI_API_KEY` | none | The shared key |
| `GEMINI_MODEL` | see [`src/core/gemini.ts`](src/core/gemini.ts) | Models for the shared key, separated by commas. The next takes over when one is overloaded or out of quota |
| `KAMPUSAB_DAILY_LIMIT` | `5` | New videos a day for each browser that uses the shared key. `0` means no limit |
| `KAMPUSAB_FONT_URL` | the included Noto Sans Khmer | Google Fonts link to another subtitle font |

To change the subtitle font, pick one that supports Khmer on [Google Fonts](https://fonts.google.com/?subset=khmer) and use the link to its page:

```ini
KAMPUSAB_FONT_URL=https://fonts.google.com/specimen/Battambang
```

It is downloaded once, kept in `data/fonts`, and attached to every new MKV.

## Known limits

- **A translation is a draft.** The **Doubtful** mark is a hint, not a guarantee: Gemini can be sure of a wrong translation too. The last word belongs to people who speak Khmer.
- **Consistency.** Names are settled at the start, but other recurring words and the way characters address each other can change from one batch of lines to the next.
- **Free keys.** Google may allow only a few requests a day for the best model, about one episode's worth. The app then goes on with the next model, and the quality can drop.
- **Speakers.** Most subtitle tracks do not say who is speaking, so the gender or tone of a line can be wrong.
- **Long lines.** Khmer often takes more room than English. The review shows which lines are hard to read in time.

## Privacy and safety

- **What is sent.** Subtitle text, speaker names and your glossary go to Google Gemini. With a free key, Google may use that text to improve its products. The video and audio never leave your computer.
- **Who sees a project.** Only the browser that created it. There is no login: a session cookie decides, so clearing cookies means losing access to the projects.
- **How long projects last.** They are saved in `data/projects`, not tracked by git. Those not opened for 30 days are deleted when a new one is created. Videos are never deleted.
- **Do not put the app online.** It can list folders and read and write videos on the computer it runs on, so it only answers requests addressed to `localhost`. Sessions separate projects, not access to files.

## How it works

1. `ffprobe` lists the tracks, and `ffmpeg` extracts the chosen one as ASS.
2. Formatting tags are replaced by numbered marks, so that the model cannot break them.
3. Gemini studies the whole track, then translates it in batches of whole sentences, with the preceding lines as context. One Zod schema tells it the shape of the answer and checks what comes back.
4. Every line is checked for missing marks, broken Khmer and letters of other alphabets. Sentences with a problem are asked again.
5. The least certain sentences get a second reading, together with the lines around them. A line that never comes back right is marked as doubtful, and does not stop the job.
6. Khmer has no spaces between words, so invisible break points are added for players to wrap the lines.
7. `ffmpeg` copies all the original streams into a new MKV and adds the Khmer track and its font.

## Development

Built with Next.js, React, TypeScript, Tailwind CSS and [Dem UI](https://github.com/K127Studio/Dem-UI).

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build and server |
| `npm test` | Tests. They need FFmpeg, but no key |
| `npm run typecheck` | Type check |
| `npm run lint` | Lint |

| Path | Contents |
| --- | --- |
| `src/core` | The engine, in plain TypeScript |
| `src/cli.ts` | The command line |
| `src/server` | Projects, sessions, connected keys, daily limit and server actions |
| `src/app`, `src/components` | The interface |
| `src/i18n/messages.ts` | Every text of the interface, in Khmer and English |
| `src/i18n/metadata.ts` | Title and description of every page, for search results and link previews |
| `tests` | Tests, run with Vitest |
| `src/proxy.ts` | Refuses any host but this computer, and gives each browser its session |
| `dem-ui.config.ts`, `src/app/globals.css` | Theme |
| `public/fonts` | The included fonts and their licences |
| `scripts/mascot.mjs` | Draws the mascot variants from `KampuCha.png` |

To support another Gemini model, first try it on real dialogue, then add it to `DEFAULT_MODELS` in `src/core/gemini.ts`.

When previewing with FFmpeg, do not use the `subtitles=` filter: it breaks Khmer shaping (dotted circles, detached subscripts). Extract the track and use `ass=` instead.

## Terms of use

Use KampuSab only with videos and subtitles that you own or have permission to translate. The full terms are in the app, at `/terms`, linked at the bottom of the side menu.

## Fonts

| Font | Used for | Licence |
| --- | --- | --- |
| Matcha Pro KH, by K127 Studio | Khmer text of the app | [SIL Open Font License 1.1](public/fonts/MatchaProKH-OFL.txt) |
| Noto Sans Khmer, by the Noto Project Authors | Subtitles | [SIL Open Font License 1.1](public/fonts/NotoSansKhmer-OFL.txt) |

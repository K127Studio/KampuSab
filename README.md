<p align="center">
  <img src="public/mascot/wave.webp" alt="The KampuSab mascot, waving" width="180">
</p>

# KampuSab

**An AI Khmer subtitle translator for MKV videos.** Choose a video with subtitles in English or another language. KampuSab reads them, translates them into Khmer with Google Gemini, and gives you back the same video with both subtitles: the original ones, and Khmer already on.

**Try it at <https://k127.dev/kampusab>.**

It is a web app, but the video is never uploaded and never re-encoded: the browser reads it on your device and adds the Khmer track there. Only the text of the subtitles is sent, to the app and to Gemini.

**Contents:** [Features](#features) · [Requirements](#requirements) · [Getting started](#getting-started) · [How to use it](#how-to-use-it) · [Supported subtitles](#supported-subtitles) · [Gemini keys](#gemini-keys) · [Configuration](#configuration) · [Known limits](#known-limits) · [Privacy and safety](#privacy-and-safety) · [Putting it online](#putting-it-online) · [How it works](#how-it-works) · [Development](#development) · [Terms of use](#terms-of-use) · [Licence](#licence) · [Fonts](#fonts)

## Features

- **Both subtitles in one video.** Khmer is added next to the original subtitles, so you can switch between them in the player.
- **Watch it at once.** A player in the page shows the video with the Khmer subtitles, the original ones or none, in full screen too. You can also choose the audio track and the speed.
- **Original left untouched.** You get a copy. Its video, audio and existing subtitles are the same as in your file.
- **Consistent names.** Gemini first reads the whole track to settle names, genders and recurring terms. You can also give a glossary of fixed translations.
- **Whole sentences.** A sentence split over several subtitles is translated as one, then cut again in Khmer word order.
- **Second reading.** The least certain lines are read again, and those still uncertain are marked "Doubtful" for you.
- **Optional review.** Correct lines next to the original text, see the reading speed, filter what is left to check, then save the video again as often as you like.
- **Stop and resume.** Finished lines are saved as the work goes on, so a translation you stop, or that is interrupted, picks up where it left off.
- **Formatting kept.** Italics, bold, positions, colours and styles survive the translation.
- **Readable Khmer.** Lines are broken at word boundaries, and a Khmer font is attached to the video for players that support attached fonts.
- **Your key or a shared one.** Connect a Gemini key in the browser, or set one for everybody who uses the app, with a daily limit.
- **Khmer and English interface.** Khmer is the default.

## Requirements

- [Node.js](https://nodejs.org) 24 or later
- A [Gemini API key](https://aistudio.google.com/apikey) from Google AI Studio. A free one is enough

The fonts are included. FFmpeg is needed only to run the tests.

## Getting started

To run the app on your computer:

```sh
git clone https://github.com/K127Studio/KampuSab.git
cd KampuSab
npm install
npm run dev
```

Open <http://localhost:3000/kampusab>, paste your Gemini key and press **Connect**. The app checks which of its models the key can use.

To set a key for the command line, or to share one between several browsers, use `.env` instead: see [Gemini keys](#gemini-keys).

## How to use it

1. **Choose how to translate.** Use the free videos left today, if the app has a shared key, or connect your own.
2. **Choose a video.** Pick an MKV on your device, or drag it onto the page.
3. **Check the subtitle track.** The best one is already selected: full English dialogue is preferred over forced or "Signs & Songs" tracks.
4. **Set the options and start.** Leave the review off to get the video as soon as the translation ends, or turn it on to check the lines first. In the glossary, write one pair per line: `original = khmer`.

An episode usually takes about 5 minutes. You can press **Stop** and **Resume** later. You can also close the page: the translation goes on, and the video is saved when you open the project again.

The result goes to your downloads as `<video> [KampuSab Kh subbed].mkv`, with Khmer as the default subtitle track. To download it again, open the project and press **Save the video**.

To see it without leaving the page, press **Watch now**. The player shows the subtitles with your latest corrections, and slightly larger Khmer than the saved file. On a phone the video is shown sideways, to fill the screen.

| Key | In the player |
| --- | --- |
| Space or `K` | Play, pause |
| `←` `→` | 10 seconds back, forward |
| `↑` `↓`, `M` | Volume, mute |
| `C` | Khmer subtitles on, off |
| `F`, `Esc` | Full screen, close |

**Projects** lists every video you have translated in this browser.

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

| | Connected in the browser | Shared by the site |
| --- | --- | --- |
| Used by | That browser only | The command line, and every browser without a key of its own |
| Daily limit | None from the app | 5 new videos a day for each browser. You can change it |
| Models | Automatic, or the one you prefer | `GEMINI_MODEL`, or the defaults |
| Kept in | An `HttpOnly` cookie, for 30 days | The `.env` file on a computer, a secret on Cloudflare |

- A key connected in the browser is never written to disk by the app. It is in memory only while a translation runs.
- The day of the limit changes at midnight in Cambodia. Resuming, editing and saving do not count, except when a video begun with a browser's own key goes on with the shared one.
- Google's own limits still apply to every key.

## Configuration

Every setting is optional. Copy `.env.example` to `.env`, which is not tracked by git, and restart the app after changing it. On Cloudflare the same settings are variables and secrets: see [Putting it online](#putting-it-online).

| Variable | Default | Meaning |
| --- | --- | --- |
| `GEMINI_API_KEY` | none | The shared key |
| `GEMINI_MODEL` | see [`src/core/gemini.ts`](src/core/gemini.ts) | Models for the shared key, separated by commas. The next takes over when one is overloaded or out of quota |
| `KAMPUSAB_YOUTUBE` | off | `on` accepts YouTube links. Only on Cloudflare: see [Putting it online](#putting-it-online) |
| `KAMPUSAB_DAILY_LIMIT` | `5` | New videos a day for each browser that uses the shared key. `0` means no limit |
| `KAMPUSAB_FONT_URL` | the included Noto Sans Khmer | Google Fonts link to another subtitle font |

To change the subtitle font, pick one that supports Khmer on [Google Fonts](https://fonts.google.com/?subset=khmer) and use the link to its page:

```ini
KAMPUSAB_FONT_URL=https://fonts.google.com/specimen/Battambang
```

It is downloaded when needed and attached to every video.

## Known limits

- **YouTube links.** YouTube often refuses requests that come from data centres, such as Cloudflare's. The app then says so, and does nothing to get around it: the visitor can try later or choose a file. Videos can last up to 60 minutes, at 1080p and 1.5 GB at most, and need subtitles. The automatic ones have more mistakes.
- **A translation is a draft.** The **Doubtful** mark is a hint, not a guarantee: Gemini can be sure of a wrong translation too. The last word belongs to people who speak Khmer.
- **Consistency.** Names are settled at the start, but other recurring words and the way characters address each other can change from one batch of lines to the next.
- **Free keys.** Google may allow only a few requests a day for the best model, about one episode's worth. The app then goes on with the next model, and the quality can drop.
- **Speakers.** Most subtitle tracks do not say who is speaking, so the gender or tone of a line can be wrong.
- **Videos chosen long ago.** The browser keeps a copy of the last 5 originals, for about 30 days, so that you can save them again. After that, or when it has no room, the app asks you to choose the file once more.
- **Watching in the browser.** The player does not convert the video, so the browser must know its format. H.264 with AAC or Opus works almost everywhere; H.265 depends on the device, and AC3 or DTS sound is often missing. The saved file opens in an app such as VLC.
- **Long lines.** Khmer often takes more room than English. The review shows which lines are hard to read in time.

## Privacy and safety

- **What is sent.** Subtitle text, speaker names and your glossary go to the app, which runs on Cloudflare, and to Google Gemini. With a free key, Google may use that text to improve its products. A video you choose from your device never leaves it.
- **YouTube links.** The video is prepared in a container on Cloudflare, which is deleted once the browser has the file, or a few minutes after the page is closed. The address of the visitor is kept only as a hash, until the next day's first download, to count the downloads.
- **Copies on your device.** The browser keeps the last 5 videos you chose in its own storage, where only this site can read them. Deleting a project deletes its copy, and so does clearing the site data.
- **Who sees a project.** Only the browser that created it. There is no login: a session cookie decides, so clearing cookies means losing access to the projects.
- **How long projects last.** They are saved on the server. Those not opened for 30 days are deleted.

## Putting it online

The app lives at <https://k127.dev/kampusab>, on [Cloudflare Workers](https://developers.cloudflare.com/workers/), through [OpenNext](https://opennext.js.org/cloudflare). The root of the domain sends visitors there until it has a site of its own.

```sh
npx wrangler login
npm run deploy   # with Docker running
npx wrangler secret put GEMINI_API_KEY
```

The last command asks for the shared key. It is needed only once, and only if you want to offer free videos. The other variables of [Configuration](#configuration) go under `vars` in `wrangler.jsonc`: the `.env` files are not published, and the build stops if one of their keys ends up in the worker.

- **Projects and translations.** Each visitor has a [Durable Object](https://developers.cloudflare.com/durable-objects/) of their own, with their projects inside. It stays awake until a translation ends, also when the page is closed.
- **Interrupted translations.** Publishing a new version stops the running ones. Finished lines are kept, and the visitor can press **Resume**.
- **YouTube links.** They need [Cloudflare Containers](https://developers.cloudflare.com/containers/), and so the paid Workers plan. Each visitor may download 3 videos a day, and the whole site 10 a day and 70 a month, from the 24th to the 23rd, two at a time. That is about what the plan includes; Cloudflare charges for what goes over it. The numbers are in [`src/server/tally.ts`](src/server/tally.ts). Set `KAMPUSAB_YOUTUBE` to `off` in `wrangler.jsonc` to turn them off. YouTube's terms do not allow downloading without permission, and whoever runs the site answers for offering it. When downloads start to fail, update `yt-dlp` in [`container/Dockerfile`](container/Dockerfile).
- **Plan.** The free Workers plan allows very little computing time for each request, and 50 requests to Google for each translation. If pages fail with error 1102, or long videos stop halfway, move to the paid plan.
- **Daily limit.** It counts browsers, not people: clearing the cookies starts a new count. What finally protects a shared key is Google's own limit on it, so use a free one.
- **Another address.** Change `ORIGIN` and `BASE_PATH` in [`src/lib/site.ts`](src/lib/site.ts), and `routes` in `wrangler.jsonc`.

`npm run preview` runs the same worker on your computer. The app also works on any server with Node.js and a disk, with `npm run build` and `npm start`: projects are then files in `data`.

## How it works

1. The browser reads the MKV on the visitor's device, lists its tracks and turns the chosen one into ASS. Only this text is sent.
2. Formatting tags are replaced by numbered marks, so that the model cannot break them.
3. Gemini studies the whole track, then translates it in batches of whole sentences, with the preceding lines as context. One Zod schema tells it the shape of the answer and checks what comes back.
4. Every line is checked for missing marks, broken Khmer and letters of other alphabets. Sentences with a problem are asked again.
5. The least certain sentences get a second reading, together with the lines around them. A line that never comes back right is marked as doubtful, and does not stop the job.
6. Khmer has no spaces between words, so invisible break points are added for players to wrap the lines.
7. The browser adds the Khmer track and its font to the MKV: each line goes next to its moment of the video, and the index is written again. Everything else is the original, byte for byte.
8. The player reads the original from the device and moves its pictures and sound into fragmented MP4 while it plays, without re-encoding ([Mediabunny](https://mediabunny.dev)). [JASSUB](https://github.com/ThaUnknown/jassub) draws the subtitles over it.

## Development

Built with Next.js, React, TypeScript, Tailwind CSS and [Dem UI](https://github.com/K127Studio/Dem-UI).

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build and server |
| `npm run preview` | The app in Cloudflare's runtime, on your computer |
| `npm run deploy` | Publishes the app |
| `npm test` | Tests. They need FFmpeg, but no Gemini key |
| `npm run typecheck` | Type check |
| `npm run lint` | Lint |

| Path | Contents |
| --- | --- |
| `src/core` | The engine, in plain TypeScript |
| `src/cli.ts` | The command line |
| `src/core/matroska.ts`, `src/core/ebml.ts` | Reading and writing MKV files, in the browser and on the command line |
| `src/lib/video.ts` | The copies of the videos kept by the browser, and the downloads |
| `src/components/Player.tsx`, `src/lib/film.ts` | The player, and what feeds it from an MKV |
| `public/jassub`, `scripts/subtitle-renderer.mjs` | The subtitle renderer of the player, and the script that prepares it. Run it after updating `jassub` |
| `src/server` | Projects, sessions, connected keys, daily limit and server actions |
| `src/app`, `src/components` | The interface |
| `src/i18n/messages.ts` | Every text of the interface, in Khmer and English |
| `src/i18n/metadata.ts` | Title and description of every page, for search results and link previews |
| `tests` | Tests, run with Vitest |
| `src/worker.ts`, `src/server/visitor.ts` | The entry on Cloudflare, and the Durable Object of each visitor |
| `container` | The program that prepares a video from a YouTube link, with `yt-dlp` and FFmpeg |
| `src/server/youtube.ts`, `src/server/downloader.ts`, `src/server/tally.ts` | The way to it: requests, the Durable Object of each download, daily limits |
| `src/lib/youtube.ts`, `src/lib/download.ts` | Reading the link, and receiving the file in the browser |
| `src/server/library.ts` | Projects and translations, the same on Cloudflare and on a computer |
| `src/middleware.ts` | Gives each browser its session |
| `src/lib/site.ts` | The address the app lives at |
| `dem-ui.config.ts`, `src/app/globals.css` | Theme |
| `public/fonts` | The included fonts and their licences |
| `scripts/crosses.mjs` | Draws the pattern at the bottom of the pages |
| `scripts/preview.html` | The picture of shared links, `public/preview.png` |
| `scripts/mascot.mjs` | Draws the mascot variants from `KampuSab.png` |

To support another Gemini model, first try it on real dialogue, then add it to `DEFAULT_MODELS` in `src/core/gemini.ts`.

When previewing with FFmpeg, do not use the `subtitles=` filter: it breaks Khmer shaping (dotted circles, detached subscripts). Extract the track and use `ass=` instead.

## Terms of use

Use KampuSab only with videos and subtitles that you own or have permission to translate. The full terms are in the app, at `/kampusab/terms`, linked at the bottom of the side menu.

## Licence

The code is released under the [MIT License](LICENSE). The fonts keep their own licences, and so do the libraries of the player: Mediabunny is under the MPL 2.0, and JASSUB contains parts under the LGPL 2.1 or later.

## Fonts

| Font | Used for | Licence |
| --- | --- | --- |
| Matcha Pro KH, by K127 Studio | Khmer text of the app | [SIL Open Font License 1.1](public/fonts/MatchaProKH-OFL.txt) |
| Noto Sans Khmer, by the Noto Project Authors | Subtitles | [SIL Open Font License 1.1](public/fonts/NotoSansKhmer-OFL.txt) |

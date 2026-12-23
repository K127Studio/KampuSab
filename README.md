<p align="center">
  <img src="public/mascot/wave.webp" alt="KampuCha, the KampuSab mascot, waving" width="180">
</p>

# KampuSab

**Add Khmer subtitles to your MKV videos.** KampuSab reads a subtitle track already in the file, translates it into Khmer with Google Gemini, lets you review every line, and writes a new MKV with the Khmer track added.

It is a web app that runs on your own computer. The video is never uploaded and never re-encoded: only the subtitle text is sent to Gemini.

## Features

- **Original left untouched.** Video, audio and existing subtitles are copied as they are into a new file. No existing file is overwritten.
- **Optional review.** Correct lines next to the original text, see the reading speed, filter what is left to check, then export again as often as you like.
- **Consistent names.** Gemini first reads the whole track to settle names, genders and recurring terms. You can also give a glossary of fixed translations.
- **Whole sentences.** A sentence split over several subtitles is translated as one, then cut again in Khmer word order.
- **Second reading.** The least certain lines are read again, and those still uncertain are marked "Doubtful" for you.
- **Formatting kept.** Italics, bold, positions, colours and styles survive the translation.
- **Readable Khmer.** Lines are broken at word boundaries, and a Khmer font is attached to the MKV, so it looks right in players that support attached fonts.
- **Stop and resume.** Finished lines are saved as the work goes on, so a translation you stop, or that is interrupted, picks up where it left off.
- **Khmer and English interface.** Khmer is the default.

## Requirements

- [Node.js](https://nodejs.org) 24 or later
- [FFmpeg](https://ffmpeg.org), with `ffmpeg` and `ffprobe` on the PATH
- A [Gemini API key](https://aistudio.google.com/apikey). Without one the app runs in test mode

The fonts are included: there is nothing to install.

## Getting started

```sh
git clone https://github.com/K127Studio/KampuSab.git
cd KampuSab
npm install
```

Copy `.env.example` to `.env` and put your Gemini key in it:

```ini
GEMINI_API_KEY=your-key
```

Start the app and open <http://localhost:3000>:

```sh
npm run dev
```

## How to use it

1. **Choose a video.** Browse to an MKV or paste its path.
2. **Check the subtitle track.** The best one is already selected: full English dialogue is preferred over forced or "Signs & Songs" tracks.
3. **Add a glossary, if you need one.** One pair per line, written `original = khmer`.
4. **Decide about the review.** Leave it off to get the new MKV as soon as the translation ends, or turn it on to check the lines first.
5. **Start.** An episode usually takes about 5 minutes. You can leave the page while the app keeps running, or press **Stop** and **Resume** later: finished lines are kept.

The new video appears next to the original as `<video> [KampuSab Kh subbed].mkv`, with Khmer as the default subtitle track.

While reviewing, marks such as `⟦0⟧` hold the place of italics and styles. Keep each one exactly once, around the matching Khmer words.

The **Doubtful** mark is a hint, not a guarantee: Gemini can be sure of a wrong translation too. A machine translation is a draft, and the last word belongs to people who speak Khmer.

### Command line

The same engine, without the review:

```sh
npm run translate -- "path/to/ep01.mkv"
```

| Option | Meaning |
| --- | --- |
| `--track n` | Subtitle track number, from 0. Chosen automatically by default |
| `--out file.mkv` | Output file. By default, next to the original |
| `--fake` | Placeholder Khmer instead of Gemini, for testing |

## Supported subtitles

| Format | Supported | Notes |
| --- | --- | --- |
| SRT, WebVTT | Yes | Converted to ASS for the Khmer track |
| ASS / SSA | Yes | Positions, colours and styles are kept |
| PGS, VobSub | No | These are images and would need text recognition |
| Burned into the video | No | They are part of the picture |

The source language is detected from the text, with the track's language tag as a fallback. Karaoke, drawings and song lyrics in romaji stay as they were.

## Configuration

All settings go in `.env`, which is not tracked by git.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GEMINI_API_KEY` | none | Your Gemini key |
| `GEMINI_MODEL` | see [`src/core/gemini.ts`](src/core/gemini.ts) | One or more models, separated by commas. The next takes over when one is overloaded or out of quota |
| `KAMPUSAB_FONT_URL` | the included Noto Sans Khmer | Google Fonts link to another font for the subtitles |

### Using another subtitle font

Pick a font that supports Khmer on [Google Fonts](https://fonts.google.com/?subset=khmer) and put the link to its page in `.env`:

```ini
KAMPUSAB_FONT_URL=https://fonts.google.com/specimen/Battambang
```

The font is downloaded once, kept in `data/fonts`, and attached to every new MKV. Restart the app after changing it.

### Test mode

Without a key, the app writes placeholder Khmer that is not a translation. The file name then says `[KampuSab TEST]`. The command line needs `--fake` for this.

## Privacy

- Subtitle text, speaker names and your glossary are sent to Google Gemini. The video and audio never leave your computer.
- Projects are saved as JSON in `data/projects`, which is not tracked by git. Deleting a project does not touch your videos.
- The app reads and writes files on your computer, so it only answers requests from the same computer. Do not expose it to a network.

## How it works

1. `ffprobe` lists the tracks, and `ffmpeg` extracts the chosen one as ASS.
2. Formatting tags are replaced by numbered marks, so that the model cannot break them.
3. Gemini studies the whole track, then translates it in batches of whole sentences, with the preceding lines as context.
4. Every line is checked for missing marks, broken Khmer and letters of other alphabets. Sentences with a problem are asked again.
5. The least certain sentences get a second reading, together with the lines around them. A line that never comes back right is marked as doubtful, and does not stop the job.
6. Khmer has no spaces between words, so invisible break points are added for players to wrap the lines.
7. `ffmpeg` copies all the original streams into a new MKV and adds the Khmer track and its font.

## Development

Built with Next.js, React, TypeScript, Tailwind CSS and Dem UI.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build and server |
| `npm test` | Tests |
| `npm run typecheck` | Type check |
| `npm run lint` | Lint |

| Path | Contents |
| --- | --- |
| `src/core` | The engine, in plain TypeScript |
| `public/fonts` | The included fonts and their licences |
| `src/cli.ts` | The command line |
| `src/server` | Saved projects and server actions |
| `src/app`, `src/components` | The interface |
| `src/i18n/messages.ts` | Every text of the interface, in Khmer and English |
| `src/proxy.ts` | Refuses any host but this computer |
| `dem-ui.config.ts`, `src/app/globals.css` | Theme |
| `scripts/mascot.mjs` | Draws the mascot variants from `KampuCha.png` |

When previewing with FFmpeg, do not use the `subtitles=` filter: it breaks Khmer shaping (dotted circles, detached subscripts). Extract the track and use `ass=` instead.

## Fonts

| Font | Used for | Licence |
| --- | --- | --- |
| Matcha Pro KH, by K127 Studio | Khmer text of the app | [SIL Open Font License 1.1](public/fonts/MatchaProKH-OFL.txt) |
| Noto Sans Khmer, by the Noto Project Authors | Subtitles | [SIL Open Font License 1.1](public/fonts/NotoSansKhmer-OFL.txt) |

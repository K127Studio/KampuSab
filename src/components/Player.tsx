"use client";

import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { Box, Paragraph, Strong, Text } from "@dem-ui/core";
import JASSUB from "jassub";
import {
  Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, Settings2, Volume2, VolumeX, X,
} from "lucide-react";
import { enlargeKhmer } from "@/core/ass";
import { BUNDLED_FONT } from "@/core/font";
import { readSubtitles } from "@/core/matroska";
import { useI18n } from "@/i18n/client";
import { errorText, languageName } from "@/i18n/messages";
import { type AudioTrack, Film } from "@/lib/film";
import { BASE_PATH } from "@/lib/site";
import { khmerFont, isUnreadable } from "@/lib/video";
import { khmerTrack } from "@/server/actions";
import { Mascot } from "./Mascot";

/** Made by scripts/subtitle-renderer.mjs. The worker needs whole addresses. */
const rendererFiles = () => {
  const at = (name: string) => new URL(`${BASE_PATH}/jassub/${name}`, location.origin).href;
  return {
    workerUrl: at("worker.js"),
    wasmUrl: at("jassub-worker.wasm"), wasmWorkerUrl: at("jassub-worker.js"),
    modernWasmUrl: at("jassub-worker-modern.wasm"), modernWasmWorkerUrl: at("jassub-worker-modern.js"),
  };
};
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SKIP = 10;
/** Khmer letters look smaller than Latin ones of the same size. */
const KHMER_SIZE = 1.25;
const IDLE = 3000;
type Subtitles = "khmer" | "original" | "off";

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const parts = [Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0"));
  return [...(s >= 3600 ? [Math.floor(s / 3600)] : []), ...parts].join(":");
};
/** Safari on iPhone has no full screen for a page, only for a bare video, without these subtitles. */
const canFill = () => typeof document !== "undefined" && document.fullscreenEnabled;

function Control({ label, onClick, isOn, children }: { label: string; onClick: () => void; isOn?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} aria-expanded={isOn} onClick={onClick}
      className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg outline-offset-2 outline-white hover:bg-white/20 focus-visible:outline-2 ${isOn ? "bg-white/20" : ""}`}>
      {children}
    </button>
  );
}

interface OptionsProps<T> {
  title: string;
  options: { value: T; name: string; isDisabled?: boolean }[];
  chosen: T | undefined;
  onChoose: (value: T) => void;
}
function Options<T extends string | number>({ title, options, chosen, onChoose }: OptionsProps<T>) {
  return (
    <Box role="group" aria-label={title} className="flex flex-col gap-2">
      <Strong className="text-sm">{title}</Strong>
      <Box className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button type="button" key={o.value} aria-pressed={o.value === chosen} disabled={o.isDisabled} onClick={() => onChoose(o.value)}
            className={`min-h-10 cursor-pointer rounded-lg border-2 px-3 py-1 text-left text-sm font-bold outline-offset-2 outline-white focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-40 ${
              o.value === chosen ? "border-black bg-primary text-on-primary" : "border-white/40 hover:bg-white/20"}`}>
            {o.name}
          </button>
        ))}
      </Box>
    </Box>
  );
}

export interface PlayerProps {
  projectId: string;
  /** The original video; the subtitles come from the project, with the latest corrections. */
  file: File;
  title: string;
  /** Subtitle track the translation was made from, and its language. */
  track: number;
  sourceLanguage: string;
  onClose: () => void;
}

export default function Player({ projectId, file, title, track, sourceLanguage, onClose }: PlayerProps) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const film = useRef<Film>(undefined);
  const renderer = useRef<JASSUB>(undefined);
  const texts = useRef<{ khmer?: string; original?: Promise<string> }>({});
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [audio, setAudio] = useState<number>();
  const [subtitles, setSubtitles] = useState<Subtitles>("khmer");
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [isPaused, setIsPaused] = useState(true);
  const [isWaiting, setIsWaiting] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [isFull, setIsFull] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isTall, setIsTall] = useState(false);
  const [error, setError] = useState<string>();
  /** Last sign of life: the controls hide some seconds after it. */
  const [awake, setAwake] = useState(0);
  const [isIdle, setIsIdle] = useState(false);
  const stir = () => { setIsIdle(false); setAwake((n) => n + 1); };
  const areControlsHidden = isIdle && !isPaused && !isMenuOpen && !error;

  const fail = (e: unknown) => {
    console.error(e);
    setIsWaiting(false);
    setError(isUnreadable(e) ? "unreadable" : e instanceof Error && !(e instanceof DOMException) ? e.message : "cannotPlay");
  };
  const failToOpen = useEffectEvent(fail);

  useEffect(() => {
    let isHere = true;
    const element = video.current!;
    dialog.current!.showModal();
    void (async () => {
      const [opened, khmer] = await Promise.all([Film.open(file), khmerTrack(projectId)]);
      if (!isHere) return opened.close();
      film.current = opened;
      if (!khmer.ok) throw new Error(khmer.error);
      const font = await khmerFont(khmer.data.font);
      if (!isHere) return;
      setAudioTracks(opened.audioTracks);
      setDuration(opened.duration);
      const first = opened.audioTracks.findIndex((a) => a.isPlayable);
      const chosen = first < 0 ? undefined : first;
      setAudio(chosen);
      // A server still running the version before this one does not name the family.
      const family = khmer.data.font.family ?? BUNDLED_FONT.family;
      const content = enlargeKhmer(khmer.data.content, family, KHMER_SIZE);
      texts.current.khmer = content;
      renderer.current = new JASSUB({
        video: element, subContent: content, fonts: [font], defaultFont: family.toLowerCase(),
        // Asking for the fonts of the device would show a permission request.
        queryFonts: false,
        ...rendererFiles(),
      });
      // A film without its subtitles is not what was asked for: say so instead of playing on.
      renderer.current.ready.catch((e) => { if (isHere) failToOpen(e); });
      await opened.attach(element, chosen, (e) => failToOpen(e));
      // Without a recent click the browser may refuse: the Play button is there.
      if (isHere) await element.play().catch(() => undefined);
    })().catch((e) => { if (isHere) failToOpen(e); });
    return () => {
      isHere = false;
      film.current?.close();
      film.current = undefined;
      void renderer.current?.destroy().catch(() => undefined);
      renderer.current = undefined;
      texts.current = {};
      element.removeAttribute("src");
      element.load();
    };
  }, [file, projectId]);

  useEffect(() => {
    const timer = setTimeout(() => setIsIdle(true), IDLE);
    return () => clearTimeout(timer);
  }, [awake]);

  useEffect(() => {
    const changed = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);

  async function fill() {
    if (document.fullscreenElement) return document.exitFullscreen();
    await dialog.current!.querySelector("[data-player]")!.requestFullscreen();
    // Only Android turns the screen by itself; elsewhere the style sheet turns the player.
    const orientation = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
    if (!isTall) await orientation.lock?.("landscape").catch(() => undefined);
  }
  // A phone goes straight to full screen, while the tap on "Watch now" still counts as permission.
  const fillPhone = useEffectEvent(() => {
    if (canFill() && matchMedia("(pointer: coarse)").matches) void fill().catch(() => undefined);
  });
  useEffect(() => fillPhone(), []);

  const toggle = () => {
    const element = video.current!;
    if (error) return;
    if (element.paused) void element.play().catch(() => undefined);
    else element.pause();
  };
  const goTo = (at: number) => {
    const to = Math.min(Math.max(0, at), Math.max(0, duration - 0.1));
    video.current!.currentTime = to;
    setTime(to);
  };
  const setLoudness = (to: number) => {
    const level = Math.min(1, Math.max(0, to));
    video.current!.volume = level;
    video.current!.muted = level === 0;
  };
  const mute = () => {
    const element = video.current!;
    if (element.muted && element.volume === 0) element.volume = 0.5;
    element.muted = !element.muted;
  };
  function chooseSpeed(to: number) {
    setSpeed(to);
    video.current!.playbackRate = to;
  }
  function chooseAudio(index: number) {
    setAudio(index);
    film.current?.setAudio(index);
  }
  async function chooseSubtitles(to: Subtitles) {
    setSubtitles(to);
    const shown = renderer.current;
    if (!shown) return;
    try {
      await shown.ready;
      if (to === "off") await shown.renderer.freeTrack();
      else if (to === "khmer") await shown.renderer.setTrack(texts.current.khmer!);
      else {
        texts.current.original ??= (async () => {
          const [text, fonts] = await Promise.all([readSubtitles(file, track), film.current!.fonts()]);
          await shown.renderer.addFonts(fonts);
          return text;
        })();
        await shown.renderer.setTrack(await texts.current.original);
      }
      await shown.resize(true);
    } catch (e) {
      if (renderer.current === shown) fail(e);
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    stir();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { target, key } = event;
    const isOnButton = target instanceof HTMLButtonElement;
    const isOnSlider = target instanceof HTMLInputElement;
    const act = {
      " ": isOnButton ? undefined : toggle,
      k: toggle,
      ArrowLeft: isOnSlider ? undefined : () => goTo(video.current!.currentTime - SKIP),
      ArrowRight: isOnSlider ? undefined : () => goTo(video.current!.currentTime + SKIP),
      ArrowUp: isOnSlider ? undefined : () => setLoudness(volume + 0.1),
      ArrowDown: isOnSlider ? undefined : () => setLoudness(volume - 0.1),
      m: mute,
      f: () => { if (canFill()) void fill().catch(() => undefined); },
      c: () => void chooseSubtitles(subtitles === "off" ? "khmer" : "off"),
    }[key.length === 1 ? key.toLowerCase() : key];
    if (!act) return;
    event.preventDefault();
    act();
  }

  const audioName = (a: AudioTrack, i: number) =>
    [a.language === "und" ? `${t.player.audio} ${i + 1}` : languageName(t, a.language), a.name].filter(Boolean).join(" · ");

  return (
    // The close event can come late, and the sound would go on until then: Escape closes directly.
    <dialog ref={dialog} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={onClose} onKeyDown={onKeyDown}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-[#000] p-0 text-white backdrop:bg-[#000]">
      <Box data-player="" data-tall={isTall || undefined} onPointerMove={stir} onPointerDown={stir}
        className={`ks-player overflow-hidden bg-[#000] ${areControlsHidden ? "cursor-none" : ""}`}>
        <video ref={video} playsInline className="absolute inset-0 size-full"
          // A tap on a phone only shows the controls; a click pauses.
          onClick={() => { if (isMenuOpen) setIsMenuOpen(false); else if (matchMedia("(pointer: fine)").matches) toggle(); }}
          onLoadedMetadata={(e) => setIsTall(e.currentTarget.videoHeight > e.currentTarget.videoWidth)}
          // The end of the picture, which can come before the one written in the file.
          onDurationChange={(e) => { if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration); }}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onPlay={() => { setIsPaused(false); stir(); }} onPause={() => setIsPaused(true)}
          onWaiting={() => setIsWaiting(true)} onSeeking={() => setIsWaiting(true)}
          onPlaying={() => setIsWaiting(false)} onCanPlay={() => setIsWaiting(false)} onSeeked={() => setIsWaiting(false)}
          onVolumeChange={(e) => { setVolume(e.currentTarget.volume); setIsMuted(e.currentTarget.muted); }}
          onError={(e) => { if (e.currentTarget.src && e.currentTarget.error) fail(e.currentTarget.error); }} />

        {isWaiting && !error && (
          <Box role="status" className="pointer-events-none absolute inset-0 grid place-items-center">
            <Box className="size-14 animate-spin rounded-full border-4 border-white/30 border-t-white" />
            <Text className="sr-only">{t.player.loading}</Text>
          </Box>
        )}
        {error && (
          <Box role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-16 text-center">
            <Mascot pose="oops" className="h-32 w-auto" />
            <Paragraph className="max-w-xl text-white">{errorText(t, error)}</Paragraph>
          </Box>
        )}

        <Box className={`absolute inset-x-0 top-0 flex items-center gap-3 bg-linear-to-b from-[#000]/80 to-transparent p-3 pb-10 transition-opacity ${areControlsHidden ? "pointer-events-none opacity-0" : ""}`}>
          <Strong className="min-w-0 flex-1 truncate pl-2">{title}</Strong>
          <Control label={t.player.close} onClick={onClose}><X aria-hidden /></Control>
        </Box>

        {isMenuOpen && (
          <Box className="absolute right-3 bottom-28 z-10 flex max-h-[calc(100%-8rem)] w-96 max-w-[calc(100%-1.5rem)] flex-col gap-4 overflow-y-auto rounded-xl border-2 border-white/30 bg-[#000]/90 p-4">
            <Options title={t.player.subtitles} chosen={subtitles} onChoose={chooseSubtitles} options={[
              { value: "khmer", name: t.languages.khm },
              { value: "original", name: languageName(t, sourceLanguage) },
              { value: "off", name: t.player.off },
            ]} />
            {audioTracks.length > 0 && (
              <Options title={t.player.audio} chosen={audio} onChoose={chooseAudio}
                options={audioTracks.map((a, i) => ({ value: i, name: audioName(a, i), isDisabled: !a.isPlayable }))} />
            )}
            {audioTracks.some((a) => !a.isPlayable) && <Paragraph size="sm" className="text-white/80">{t.player.silent}</Paragraph>}
            <Options title={t.player.speed} chosen={speed} onChoose={chooseSpeed}
              options={SPEEDS.map((s) => ({ value: s, name: `${s}×` }))} />
          </Box>
        )}

        <Box className={`absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-linear-to-t from-[#000]/85 to-transparent px-4 pt-12 pb-3 transition-opacity ${areControlsHidden ? "pointer-events-none opacity-0" : ""}`}>
          <input type="range" aria-label={t.player.position} aria-valuetext={clock(time)} className="ks-range h-6 w-full"
            min={0} max={duration || 1} step={1} value={time} onChange={(e) => goTo(Number(e.target.value))} />
          <Box className="flex items-center gap-1">
            <Control label={isPaused ? t.player.play : t.player.pause} onClick={toggle}>
              {isPaused ? <Play aria-hidden fill="currentColor" /> : <Pause aria-hidden fill="currentColor" />}
            </Control>
            <Control label={t.player.back(SKIP)} onClick={() => goTo(video.current!.currentTime - SKIP)}><RotateCcw aria-hidden /></Control>
            <Control label={t.player.ahead(SKIP)} onClick={() => goTo(video.current!.currentTime + SKIP)}><RotateCw aria-hidden /></Control>
            <Control label={isMuted ? t.player.unmute : t.player.mute} onClick={mute}>
              {isMuted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
            </Control>
            {/* A phone has its own buttons for the volume, and iPhones ignore this one. */}
            <input type="range" aria-label={t.player.volume} className="ks-range h-6 w-24 pointer-coarse:hidden"
              min={0} max={1} step={0.05} value={isMuted ? 0 : volume} onChange={(e) => setLoudness(Number(e.target.value))} />
            <Text className="ml-2 text-sm whitespace-nowrap tabular-nums">{clock(time)} / {clock(duration)}</Text>
            <Box className="flex-1" />
            <Control label={t.player.settings} isOn={isMenuOpen} onClick={() => setIsMenuOpen(!isMenuOpen)}><Settings2 aria-hidden /></Control>
            {canFill() && (
              <Control label={isFull ? t.player.shrink : t.player.fill} onClick={() => void fill().catch(() => undefined)}>
                {isFull ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
              </Control>
            )}
          </Box>
        </Box>
      </Box>
    </dialog>
  );
}

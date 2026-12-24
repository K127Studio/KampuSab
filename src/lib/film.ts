import {
  ALL_FORMATS, AppendOnlyStreamTarget, AttachedFile, BlobSource, EncodedAudioPacketSource, EncodedPacketSink,
  EncodedVideoPacketSource, Input, type InputAudioTrack, type InputVideoTrack, Mp4OutputFormat, Output,
} from "mediabunny";

/**
 * Plays an MKV in a <video> element. Browsers do not agree on opening MKV, and none lets the page change
 * its audio track, so the packets are moved into fragmented MP4 as they are needed, without re-encoding.
 */

/** Seconds kept ready ahead of the picture, and behind it. */
const AHEAD = 30;
const BEHIND = 20;

export interface AudioTrack {
  language: string;
  name: string;
  /** This browser can play it. */
  isPlayable: boolean;
}

/** iPhones only have the managed kind. */
const mediaSource = () =>
  (globalThis as { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource ?? globalThis.MediaSource;

/** Matroska may call H.265 "hev1", while the MP4 made here is "hvc1", the only one Safari accepts. */
const mp4Codec = (codec: string | null) => codec?.replace(/^hev1/, "hvc1");
const mimeOf = (codecs: (string | undefined)[]) => `video/mp4; codecs="${codecs.filter(Boolean).join(",")}"`;

const settled = (target: EventTarget, names: string[], signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      names.forEach((name) => target.removeEventListener(name, done));
      signal.removeEventListener("abort", done);
      resolve();
    };
    names.forEach((name) => target.addEventListener(name, done));
    signal.addEventListener("abort", done);
    if (signal.aborted) done();
  });

export class Film {
  private source?: MediaSource;
  private buffer?: SourceBuffer;
  private mime = "";
  private url?: string;
  private run = new AbortController();
  /** One change at a time: a source buffer refuses work while it is busy. */
  private last: Promise<void> = Promise.resolve();
  private readonly closed = new AbortController();

  private constructor(
    private readonly input: Input,
    private readonly video: InputVideoTrack,
    private readonly videoCodec: string,
    private readonly audio: { track: InputAudioTrack; codec?: string }[],
    readonly audioTracks: AudioTrack[],
    readonly duration: number,
  ) {}

  static async open(file: Blob): Promise<Film> {
    const Source = mediaSource();
    if (!Source) throw new Error("cannotPlay");
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const video = await input.getPrimaryVideoTrack();
      const codec = mp4Codec(video && await video.getCodecParameterString());
      if (!video || !codec || !Source.isTypeSupported(mimeOf([codec]))) throw new Error("cannotPlay");
      const audio = await Promise.all((await input.getAudioTracks()).map(async (track) => ({
        track, codec: (await track.getCodec()) ? mp4Codec(await track.getCodecParameterString()) : undefined,
      })));
      const tracks = await Promise.all(audio.map(async ({ track, codec: sound }) => ({
        language: await track.getLanguageCode(),
        name: (await track.getName()) ?? "",
        isPlayable: !!sound && Source.isTypeSupported(mimeOf([codec, sound])),
      })));
      const duration = await input.getDurationFromMetadata() ?? await input.computeDuration();
      return new Film(input, video, codec, audio, tracks, duration);
    } catch (error) {
      input.dispose();
      throw error;
    }
  }

  /** The fonts inside the MKV, for its own subtitles. */
  async fonts(): Promise<Uint8Array[]> {
    const { raw } = await this.input.getMetadataTags();
    return Object.values(raw ?? {}).filter((f) => f instanceof AttachedFile)
      .filter((f) => /font|truetype|opentype/i.test(f.mimeType ?? "") || /\.(ttf|otf|ttc)$/i.test(f.name ?? ""))
      .map((f) => f.data);
  }

  /** Connects the film to the element. `audio` is a position in `audioTracks`; undefined is silence. */
  async attach(element: HTMLVideoElement, audio: number | undefined, onError: (error: unknown) => void) {
    const { signal } = this.closed;
    const source = this.source = new (mediaSource())();
    // Required by the managed kind.
    element.disableRemotePlayback = true;
    this.url = URL.createObjectURL(source);
    element.src = this.url;
    await settled(source, ["sourceopen"], signal);
    if (signal.aborted) return;
    source.duration = this.duration;
    this.mime = this.mimeFor(audio);
    this.buffer = source.addSourceBuffer(this.mime);
    let sound = audio;
    const start = (at: number) => {
      this.run.abort();
      const run = this.run = new AbortController();
      void this.feed(element, at, sound, run.signal).catch((error) => { if (!run.signal.aborted) onError(error); });
    };
    this.restart = (chosen) => { sound = chosen; start(element.currentTime); };
    element.addEventListener("seeking", () => {
      const at = element.currentTime;
      const { buffered } = element;
      for (let i = 0; i < buffered.length; i++) {
        if (at >= buffered.start(i) && at < buffered.end(i) - 0.5) return;
      }
      start(at);
    }, { signal });
    start(0);
  }

  private restart?: (audio: number | undefined) => void;
  setAudio(audio: number | undefined) { this.restart?.(audio); }

  private mimeFor(audio: number | undefined) {
    return mimeOf([this.videoCodec, audio === undefined ? undefined : this.audio[audio].codec]);
  }

  private change(signal: AbortSignal, work: (buffer: SourceBuffer) => void): Promise<void> {
    const next = this.last.then(async () => {
      const buffer = this.buffer!;
      if (signal.aborted || this.source?.readyState === "closed") return;
      work(buffer);
      if (buffer.updating) await settled(buffer, ["updateend"], this.closed.signal);
    });
    this.last = next.catch(() => undefined);
    return next;
  }

  private async append(element: HTMLVideoElement, data: Uint8Array<ArrayBuffer>, signal: AbortSignal) {
    for (;;) {
      try {
        await this.change(signal, (buffer) => buffer.appendBuffer(data));
        break;
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error;
        // No room: give back what was already seen, and wait for more of it.
        await this.forget(element, 2, signal);
        await settled(element, ["timeupdate", "seeking"], signal);
        if (signal.aborted) return;
      }
    }
    await this.forget(element, BEHIND, signal);
  }

  private async forget(element: HTMLVideoElement, kept: number, signal: AbortSignal) {
    const until = element.currentTime - kept;
    await this.change(signal, (buffer) => {
      if (buffer.buffered.length && buffer.buffered.start(0) < until) buffer.remove(0, until);
    });
  }

  /** Moves packets from `at` to the end of the film, or until something else is asked for. */
  private async feed(element: HTMLVideoElement, at: number, audio: number | undefined, signal: AbortSignal) {
    await this.change(signal, (buffer) => {
      if (this.source!.readyState === "open") buffer.abort();
      const mime = this.mimeFor(audio);
      if (mime !== this.mime) buffer.changeType(this.mime = mime);
    });
    await this.change(signal, (buffer) => buffer.remove(0, Infinity));

    const pictures = new EncodedPacketSink(this.video);
    // The picture can only begin at a key frame, which may be some seconds earlier.
    const first = await pictures.getKeyPacket(at) ?? await pictures.getFirstKeyPacket();
    if (!first || signal.aborted) return;
    const sound = audio === undefined ? undefined : this.audio[audio].track;
    const sounds = sound && new EncodedPacketSink(sound);
    const firstSound = sounds && (await sounds.getPacket(first.timestamp) ?? await sounds.getFirstPacket());

    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: "fragmented", minimumFragmentDuration: 1 }),
      target: new AppendOnlyStreamTarget(new WritableStream<Uint8Array>({
        write: (data) => this.append(element, data.slice(), signal),
      })),
    });
    const pictureOutput = new EncodedVideoPacketSource((await this.video.getCodec())!);
    output.addVideoTrack(pictureOutput);
    const pictureConfig = { decoderConfig: (await this.video.getDecoderConfig())! };
    const soundOutput = sound && firstSound ? new EncodedAudioPacketSource((await sound.getCodec())!) : undefined;
    const soundConfig = soundOutput && { decoderConfig: (await sound!.getDecoderConfig())! };
    if (soundOutput) output.addAudioTrack(soundOutput);
    await output.start();

    try {
      let picture: typeof first | null = first;
      let noise = soundOutput ? firstSound! : null;
      while ((picture || noise) && !signal.aborted) {
        const isPicture = !!picture && (!noise || picture.timestamp <= noise.timestamp);
        const packet = (isPicture ? picture : noise)!;
        while (packet.timestamp > element.currentTime + AHEAD && !signal.aborted) {
          await settled(element, ["timeupdate", "seeking"], signal);
        }
        if (signal.aborted) break;
        if (isPicture) {
          await pictureOutput.add(packet, pictureConfig);
          picture = await pictures.getNextPacket(packet);
          if (!picture) pictureOutput.close();
        } else {
          await soundOutput!.add(packet, soundConfig);
          noise = await sounds!.getNextPacket(packet);
          if (!noise) soundOutput!.close();
        }
      }
      if (signal.aborted) return;
      await output.finalize();
      await this.change(signal, () => { if (this.source!.readyState === "open") this.source!.endOfStream(); });
    } finally {
      if (output.state !== "finalized") await output.cancel().catch(() => undefined);
    }
  }

  close() {
    this.run.abort();
    this.closed.abort();
    this.input.dispose();
    if (this.url) URL.revokeObjectURL(this.url);
  }
}

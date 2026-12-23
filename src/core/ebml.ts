/** EBML, the binary format under Matroska: elements made of an id, a size and their content. */
export type Bytes = Uint8Array<ArrayBuffer>;

/** Where an element is in the file. `end` is undefined when its size was never written. */
export interface Place {
  id: number;
  start: number;
  data: number;
  end: number | undefined;
}

export interface Small {
  id: number;
  data: Bytes;
}

const lengthOf = (first: number) => Math.clz32(first) - 23;

function header(bytes: Uint8Array, at: number): { id: number; size: number | undefined; length: number } {
  const idLength = lengthOf(bytes[at] ?? 0);
  if (idLength > 4) throw new Error("badVideo");
  let id = 0;
  for (let i = 0; i < idLength; i++) id = id * 256 + bytes[at + i];
  const from = at + idLength;
  const sizeLength = lengthOf(bytes[from] ?? 0);
  if (sizeLength > 8 || from + sizeLength > bytes.length) throw new Error("badVideo");
  let size = bytes[from] & (0xff >> sizeLength);
  let isUnknown = size === 0xff >> sizeLength;
  for (let i = 1; i < sizeLength; i++) {
    size = size * 256 + bytes[from + i];
    isUnknown &&= bytes[from + i] === 0xff;
  }
  return { id, size: isUnknown ? undefined : size, length: idLength + sizeLength };
}

/** The elements inside a piece already in memory. */
export function parse(bytes: Bytes): Small[] {
  const found: Small[] = [];
  for (let at = 0; at < bytes.length;) {
    const { id, size, length } = header(bytes, at);
    const from = at + length;
    if (size === undefined || from + size > bytes.length) throw new Error("badVideo");
    found.push({ id, data: bytes.subarray(from, from + size) });
    at = from + size;
  }
  return found;
}

export const uint = (bytes: Uint8Array) => bytes.reduce((value, byte) => value * 256 + byte, 0);
export const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes).replace(/\0+$/, "");

export function join(parts: Uint8Array[]): Bytes {
  const all = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** A number in exactly `length` bytes. */
export function fixed(value: number, length: number): Bytes {
  const bytes = new Uint8Array(length);
  for (let i = length - 1; i >= 0; i--) {
    bytes[i] = value % 256;
    value = Math.floor(value / 256);
  }
  return bytes;
}

const idBytes = (id: number) => fixed(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1);

/** Id and size. The size always takes 8 bytes, so that it never changes the length of what follows. */
export function open(id: number, size: number): Bytes {
  const length = fixed(size, 8);
  length[0] = 1;
  return join([idBytes(id), length]);
}

export function element(id: number, ...content: (Uint8Array | string | number)[]): Bytes {
  const data = join(content.map((c) =>
    typeof c === "string" ? new TextEncoder().encode(c) : typeof c === "number" ? shortest(c) : c));
  return join([open(id, data.length), data]);
}
function shortest(value: number): Bytes {
  let length = 1;
  while (value >= 256 ** length) length++;
  return fixed(value, length);
}

const WINDOW = 4 * 1024 * 1024;

/** Reads a large file a few megabytes at a time. */
export class Reader {
  private from = 0;
  private bytes: Bytes = new Uint8Array();

  constructor(readonly blob: Blob) {}

  async read(start: number, length: number): Promise<Bytes> {
    const end = start + length;
    if (end > this.blob.size) throw new Error("badVideo");
    if (start < this.from || end > this.from + this.bytes.length) {
      const until = Math.min(this.blob.size, Math.max(end, start + WINDOW));
      this.bytes = new Uint8Array(await this.blob.slice(start, until).arrayBuffer());
      this.from = start;
    }
    return this.bytes.subarray(start - this.from, end - this.from);
  }

  async place(start: number): Promise<Place> {
    const bytes = await this.read(start, Math.min(12, this.blob.size - start));
    const { id, size, length } = header(bytes, 0);
    const data = start + length;
    const end = size === undefined ? undefined : data + size;
    // A download cut short: better to say so than to write a broken copy.
    if (end !== undefined && end > this.blob.size) throw new Error("badVideo");
    return { id, start, data, end };
  }

  content = ({ data, end }: Place) => this.read(data, end! - data);
}

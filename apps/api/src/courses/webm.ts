import { type FileHandle, open, rename, rm } from 'node:fs/promises';

/**
 * Brauzerin yazdığı webm faylında nə ümumi vaxt, nə də "hansı dəqiqə haradadır" cədvəli var:
 * canlı yazıldığı üçün əvvəldən bilinmir. Onlarsız uzun dərsdə irəli çəkmək olmur.
 * Yazı bitəndən sonra ikisini də faylın başına əlavə edirik. Görüntüyə toxunulmur.
 */
const ID = { segment: 0x18538067, info: 0x1549a966, tracks: 0x1654ae6b, cluster: 0x1f43b675, cues: 0x1c53bb6b, duration: 0x4489, track: 0xae, trackNumber: 0xd7, trackType: 0x83, time: 0xe7, simpleBlock: 0xa3, blockGroup: 0xa0, block: 0xa1, cuePoint: 0xbb, cueTime: 0xb3, cuePositions: 0xb7, cueTrack: 0xf7, cuePosition: 0xf1 } as const;
const WINDOW = 256 * 1024;
type Element = { id: number; size: number | null; data: number };

class Reader {
  private from = 0;
  private window = Buffer.alloc(0);
  constructor(private readonly file: FileHandle, readonly size: number) {}
  async bytes(at: number, length: number): Promise<Buffer> {
    const end = Math.min(at + length, this.size);
    if (at < this.from || end > this.from + this.window.length) {
      const buffer = Buffer.alloc(Math.min(Math.max(WINDOW, length), this.size - at));
      const { bytesRead } = await this.file.read(buffer, 0, buffer.length, at);
      this.window = buffer.subarray(0, bytesRead);
      this.from = at;
    }
    return this.window.subarray(at - this.from, end - this.from);
  }
  async element(at: number): Promise<Element | null> {
    return at >= this.size ? null : parse(await this.bytes(at, 12), at);
  }
}
/** Elementin adı və ölçüsü. Ölçü null: "sonu bilinmir", canlı yazıda belə olur. */
function parse(head: Buffer, at: number): Element | null {
  const idLength = Math.clz32(head[0] ?? 0) - 23;
  const first = head[idLength] ?? 0;
  const sizeLength = Math.clz32(first) - 23;
  if (idLength > 4 || sizeLength > 8 || head.length < idLength + sizeLength) return null;
  let size = first & (0xff >> sizeLength);
  let unknown = size === 0xff >> sizeLength;
  for (const byte of head.subarray(idLength + 1, idLength + sizeLength)) {
    size = size * 256 + byte;
    unknown &&= byte === 0xff;
  }
  return { id: head.readUIntBE(0, idLength), size: unknown ? null : size, data: at + idLength + sizeLength };
}
const children = (data: Buffer) => {
  const list: { id: number; data: Buffer; raw: Buffer }[] = [];
  for (let at = 0; at < data.length; ) {
    const item = parse(data.subarray(at, at + 12), at);
    if (item?.size == null) break;
    list.push({ id: item.id, data: data.subarray(item.data, item.data + item.size), raw: data.subarray(at, item.data + item.size) });
    at = item.data + item.size;
  }
  return list;
};
const uint = (data: Buffer) => data.reduce((sum, byte) => sum * 256 + byte, 0);

function element(id: number, size: number): Buffer {
  const name = Buffer.from(id.toString(16), 'hex');
  const length = Buffer.alloc(8);
  length.writeBigUInt64BE(BigInt(size) | (1n << 56n));
  return Buffer.concat([name, length]);
}
const wrap = (id: number, ...parts: Buffer[]) => Buffer.concat([element(id, parts.reduce((sum, part) => sum + part.length, 0)), ...parts]);
const number = (value: number) => {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(value));
  return buffer;
};
const float = (value: number) => {
  const buffer = Buffer.alloc(8);
  buffer.writeDoubleBE(value);
  return buffer;
};

/** Faylı yerində düzəldir, yeni ölçüsünü qaytarır. Tanımadığı fayla toxunmur və null qaytarır. */
export async function indexWebm(path: string): Promise<number | null> {
  const source = await open(path, 'r');
  const temporary = `${path}.tmp`;
  let done = false;
  try {
    const reader = new Reader(source, (await source.stat()).size);
    const header = await reader.element(0);
    const start = header?.size == null ? 0 : header.data + header.size;
    const segment = await reader.element(start);
    if (segment?.id !== ID.segment) return null;

    let info: Buffer | null = null;
    let tracks: Buffer | null = null;
    let video = 0;
    let first = 0;
    let cluster = { at: 0, time: 0, marked: false };
    let last = 0;
    const cues: { at: number; time: number }[] = [];
    let at = segment.data;
    for (;;) {
      const item = await reader.element(at);
      if (!item) break;
      if (item.id === ID.cluster) {
        first ||= at;
        cluster = { at, time: 0, marked: false };
        at = item.data;
        continue;
      }
      if (item.size === null || item.data + item.size > reader.size) break;
      const body = (length = item.size!) => reader.bytes(item.data, Math.min(length, item.size!));
      if (item.id === ID.info) info = Buffer.from(await body());
      else if (item.id === ID.tracks) {
        const data = Buffer.from(await body());
        tracks = data;
        const entries = children(data).filter((entry) => entry.id === ID.track).map((entry) => children(entry.data));
        const picture = entries.find((entry) => entry.some((field) => field.id === ID.trackType && uint(field.data) === 1)) ?? entries[0];
        video = uint(picture?.find((field) => field.id === ID.trackNumber)?.data ?? Buffer.from([1]));
      } else if (item.id === ID.time) cluster.time = uint(await body());
      else if (item.id === ID.simpleBlock) {
        // İz nömrəsi (1 bayt), nisbi vaxt (2 bayt), işarələr. 126-dan çox iz bizdə olmur.
        const head = await body(4);
        const time = cluster.time + head.readInt16BE(1);
        last = Math.max(last, time);
        if (!cluster.marked && (head[0]! & 0x7f) === video && head[3]! & 0x80) {
          cluster.marked = true;
          cues.push({ at: cluster.at, time: Math.max(0, time) });
        }
      }
      at = item.data + item.size;
    }
    if (!info || !tracks || !first || !last) return null;

    const begin = Buffer.concat([wrap(ID.info, ...children(info).filter((field) => field.id !== ID.duration).map((field) => field.raw), wrap(ID.duration, float(last))), wrap(ID.tracks, tracks)]);
    // Bütün rəqəmlər 8 baytdır, ona görə cədvəlin ölçüsü içindəki yerlərdən asılı deyil.
    const table = (shift: number) => wrap(ID.cues, ...cues.map((cue) => wrap(ID.cuePoint, wrap(ID.cueTime, number(cue.time)), wrap(ID.cuePositions, wrap(ID.cueTrack, number(video)), wrap(ID.cuePosition, number(cue.at - first + shift))))));
    const shift = begin.length + table(0).length;
    const head = Buffer.concat([await reader.bytes(0, start), element(ID.segment, shift + at - first), begin, table(shift)]);

    const target = await open(temporary, 'w');
    try {
      await target.write(head, 0, head.length, 0);
      const buffer = Buffer.alloc(1024 * 1024);
      let written = head.length;
      for (let from = first; from < at; ) {
        const { bytesRead } = await source.read(buffer, 0, Math.min(buffer.length, at - from), from);
        if (!bytesRead) return null;
        await target.write(buffer, 0, bytesRead, written);
        from += bytesRead;
        written += bytesRead;
      }
      done = true;
      return written;
    } finally {
      await target.close();
    }
  } finally {
    await source.close();
    if (done) await rename(temporary, path);
    else await rm(temporary, { force: true });
  }
}

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { indexWebm } from '../src/courses/webm.js';

let dir: string;
beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'sehne-webm-')); });
afterAll(() => rm(dir, { recursive: true, force: true }));

const box = (id: string, ...parts: Buffer[]) => {
  const data = Buffer.concat(parts);
  return Buffer.concat([Buffer.from(id, 'hex'), Buffer.from([0x40 | (data.length >> 8), data.length & 0xff]), data]);
};
const endless = (id: string, ...parts: Buffer[]) => Buffer.concat([Buffer.from(id, 'hex'), Buffer.from('01ffffffffffffff', 'hex'), ...parts]);
const block = (track: number, time: number, key: boolean) => box('a3', Buffer.from([0x80 | track, time >> 8, time & 0xff, key ? 0x80 : 0]), Buffer.from('kadr'));
const time = (value: number) => box('e7', Buffer.from([value >> 8, value & 0xff]));
const track = (number: number, type: number) => box('ae', box('d7', Buffer.from([number])), box('83', Buffer.from([type])));
const HEAD = box('1a45dfa3', box('4282', Buffer.from('webm')));
/** MediaRecorder kimi: seqment və klasterlərin sonu bilinmir, birinci iz səsdir. */
const movie = (...tail: Buffer[]) => Buffer.concat([HEAD, endless('18538067', box('1549a966', box('2ad7b1', Buffer.from([0x0f, 0x42, 0x40]))), box('1654ae6b', track(1, 2), track(2, 1)), endless('1f43b675', time(0), block(1, 0, true), block(2, 10, true)), endless('1f43b675', time(3000), block(2, 0, false)), endless('1f43b675', time(5000), block(2, 5, true), block(1, 900, true)), ...tail)]);
const save = async (data: Buffer) => { const path = join(dir, crypto.randomUUID()); await writeFile(path, data); return path; };

describe('Dərsin yazısı', () => {
  it('ümumi vaxt və keçid cədvəli əlavə olunur, görüntü dəyişmir', async () => {
    const path = await save(movie());
    const size = await indexWebm(path);
    const file = await readFile(path);
    expect(file.length).toBe(size);
    expect(file.readDoubleBE(file.indexOf(Buffer.from('448901', 'hex')) + 10)).toBe(5900);
    const segment = file.indexOf(Buffer.from('18538067', 'hex')) + 12;
    // Yalnız əsas kadrla başlayan klasterlərə keçmək olar, ikinci klaster cədvələ düşmür.
    const cues: [number, number][] = [];
    for (let at = file.indexOf(Buffer.from('bb01', 'hex')); at >= 0; at = file.indexOf(Buffer.from('bb01', 'hex'), at + 1)) cues.push([Number(file.readBigUInt64BE(at + 18)), Number(file.readBigUInt64BE(file.indexOf(Buffer.from('f101', 'hex'), at) + 9))]);
    expect(cues.map(([at]) => at)).toEqual([10, 5005]);
    for (const [at, position] of cues) {
      expect(file.subarray(segment + position, segment + position + 4).toString('hex')).toBe('1f43b675');
      expect(file.readUInt16BE(segment + position + 15)).toBe(at === 10 ? 0 : 5000);
    }
    const from = (data: Buffer) => data.subarray(data.indexOf(Buffer.from('1f43b67501ff', 'hex')));
    expect(from(file).equals(from(movie()))).toBe(true);
    // İkinci dəfə işləsə də eyni fayl alınır.
    expect(await indexWebm(path)).toBe(size);
    expect((await readFile(path)).equals(file)).toBe(true);
  });

  it('yarımçıq qalan son kadr atılır, tanınmayan fayla toxunulmur', async () => {
    const cut = await save(movie(Buffer.from('a3', 'hex'), Buffer.from([0x50, 0]), Buffer.from('yarım')));
    const whole = await save(movie());
    expect(await indexWebm(cut)).toBe(await indexWebm(whole));
    for (const data of [Buffer.from('salam'), HEAD, Buffer.concat([HEAD, Buffer.from('-ikinci')])]) {
      const path = await save(data);
      expect(await indexWebm(path)).toBeNull();
      expect((await readFile(path)).equals(data)).toBe(true);
    }
  });
});

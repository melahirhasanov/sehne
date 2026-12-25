import { Inject, Injectable } from '@nestjs/common';
import { MAX_BREAKOUTS } from '@sehne/shared';
import { AccessToken, type ParticipantInfo, type ParticipantPermission, RoomServiceClient, TrackSource, type WebhookEvent, WebhookReceiver } from 'livekit-server-sdk';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';

/** Token yalnız qoşulmaq üçündür. Qoşulandan sonra LiveKit bağlantını özü saxlayır. */
const TOKEN_SECONDS = 60;
const ROOM = /^lesson_([0-9a-f-]{36})_(\d{1,2})$/;
const PERSON = /^([0-9a-f-]{36})_[a-z0-9]{8}$/;

export type InRoom = { sid: string; identity: string; userId: string; lessonId: string; room: number; joinedAt: Date; microphones: string[] };
type Person = { id: string; name: string; teacher: boolean };
export type Rights = { publish: boolean; share: boolean };
type RoomClient = Pick<RoomServiceClient, 'listRooms' | 'listParticipants' | 'removeParticipant' | 'mutePublishedTrack' | 'updateParticipant' | 'deleteRoom'>;

export const roomName = (lessonId: string, room: number) => `lesson_${lessonId}_${room}`;
export function whoIs(name: string, person: ParticipantInfo): InRoom | null {
  const [, lessonId, room] = ROOM.exec(name) ?? [];
  const [, userId] = PERSON.exec(person.identity) ?? [];
  if (!lessonId || !userId) return null;
  const joinedAt = Number(person.joinedAtMs) || Number(person.joinedAt) * 1000 || Date.now();
  return { sid: person.sid, identity: person.identity, userId, lessonId, room: Number(room), joinedAt: new Date(joinedAt), microphones: person.tracks.filter((track) => track.source === TrackSource.MICROPHONE && !track.muted).map((track) => track.sid) };
}

/** LiveKit serveri ilə yeganə əlaqə nöqtəsi. Kimin nəyə icazəsi olduğunu RoomService bilir. */
@Injectable()
export class LiveKitService {
  readonly enabled: boolean;
  /** Testdə əvəzlənir. */
  client: RoomClient;
  private readonly receiver: WebhookReceiver;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.enabled = env.LIVEKIT_URL !== undefined;
    this.client = new RoomServiceClient((env.LIVEKIT_URL ?? 'ws://localhost').replace(/^ws/, 'http'), env.LIVEKIT_API_KEY || 'off', env.LIVEKIT_API_SECRET || 'off', { requestTimeout: 5 });
    this.receiver = new WebhookReceiver(env.LIVEKIT_API_KEY || 'off', env.LIVEKIT_API_SECRET || 'off');
  }

  token(person: Person, device: string, lessonId: string, room: number, rights: Rights) {
    return this.tokenFor(person, device, roomName(lessonId, room), rights);
  }
  async tokenFor(person: Person, device: string, room: string, rights: Rights) {
    const token = new AccessToken(this.env.LIVEKIT_API_KEY, this.env.LIVEKIT_API_SECRET, { identity: `${person.id}_${device}`, name: person.name, ttl: TOKEN_SECONDS, metadata: JSON.stringify({ teacher: person.teacher }) });
    token.addGrant({ roomJoin: true, room, canSubscribe: true, canPublish: rights.publish, canPublishData: true, canUpdateOwnMetadata: false, ...(rights.publish && { canPublishSources: this.sources(rights) }) });
    return { url: this.env.LIVEKIT_URL!, token: await token.toJwt() };
  }
  private sources({ share }: Rights) {
    return [TrackSource.CAMERA, TrackSource.MICROPHONE, ...(share ? [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] : [])];
  }

  /** İmzası düz olmayan xəbər oxunmur. */
  async webhook(body: Buffer, authorization: string): Promise<WebhookEvent> {
    if (!this.enabled) throw notFound();
    return this.receiver.receive(body.toString('utf8'), authorization).catch(() => {
      throw fail(401, 'BAD_SIGNATURE', 'İmza yanlışdır');
    });
  }

  /** Dərsin bütün otaqlarındakı adamlar. lessonId verilməsə, serverdəki bütün dərslər. */
  async people(lessonId?: string): Promise<InRoom[]> {
    const rooms = await this.client.listRooms(lessonId ? Array.from({ length: MAX_BREAKOUTS + 1 }, (_, room) => roomName(lessonId, room)) : undefined);
    const lists = await Promise.all(rooms.filter((room) => ROOM.test(room.name)).map(async (room) => (await this.gone(this.client.listParticipants(room.name), [])).flatMap((person) => whoIs(room.name, person) ?? [])));
    return lists.flat();
  }
  async ping() {
    await this.client.listRooms(['ping']).catch(() => {
      throw fail(503, 'VIDEO_DOWN', 'Video server cavab vermir. Bir az sonra yenidən yoxla');
    });
  }
  // Görüş otağı: adı birbaşa verilir

  /** Bir adamın otaqdakı bağlantıları. */
  private async links(room: string, personId?: string) {
    return (await this.gone(this.client.listParticipants(room), [])).filter((item) => !personId || item.identity.startsWith(`${personId}_`));
  }
  async muteIn(room: string, personId: string) {
    for (const person of await this.links(room, personId)) for (const track of person.tracks) if (track.source === TrackSource.MICROPHONE && !track.muted) await this.gone(this.client.mutePublishedTrack(room, person.identity, track.sid, true), null);
  }
  async removeFrom(room: string, personId: string) {
    for (const person of await this.links(room, personId)) await this.gone(this.client.removeParticipant(room, person.identity), null);
  }
  async allowIn(room: string, rights: Map<string, Rights>) {
    for (const person of await this.links(room)) {
      const own = rights.get(person.identity.slice(0, 36));
      if (own) await this.gone(this.client.updateParticipant(room, person.identity, { permission: this.permission(own) }), null);
    }
  }
  async closeNamed(room: string) {
    await this.gone(this.client.deleteRoom(room), null);
  }

  async mute(person: InRoom) {
    for (const track of person.microphones) await this.gone(this.client.mutePublishedTrack(roomName(person.lessonId, person.room), person.identity, track, true), null);
  }
  async remove(person: InRoom) {
    await this.gone(this.client.removeParticipant(roomName(person.lessonId, person.room), person.identity), null);
  }
  async allow(person: InRoom, rights: Rights) {
    const permission = this.permission(rights);
    await this.gone(this.client.updateParticipant(roomName(person.lessonId, person.room), person.identity, { permission }), null);
  }
  private permission = (rights: Rights): Partial<ParticipantPermission> => ({ canSubscribe: true, canPublish: rights.publish, canPublishData: true, canPublishSources: rights.publish ? this.sources(rights) : [] });
  async closeRooms(lessonId: string, from = 0) {
    const rooms = await this.client.listRooms(Array.from({ length: MAX_BREAKOUTS + 1 - from }, (_, index) => roomName(lessonId, index + from)));
    await Promise.all(rooms.map((room) => this.gone(this.client.deleteRoom(room.name), null)));
  }

  /** Adam və ya otaq bu arada çıxıbsa, iş onsuz da görülüb. */
  private async gone<T, R>(work: Promise<T>, otherwise: R): Promise<T | R> {
    try {
      return await work;
    } catch (error) {
      if ((error as { status?: number }).status === 404) return otherwise;
      throw error;
    }
  }
}

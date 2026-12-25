import { Inject, Injectable, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { LIVE_CHANGED, LIVE_JOIN, LIVE_PATH } from '@sehne/shared';
import { Server } from 'socket.io';
import { ENV, type Env } from '../config/env.js';

const MAX_ROOMS = 3;

/**
 * Canlı xəbər. Otağa məlumat göndərilmir, yalnız "dəyişdi" siqnalı gedir: hər səhifə öz icazəsi ilə API-dən yenidən oxuyur.
 * Ona görə otağa qoşulmaq üçün giriş lazım deyil və ad heç vaxt sızmır.
 */
@Injectable()
export class LiveService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private io?: Server;

  constructor(
    @Inject(HttpAdapterHost) private readonly host: HttpAdapterHost,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap() {
    this.io = new Server(this.host.httpAdapter.getHttpServer(), {
      path: LIVE_PATH,
      // Saytın serveri sonu "/" ilə bitən ünvanı yönləndirir, qoşulma orada qırılmasın.
      addTrailingSlash: false,
      serveClient: false,
      maxHttpBufferSize: 1000,
      allowRequest: (request, done) => done(null, !request.headers.origin || request.headers.origin === this.env.WEB_ORIGIN),
    });
    this.io.on('connection', (socket) => {
      socket.on(LIVE_JOIN, (slug: unknown) => {
        // "quiz:...", "lesson:...", "event:..." və "meet:..." öz otaqlarıdır, qalanı tədbirin ünvanıdır.
        if (typeof slug === 'string' && slug.length <= 110 && socket.rooms.size <= MAX_ROOMS) void socket.join(/^(quiz|lesson|event|meet):/.test(slug) ? slug : `signing:${slug}`);
      });
    });
  }

  /** Tranzaksiya bitəndən sonra çağırılır, yoxsa səhifə köhnə vəziyyəti oxuyar. */
  signingChanged(slug: string) {
    this.io?.to(`signing:${slug}`).emit(LIVE_CHANGED);
  }

  /** Sual açılıb, bağlanıb və ya kimsə qoşulub: hamıya. */
  quizChanged(id: string) {
    this.io?.to([`quiz:${id}`, `quiz:${id}:board`]).emit(LIVE_CHANGED);
  }
  /** Hər cavabda bütün sinif yenidən oxumasın deyə xəbər yalnız müəllimin cədvəlinə gedir. */
  quizAnswered(id: string) {
    this.io?.to(`quiz:${id}:board`).emit(LIVE_CHANGED);
  }

  /** Dərs otağının vəziyyəti, yazışması və ya lövhəsi dəyişib. */
  lessonChanged(id: string, part: '' | ':chat' | `:board:${number}` = '') {
    this.io?.to(`lesson:${id}${part}`).emit(LIVE_CHANGED);
  }

  private readonly waiting = new Map<string, NodeJS.Timeout>();
  /** Zalda yüz nəfər eyni anda səs verir: hər səsdə yox, saniyədə bir dəfə xəbər gedir. */
  soon(room: string) {
    if (!this.io || this.waiting.has(room)) return;
    this.waiting.set(room, setTimeout(() => {
      this.waiting.delete(room);
      this.io?.to(room).emit(LIVE_CHANGED);
    }, 700));
  }

  beforeApplicationShutdown() {
    for (const timer of this.waiting.values()) clearTimeout(timer);
    this.io?.disconnectSockets(true);
    this.io?.engine.close();
  }
}

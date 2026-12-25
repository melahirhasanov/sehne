import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CertificatesService } from '../certificates/certificates.service.js';
import { FeesService } from '../finance/fees.service.js';
import { MeetingsService } from '../meetings/meetings.service.js';
import { NoticesService } from '../notices/notices.service.js';
import { TrashService } from '../site/trash.service.js';
import { WishesService } from '../wishes/wishes.service.js';
import { CourseFilesService } from '../courses/course-files.service.js';
import { LiveQuizService } from '../courses/live-quiz.service.js';
import { QuizCore } from '../courses/quiz-core.service.js';
import { RecordingsService } from '../courses/recordings.service.js';
import { RoomService } from '../courses/room.service.js';
import { MailQueue } from './mail-queue.service.js';
import { OrdersService } from './orders.service.js';
import { offerWaitlist } from './stock.js';

const EVERY_MS = 15_000;

/** Fon işləri: vaxtı bitən bronlar, növbə təklifləri, göndərilməmiş məktublar. Bir neçə serverdə eyni anda işləyə bilər. */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Jobs');
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(MailQueue) private readonly mails: MailQueue,
    @Inject(CourseFilesService) private readonly files: CourseFilesService,
    @Inject(QuizCore) private readonly quizzes: QuizCore,
    @Inject(LiveQuizService) private readonly live: LiveQuizService,
    @Inject(RecordingsService) private readonly recordings: RecordingsService,
    @Inject(RoomService) private readonly rooms: RoomService,
    @Inject(CertificatesService) private readonly certificates: CertificatesService,
    @Inject(WishesService) private readonly wishes: WishesService,
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(FeesService) private readonly fees: FeesService,
    @Inject(NoticesService) private readonly notices: NoticesService,
    @Inject(TrashService) private readonly trash: TrashService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  onApplicationBootstrap() {
    // Testlər tick()-i özləri çağırır ki, nəticə vaxtdan asılı olmasın.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.running ??= this.tick().finally(() => (this.running = undefined));
    }, EVERY_MS);
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.running;
  }

  async tick() {
    for (const [name, work] of [['bron', () => this.orders.expire()], ['növbə', () => this.waitlists()], ['köhnə giriş', () => this.limits.sweep()], ['sertifikat', () => this.certificates.sweep()], ['istək', () => this.wishes.sweep()], ['görüş', () => this.meetings.sweep()], ['haqq', () => this.fees.sweep()], ['bildiriş', () => this.notices.sweep()], ['səbət', () => this.trash.sweep()], ['poçt', () => this.mails.drain()], ['fayl', () => this.files.sweep()], ['imtahan', () => this.quizzes.sweep()], ['canlı quiz', () => this.live.sweep()], ['yazı', () => this.recordings.sweep()], ['dərs otağı', () => this.rooms.reconcile()]] as const) {
      await work().catch((error: unknown) => this.log.error(`${name}: ${error instanceof Error ? error.message : String(error)}`));
    }
  }

  /** Satış yeni açılıbsa və ya tədbir yenidən dərc olunubsa, boş yer növbəyə təklif olunur. */
  private async waitlists() {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT t."id" FROM "TicketType" t WHERE t."taken" < t."quantity" AND t."active"
      AND EXISTS (SELECT 1 FROM "WaitlistEntry" w WHERE w."ticketTypeId" = t."id" AND w."status" = 'WAITING' AND w."quantity" <= t."quantity" - t."taken") LIMIT 50`;
    for (const { id } of rows) await this.prisma.$transaction((tx) => offerWaitlist(tx, id));
  }
}

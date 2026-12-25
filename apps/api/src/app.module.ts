import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessGuard } from './access/access.guard.js';
import { RolesService } from './access/roles.service.js';
import { ArchiveController } from './archive/archive.controller.js';
import { ArchiveService } from './archive/archive.service.js';
import { AuditService } from './audit/audit.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { LinkService } from './auth/link.service.js';
import { MfaService } from './auth/mfa.service.js';
import { SessionService } from './auth/session.service.js';
import { RateLimitService } from './common/rate-limit.service.js';
import { ENV, loadEnv } from './config/env.js';
import { AssignmentsService } from './courses/assignments.service.js';
import { AttendanceService } from './courses/attendance.service.js';
import { AttemptsService } from './courses/attempts.service.js';
import { BankService } from './courses/bank.service.js';
import { CabinetService } from './courses/cabinet.service.js';
import { CertificatesService } from './certificates/certificates.service.js';
import { FeesService } from './finance/fees.service.js';
import { MeetingsService } from './meetings/meetings.service.js';
import { NoticesService } from './notices/notices.service.js';
import { TrashService } from './site/trash.service.js';
import { WishesService } from './wishes/wishes.service.js';
import { CertificatesController } from './certificates/certificates.controller.js';
import { CourseSiteController, PracticeController } from './courses/course-site.controller.js';
import { CourseSiteService } from './courses/course-site.service.js';
import { PracticeService } from './courses/practice.service.js';
import { FinanceController } from './finance/finance.controller.js';
import { ReportsService } from './finance/reports.service.js';
import { AdminMeetingsController, GuestMeetingController, HostMeetingController } from './meetings/meetings.controller.js';
import { NoticesController } from './notices/notices.controller.js';
import { SettingsService } from './site/settings.service.js';
import { SiteController } from './site/site.controller.js';
import { SiteService } from './site/site.service.js';
import { StageController } from './stage/stage.controller.js';
import { StageService } from './stage/stage.service.js';
import { WishesController } from './wishes/wishes.controller.js';
import { CourseFilesService } from './courses/course-files.service.js';
import { CoursesAdminController } from './courses/courses-admin.controller.js';
import { CoursesAdminService } from './courses/courses-admin.service.js';
import { CoursesController } from './courses/courses.controller.js';
import { GradebookService } from './courses/gradebook.service.js';
import { GroupsService } from './courses/groups.service.js';
import { LessonsService } from './courses/lessons.service.js';
import { LiveQuizService } from './courses/live-quiz.service.js';
import { LiveKitService } from './courses/livekit.service.js';
import { MembershipService } from './courses/membership.service.js';
import { QuizCore } from './courses/quiz-core.service.js';
import { StudentQuizController, TeacherQuizController } from './courses/quiz.controller.js';
import { QuizzesService } from './courses/quizzes.service.js';
import { RecordingsService } from './courses/recordings.service.js';
import { ConsentController, RoomController, StudentRoomController, TeacherRoomController } from './courses/room.controller.js';
import { RoomService } from './courses/room.service.js';
import { ParentController, StudentController } from './courses/student.controller.js';
import { TeacherController } from './courses/teacher.controller.js';
import { AdminEventsController } from './events/admin-events.controller.js';
import { CatalogController } from './events/catalog.controller.js';
import { CatalogService } from './events/catalog.service.js';
import { EventsService } from './events/events.service.js';
import { GuestsService } from './events/guests.service.js';
import { VenuesService } from './events/venues.service.js';
import { HealthController } from './health/health.controller.js';
import { LiveService } from './live/live.service.js';
import { MailService } from './mail/mail.service.js';
import { MediaController } from './media/media.controller.js';
import { FileStore } from './media/file-store.js';
import { MediaService } from './media/media.service.js';
import { PrismaService } from './prisma/prisma.service.js';
import { RequestsController } from './requests/requests.controller.js';
import { RequestsService } from './requests/requests.service.js';
import { SigningController } from './signing/signing.controller.js';
import { SigningService } from './signing/signing.service.js';
import { AdminOrdersService } from './tickets/admin-orders.service.js';
import { AdminTicketsController } from './tickets/admin-tickets.controller.js';
import { CheckinService } from './tickets/checkin.service.js';
import { JobsService } from './tickets/jobs.service.js';
import { MailQueue } from './tickets/mail-queue.service.js';
import { OrdersService } from './tickets/orders.service.js';
import { DemoCardProvider, PAYMENT_PROVIDER } from './tickets/payment-provider.js';
import { PaymentsService } from './tickets/payments.service.js';
import { SalesService } from './tickets/sales.service.js';
import { TicketsController } from './tickets/tickets.controller.js';
import { AdminController } from './users/admin.controller.js';
import { PersonalDataService } from './users/personal-data.service.js';
import { UsersService } from './users/users.service.js';

@Module({
  controllers: [HealthController, AuthController, AdminController, CatalogController, AdminEventsController, MediaController, TicketsController, AdminTicketsController, SigningController, ArchiveController, RequestsController, CoursesController, TeacherController, StudentController, ParentController, TeacherQuizController, StudentQuizController, RoomController, TeacherRoomController, StudentRoomController, ConsentController, CoursesAdminController, CertificatesController, StageController, WishesController, GuestMeetingController, HostMeetingController, AdminMeetingsController, CourseSiteController, PracticeController, NoticesController, FinanceController, SiteController],
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    { provide: APP_GUARD, useClass: AccessGuard },
    PrismaService,
    AuditService,
    RateLimitService,
    MailService,
    SessionService,
    LinkService,
    MfaService,
    AuthService,
    RolesService,
    UsersService,
    PersonalDataService,
    FileStore,
    MediaService,
    CatalogService,
    EventsService,
    GuestsService,
    VenuesService,
    // PAYMENT_PROVIDER hələ yalnız DEMO_CARD ola bilər. Real provayder env-ə görə burada seçiləcək.
    { provide: PAYMENT_PROVIDER, useClass: DemoCardProvider },
    LiveService,
    MailQueue,
    SigningService,
    PaymentsService,
    OrdersService,
    SalesService,
    AdminOrdersService,
    CheckinService,
    JobsService,
    ArchiveService,
    RequestsService,
    MembershipService,
    CourseFilesService,
    GradebookService,
    CoursesAdminService,
    GroupsService,
    LessonsService,
    AssignmentsService,
    CabinetService,
    BankService,
    QuizCore,
    QuizzesService,
    AttemptsService,
    LiveQuizService,
    LiveKitService,
    RoomService,
    RecordingsService,
    AttendanceService,
    SettingsService,
    CertificatesService,
    StageService,
    WishesService,
    MeetingsService,
    CourseSiteService,
    PracticeService,
    NoticesService,
    FeesService,
    ReportsService,
    SiteService,
    TrashService,
  ],
})
export class AppModule {}

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "breakouts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "qrAt" TIMESTAMPTZ(3),
ADD COLUMN     "quizId" UUID,
ADD COLUMN     "roomClosedAt" TIMESTAMPTZ(3),
ADD COLUMN     "roomLocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "roomOpenedAt" TIMESTAMPTZ(3),
ADD COLUMN     "roomWaiting" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "studentDraw" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "studentShare" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AttendanceChange" (
    "id" SERIAL NOT NULL,
    "lessonId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "byId" UUID,
    "from" "AttendanceStatus",
    "to" "AttendanceStatus",
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonGuest" (
    "lessonId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "askedAt" TIMESTAMPTZ(3),
    "admittedAt" TIMESTAMPTZ(3),
    "removedAt" TIMESTAMPTZ(3),
    "room" INTEGER NOT NULL DEFAULT 0,
    "handAt" TIMESTAMPTZ(3),
    "scannedAt" TIMESTAMPTZ(3),
    "reason" TEXT,
    "reasonAt" TIMESTAMPTZ(3),
    "reasonOk" BOOLEAN,

    CONSTRAINT "LessonGuest_pkey" PRIMARY KEY ("lessonId","studentId")
);

-- CreateTable
CREATE TABLE "LessonPresence" (
    "sid" TEXT NOT NULL,
    "lessonId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "room" INTEGER NOT NULL,
    "joinedAt" TIMESTAMPTZ(3) NOT NULL,
    "seenAt" TIMESTAMPTZ(3) NOT NULL,
    "leftAt" TIMESTAMPTZ(3),

    CONSTRAINT "LessonPresence_pkey" PRIMARY KEY ("sid")
);

-- CreateTable
CREATE TABLE "LessonMessage" (
    "id" SERIAL NOT NULL,
    "lessonId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "room" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonPoll" (
    "id" UUID NOT NULL,
    "lessonId" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "closedAt" TIMESTAMPTZ(3),
    "hiddenAt" TIMESTAMPTZ(3),

    CONSTRAINT "LessonPoll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonVote" (
    "pollId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "option" INTEGER NOT NULL,

    CONSTRAINT "LessonVote_pkey" PRIMARY KEY ("pollId","userId")
);

-- CreateTable
CREATE TABLE "BoardItem" (
    "lessonId" UUID NOT NULL,
    "room" INTEGER NOT NULL,
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "nonce" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "BoardItem_pkey" PRIMARY KEY ("lessonId","room","id")
);

-- CreateTable
CREATE TABLE "Recording" (
    "id" UUID NOT NULL,
    "lessonId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),
    "chunks" INTEGER NOT NULL DEFAULT 0,
    "size" BIGINT NOT NULL DEFAULT 0,
    "touchedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Recording_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordingConsent" (
    "studentId" UUID NOT NULL,
    "allowed" BOOLEAN NOT NULL,
    "parentId" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecordingConsent_pkey" PRIMARY KEY ("studentId")
);

-- CreateIndex
CREATE INDEX "AttendanceChange_lessonId_id_idx" ON "AttendanceChange"("lessonId", "id");

-- CreateIndex
CREATE INDEX "LessonGuest_studentId_idx" ON "LessonGuest"("studentId");

-- CreateIndex
CREATE INDEX "LessonPresence_lessonId_userId_idx" ON "LessonPresence"("lessonId", "userId");

-- CreateIndex
CREATE INDEX "LessonMessage_lessonId_room_id_idx" ON "LessonMessage"("lessonId", "room", "id");

-- CreateIndex
CREATE INDEX "LessonPoll_lessonId_idx" ON "LessonPoll"("lessonId");

-- CreateIndex
CREATE INDEX "LessonVote_userId_idx" ON "LessonVote"("userId");

-- CreateIndex
CREATE INDEX "BoardItem_lessonId_room_revision_idx" ON "BoardItem"("lessonId", "room", "revision");

-- CreateIndex
CREATE INDEX "Recording_lessonId_idx" ON "Recording"("lessonId");

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceChange" ADD CONSTRAINT "AttendanceChange_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceChange" ADD CONSTRAINT "AttendanceChange_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceChange" ADD CONSTRAINT "AttendanceChange_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonGuest" ADD CONSTRAINT "LessonGuest_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonGuest" ADD CONSTRAINT "LessonGuest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonPresence" ADD CONSTRAINT "LessonPresence_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonPresence" ADD CONSTRAINT "LessonPresence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonMessage" ADD CONSTRAINT "LessonMessage_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonMessage" ADD CONSTRAINT "LessonMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonPoll" ADD CONSTRAINT "LessonPoll_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonVote" ADD CONSTRAINT "LessonVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "LessonPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonVote" ADD CONSTRAINT "LessonVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardItem" ADD CONSTRAINT "BoardItem_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recording" ADD CONSTRAINT "Recording_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordingConsent" ADD CONSTRAINT "RecordingConsent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Köhnə qruplar da avtomatik davamiyyətin hədlərini alsın
UPDATE "CourseGroup" SET "policy" = "policy" || '{"presence":{"absentBelow":25,"lateAfter":10,"leftBelow":75}}'::jsonb WHERE NOT "policy" ? 'presence';
-- Bir dərsdə eyni anda yalnız bir yazı gedir
CREATE UNIQUE INDEX "Recording_running_key" ON "Recording"("lessonId") WHERE "endedAt" IS NULL;

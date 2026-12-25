-- CreateEnum
CREATE TYPE "QuizMode" AS ENUM ('LIVE', 'FREE', 'EXAM');

-- CreateEnum
CREATE TYPE "ProctorKind" AS ENUM ('TAB_HIDDEN', 'FULLSCREEN_EXIT', 'COPY', 'SECOND_DEVICE');

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "dueAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "BankQuestion" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "tags" TEXT[],
    "searchText" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "fileId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BankQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quiz" (
    "id" UUID NOT NULL,
    "mode" "QuizMode" NOT NULL,
    "opensAt" TIMESTAMPTZ(3),
    "minutes" INTEGER,
    "attempts" INTEGER NOT NULL,
    "shuffleQuestions" BOOLEAN NOT NULL,
    "shuffleOptions" BOOLEAN NOT NULL,
    "proctor" BOOLEAN NOT NULL,
    "teams" INTEGER NOT NULL,
    "goal" INTEGER NOT NULL,
    "seconds" INTEGER,
    "pools" JSONB NOT NULL,
    "review" BOOLEAN NOT NULL DEFAULT false,
    "liveAt" TIMESTAMPTZ(3),
    "liveIndex" INTEGER,
    "liveOpen" BOOLEAN NOT NULL DEFAULT false,
    "liveEndsAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Quiz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizQuestion" (
    "id" UUID NOT NULL,
    "quizId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "pool" INTEGER,
    "points" DOUBLE PRECISION NOT NULL,
    "content" JSONB NOT NULL,
    "fileId" UUID,

    CONSTRAINT "QuizQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizStudent" (
    "quizId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "extraMinutes" INTEGER NOT NULL DEFAULT 0,
    "extraAttempts" INTEGER NOT NULL DEFAULT 0,
    "until" TIMESTAMPTZ(3),

    CONSTRAINT "QuizStudent_pkey" PRIMARY KEY ("quizId","studentId")
);

-- CreateTable
CREATE TABLE "Attempt" (
    "id" UUID NOT NULL,
    "quizId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadlineAt" TIMESTAMPTZ(3),
    "submittedAt" TIMESTAMPTZ(3),
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "layout" JSONB NOT NULL,
    "points" DOUBLE PRECISION,
    "team" INTEGER,
    "sessionId" UUID NOT NULL,

    CONSTRAINT "Attempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Answer" (
    "attemptId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "value" JSONB,
    "fileId" UUID,
    "points" DOUBLE PRECISION,
    "feedback" TEXT NOT NULL DEFAULT '',
    "savedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Answer_pkey" PRIMARY KEY ("attemptId","questionId")
);

-- CreateTable
CREATE TABLE "ProctorEvent" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "kind" "ProctorKind" NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProctorEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BankQuestion_ownerId_topic_idx" ON "BankQuestion"("ownerId", "topic");

-- CreateIndex
CREATE INDEX "BankQuestion_fileId_idx" ON "BankQuestion"("fileId");

-- CreateIndex
CREATE INDEX "QuizQuestion_quizId_position_idx" ON "QuizQuestion"("quizId", "position");

-- CreateIndex
CREATE INDEX "QuizQuestion_fileId_idx" ON "QuizQuestion"("fileId");

-- CreateIndex
CREATE INDEX "QuizStudent_studentId_idx" ON "QuizStudent"("studentId");

-- CreateIndex
CREATE INDEX "Attempt_studentId_idx" ON "Attempt"("studentId");

-- CreateIndex
CREATE INDEX "Attempt_deadlineAt_idx" ON "Attempt"("deadlineAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_quizId_studentId_number_key" ON "Attempt"("quizId", "studentId", "number");

-- CreateIndex
CREATE INDEX "Answer_questionId_idx" ON "Answer"("questionId");

-- CreateIndex
CREATE INDEX "Answer_fileId_idx" ON "Answer"("fileId");

-- CreateIndex
CREATE INDEX "ProctorEvent_attemptId_idx" ON "ProctorEvent"("attemptId");

-- AddForeignKey
ALTER TABLE "BankQuestion" ADD CONSTRAINT "BankQuestion_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankQuestion" ADD CONSTRAINT "BankQuestion_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "CourseFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_id_fkey" FOREIGN KEY ("id") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizQuestion" ADD CONSTRAINT "QuizQuestion_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizQuestion" ADD CONSTRAINT "QuizQuestion_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "CourseFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizStudent" ADD CONSTRAINT "QuizStudent_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizStudent" ADD CONSTRAINT "QuizStudent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "QuizQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "CourseFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProctorEvent" ADD CONSTRAINT "ProctorEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Yanlış rəqəm heç bir yoldan bazaya düşməsin
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_points_check" CHECK ("points" >= 0);
ALTER TABLE "QuizQuestion" ADD CONSTRAINT "QuizQuestion_points_check" CHECK ("points" > 0);
-- Bir şagirdin bir quizdə eyni anda yalnız bir açıq cəhdi ola bilər
CREATE UNIQUE INDEX "Attempt_running_key" ON "Attempt"("quizId", "studentId") WHERE "submittedAt" IS NULL;

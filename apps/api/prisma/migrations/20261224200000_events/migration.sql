-- CreateEnum
CREATE TYPE "EventFormat" AS ENUM ('LIVE', 'ONLINE', 'HYBRID');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELLED');

-- CreateTable
CREATE TABLE "EventType" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "searchText" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "EventType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Venue" (
    "id" UUID NOT NULL,
    "name" JSONB NOT NULL,
    "address" JSONB NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "searchText" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Venue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Hall" (
    "id" UUID NOT NULL,
    "venueId" UUID NOT NULL,
    "name" JSONB NOT NULL,
    "capacity" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Hall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaFile" (
    "id" UUID NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "widths" INTEGER[],
    "alt" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Speaker" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "role" JSONB NOT NULL,
    "bio" JSONB NOT NULL,
    "links" JSONB NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "photoId" UUID,
    "searchText" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Speaker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeakerPrivate" (
    "speakerId" UUID NOT NULL,
    "contract" TEXT NOT NULL,
    "fee" INTEGER,
    "technical" TEXT NOT NULL,

    CONSTRAINT "SpeakerPrivate_pkey" PRIMARY KEY ("speakerId")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
    "format" "EventFormat" NOT NULL DEFAULT 'LIVE',
    "title" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "description" JSONB NOT NULL,
    "refund" JSONB NOT NULL,
    "cancelReason" JSONB NOT NULL,
    "faq" JSONB NOT NULL,
    "sponsors" JSONB NOT NULL,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "ageLimit" INTEGER,
    "publishAt" TIMESTAMPTZ(3),
    "everPublished" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "searchText" TEXT NOT NULL,
    "typeId" UUID NOT NULL,
    "venueId" UUID,
    "hallId" UUID,
    "coverId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventSpeaker" (
    "eventId" UUID NOT NULL,
    "speakerId" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "EventSpeaker_pkey" PRIMARY KEY ("eventId","speakerId")
);

-- CreateTable
CREATE TABLE "EventSession" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3),
    "title" JSONB NOT NULL,
    "hallId" UUID,
    "speakerId" UUID,

    CONSTRAINT "EventSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventType_slug_key" ON "EventType"("slug");

-- CreateIndex
CREATE INDEX "Hall_venueId_idx" ON "Hall"("venueId");

-- CreateIndex
CREATE UNIQUE INDEX "Speaker_slug_key" ON "Speaker"("slug");

-- CreateIndex
CREATE INDEX "Speaker_photoId_idx" ON "Speaker"("photoId");

-- CreateIndex
CREATE UNIQUE INDEX "Event_slug_key" ON "Event"("slug");

-- CreateIndex
CREATE INDEX "Event_status_publishAt_startsAt_idx" ON "Event"("status", "publishAt", "startsAt");

-- CreateIndex
CREATE INDEX "Event_typeId_idx" ON "Event"("typeId");

-- CreateIndex
CREATE INDEX "Event_venueId_idx" ON "Event"("venueId");

-- CreateIndex
CREATE INDEX "Event_hallId_idx" ON "Event"("hallId");

-- CreateIndex
CREATE INDEX "Event_coverId_idx" ON "Event"("coverId");

-- CreateIndex
CREATE INDEX "EventSpeaker_speakerId_idx" ON "EventSpeaker"("speakerId");

-- CreateIndex
CREATE INDEX "EventSession_eventId_startsAt_idx" ON "EventSession"("eventId", "startsAt");

-- CreateIndex
CREATE INDEX "EventSession_hallId_idx" ON "EventSession"("hallId");

-- CreateIndex
CREATE INDEX "EventSession_speakerId_idx" ON "EventSession"("speakerId");

-- AddForeignKey
ALTER TABLE "Hall" ADD CONSTRAINT "Hall_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Speaker" ADD CONSTRAINT "Speaker_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "MediaFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakerPrivate" ADD CONSTRAINT "SpeakerPrivate_speakerId_fkey" FOREIGN KEY ("speakerId") REFERENCES "Speaker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "EventType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_hallId_fkey" FOREIGN KEY ("hallId") REFERENCES "Hall"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_coverId_fkey" FOREIGN KEY ("coverId") REFERENCES "MediaFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventSpeaker" ADD CONSTRAINT "EventSpeaker_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventSpeaker" ADD CONSTRAINT "EventSpeaker_speakerId_fkey" FOREIGN KEY ("speakerId") REFERENCES "Speaker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventSession" ADD CONSTRAINT "EventSession_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventSession" ADD CONSTRAINT "EventSession_hallId_fkey" FOREIGN KEY ("hallId") REFERENCES "Hall"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventSession" ADD CONSTRAINT "EventSession_speakerId_fkey" FOREIGN KEY ("speakerId") REFERENCES "Speaker"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Başlanğıc tədbir tipləri. Admin paneldən dəyişir və əlavə edir.
INSERT INTO "EventType" ("id", "slug", "name", "searchText", "position") VALUES
  (gen_random_uuid(), 'gorus',        '{"az":"Görüş","ru":"Встреча","en":"Talk"}',                    'gorus встреча talk', 1),
  (gen_random_uuid(), 'imza-gunu',    '{"az":"İmza günü","ru":"Автограф-сессия","en":"Book signing"}', 'imza gunu автограф-сессия book signing', 2),
  (gen_random_uuid(), 'seminar',      '{"az":"Seminar","ru":"Семинар","en":"Seminar"}',                'seminar семинар seminar', 3),
  (gen_random_uuid(), 'konfrans',     '{"az":"Konfrans","ru":"Конференция","en":"Conference"}',        'konfrans конференция conference', 4),
  (gen_random_uuid(), 'master-klass', '{"az":"Master-klass","ru":"Мастер-класс","en":"Masterclass"}',  'master-klass мастер-класс masterclass', 5),
  (gen_random_uuid(), 'konsert',      '{"az":"Konsert və şou","ru":"Концерт и шоу","en":"Concert and show"}', 'konsert ve sou концерт и шоу concert and show', 6),
  (gen_random_uuid(), 'vebinar',      '{"az":"Vebinar","ru":"Вебинар","en":"Webinar"}',                'vebinar вебинар webinar', 7);

-- Mövcud rollara yeni icazələr. Super adminin əvvəl etdiyi dəyişikliklərə toxunmur, yalnız əlavə edir.
UPDATE "Role" SET "permissions" = "permissions" || ARRAY['event.read','event.edit','event.publish','event.delete','guest.edit','guest.private','venue.edit'] WHERE "key" IN ('ADMIN', 'EVENT_MANAGER');
UPDATE "Role" SET "permissions" = "permissions" || ARRAY['event.read','event.edit','guest.edit'] WHERE "key" = 'CONTENT_EDITOR';

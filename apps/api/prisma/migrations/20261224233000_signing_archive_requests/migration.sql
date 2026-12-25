-- CreateEnum
CREATE TYPE "SigningState" AS ENUM ('WAITING', 'CALLED', 'DONE', 'SKIPPED');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('NEW', 'TALKING', 'AGREED', 'CLOSED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "slotId" UUID;

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "bookGivenAt" TIMESTAMPTZ(3),
ADD COLUMN     "calledAt" TIMESTAMPTZ(3),
ADD COLUMN     "dedication" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "nearSentAt" TIMESTAMPTZ(3),
ADD COLUMN     "queueNumber" INTEGER,
ADD COLUMN     "signedAt" TIMESTAMPTZ(3),
ADD COLUMN     "signing" "SigningState" NOT NULL DEFAULT 'WAITING',
ADD COLUMN     "slotId" UUID;

-- AlterTable
ALTER TABLE "TicketType" ADD COLUMN     "withBook" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SigningDay" (
    "eventId" UUID NOT NULL,
    "arrivedOnly" BOOLEAN NOT NULL DEFAULT true,
    "paused" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "SigningDay_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "SigningSlot" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "taken" INTEGER NOT NULL DEFAULT 0,
    "firstNumber" INTEGER NOT NULL,
    "numbers" INTEGER NOT NULL,

    CONSTRAINT "SigningSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventArchive" (
    "eventId" UUID NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT false,
    "text" JSONB NOT NULL,
    "videos" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EventArchive_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "ArchivePhoto" (
    "eventId" UUID NOT NULL,
    "mediaId" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ArchivePhoto_pkey" PRIMARY KEY ("eventId","mediaId")
);

-- CreateTable
CREATE TABLE "ArchiveFile" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "size" INTEGER NOT NULL,
    "title" JSONB NOT NULL,
    "position" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArchiveFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRequest" (
    "id" UUID NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'NEW',
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "typeId" UUID,
    "day" DATE,
    "guests" INTEGER NOT NULL,
    "budget" TEXT NOT NULL,
    "wantedGuest" TEXT NOT NULL,
    "services" TEXT[],
    "message" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "searchText" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EventRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRequestNote" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "authorId" UUID,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventRequestNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SigningSlot_eventId_startsAt_idx" ON "SigningSlot"("eventId", "startsAt");

-- CreateIndex
CREATE INDEX "ArchivePhoto_mediaId_idx" ON "ArchivePhoto"("mediaId");

-- CreateIndex
CREATE INDEX "ArchiveFile_eventId_idx" ON "ArchiveFile"("eventId");

-- CreateIndex
CREATE INDEX "EventRequest_status_createdAt_idx" ON "EventRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "EventRequest_typeId_idx" ON "EventRequest"("typeId");

-- CreateIndex
CREATE INDEX "EventRequestNote_requestId_idx" ON "EventRequestNote"("requestId");

-- CreateIndex
CREATE INDEX "EventRequestNote_authorId_idx" ON "EventRequestNote"("authorId");

-- CreateIndex
CREATE INDEX "Order_slotId_idx" ON "Order"("slotId");

-- CreateIndex
CREATE INDEX "Ticket_slotId_idx" ON "Ticket"("slotId");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_eventId_queueNumber_key" ON "Ticket"("eventId", "queueNumber");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "SigningSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "SigningSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SigningDay" ADD CONSTRAINT "SigningDay_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SigningSlot" ADD CONSTRAINT "SigningSlot_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "SigningDay"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventArchive" ADD CONSTRAINT "EventArchive_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArchivePhoto" ADD CONSTRAINT "ArchivePhoto_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "EventArchive"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArchivePhoto" ADD CONSTRAINT "ArchivePhoto_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArchiveFile" ADD CONSTRAINT "ArchiveFile_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "EventArchive"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRequest" ADD CONSTRAINT "EventRequest_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "EventType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRequestNote" ADD CONSTRAINT "EventRequestNote_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "EventRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRequestNote" ADD CONSTRAINT "EventRequestNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Bir vaxta limitdən artıq adam yazılmasına qarşı son qoruma.
ALTER TABLE "SigningSlot" ADD CONSTRAINT "SigningSlot_taken_check" CHECK ("taken" >= 0 AND "taken" <= "capacity");
ALTER TABLE "SigningSlot" ADD CONSTRAINT "SigningSlot_time_check" CHECK ("endsAt" > "startsAt");
-- Eyni anda masada yalnız bir nəfər ola bilər.
CREATE UNIQUE INDEX "Ticket_called_key" ON "Ticket"("eventId") WHERE "signing" = 'CALLED' AND "cancelledAt" IS NULL;

UPDATE "Role" SET "permissions" = "permissions" || ARRAY['signing.run','request.manage'] WHERE "key" IN ('ADMIN', 'EVENT_MANAGER');
UPDATE "Role" SET "permissions" = "permissions" || ARRAY['signing.run'] WHERE "key" = 'CHECKIN_STAFF';

-- CreateEnum
CREATE TYPE "LiveRoomRole" AS ENUM ('HOST', 'SPEAKER', 'LISTENER');

-- CreateTable
CREATE TABLE "live_rooms" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "title" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "live_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_room_participants" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "LiveRoomRole" NOT NULL DEFAULT 'LISTENER',
    "raisedHandAt" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "live_room_participants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "live_rooms_communityId_endedAt_idx" ON "live_rooms"("communityId", "endedAt");

-- CreatePartialUniqueIndex: enforces "at most one active room per community"
-- at the database level. Prisma's schema DSL can't express a conditional
-- unique constraint, so this is hand-added as raw SQL -- see the comment
-- above `model LiveRoom` in schema.prisma.
CREATE UNIQUE INDEX "live_rooms_one_active_per_community" ON "live_rooms"("communityId") WHERE "endedAt" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "live_room_participants_roomId_userId_key" ON "live_room_participants"("roomId", "userId");

-- AddForeignKey
ALTER TABLE "live_rooms" ADD CONSTRAINT "live_rooms_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_rooms" ADD CONSTRAINT "live_rooms_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_room_participants" ADD CONSTRAINT "live_room_participants_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "live_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_room_participants" ADD CONSTRAINT "live_room_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- DropForeignKey
ALTER TABLE "posts" DROP CONSTRAINT "posts_channelId_fkey";

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

import { Module } from '@nestjs/common';

import { AppService } from './app.service';
import { AppController } from './app.controller';

import { AuthModule } from './auth/auth.module';

import { PostModule } from './post/post.module';
import { PostService } from './post/post.service';

import { PrismaModule } from './prisma/prisma.module';
import { PrismaService } from './prisma/prisma.service';

import { AssetModule } from './upload/asset.module';
import { AssetService } from './upload/asset.service';

import { LikeModule } from './like/like.module';
import { CommentModule } from './comment/comment.module';
import { FollowModule } from './follow/follow.module';
import { UserModule } from './user/user.module';
import { SearchModule } from './search/search.module';
import { ConversationModule } from './conversation/conversation.module';
import { AiModule } from './ai/ai.module';
import { ChallengeModule } from './challenge/challenge.module';
import { CommunityModule } from './community/community.module';
import { ReelModule } from './reel/reel.module';
import { StoryModule } from './story/story.module';
import { PortfolioModule } from './portfolio/portfolio.module';
import { LiveRoomModule } from './live-room/live-room.module';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
    PostModule,
    AssetModule,
    LikeModule,
    CommentModule,
    FollowModule,
    UserModule,
    SearchModule,
    ConversationModule,
    AiModule,
    ChallengeModule,
    CommunityModule,
    ReelModule,
    StoryModule,
    PortfolioModule,
    LiveRoomModule,
  ],
  controllers: [AppController],
  providers: [AppService, PrismaService, PostService, AssetService],
})
export class AppModule {}

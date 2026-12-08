import { Module } from '@nestjs/common';
import { PostService } from './post.service';
import { PostController } from './post.controller';
import { AiModule } from 'src/ai/ai.module';
import { CommunityModule } from 'src/community/community.module';

@Module({
  imports: [AiModule, CommunityModule],
  providers: [PostService],
  controllers: [PostController],
})
export class PostModule {}

import { Controller, Delete, Param, Post, UseGuards } from '@nestjs/common';
import { LikeService } from './like.service';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

@Controller('post/:postId/like')
@UseGuards(JwtAuthGuard)
export class LikeController {
  constructor(private readonly likeService: LikeService) {}

  @Post()
  like(
    @Param('postId') postId: string,
    @CurrentUser() user: SafeUser,
  ): Promise<{ liked: boolean }> {
    return this.likeService.like(postId, user.id);
  }

  @Delete()
  unlike(
    @Param('postId') postId: string,
    @CurrentUser() user: SafeUser,
  ): Promise<{ liked: boolean }> {
    return this.likeService.unlike(postId, user.id);
  }
}

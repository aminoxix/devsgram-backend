import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CommentService } from './comment.service';
import { CreateCommentDTO } from './dto';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from 'src/auth/optional-jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

@Controller()
export class CommentController {
  constructor(private readonly commentService: CommentService) {}

  @UseGuards(JwtAuthGuard)
  @Post('post/:postId/comment')
  create(
    @Param('postId') postId: string,
    @Body() dto: CreateCommentDTO,
    @CurrentUser() user: SafeUser,
  ) {
    return this.commentService.create(postId, user.id, dto);
  }

  // Optional auth: a public-feed post's comments stay readable anonymously
  // (matches /post/published's own browsing model), but a channel post's
  // comments need an identity to check community membership against --
  // listForPost() 404s for those when userId is undefined.
  @UseGuards(OptionalJwtAuthGuard)
  @Get('post/:postId/comments')
  list(@Param('postId') postId: string, @CurrentUser() user: SafeUser | false) {
    return this.commentService.listForPost(postId, user ? user.id : undefined);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('comment/:commentId')
  delete(
    @Param('commentId') commentId: string,
    @CurrentUser() user: SafeUser,
  ) {
    return this.commentService.delete(commentId, user.id);
  }
}

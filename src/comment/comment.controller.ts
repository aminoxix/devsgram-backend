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

  @Get('post/:postId/comments')
  list(@Param('postId') postId: string) {
    return this.commentService.listForPost(postId);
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

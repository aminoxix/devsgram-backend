import { PostDTO } from './dto';
import { PostService, PublicPostDTO } from './post.service';
import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';

@Controller('post')
export class PostController {
  constructor(private readonly postService: PostService) {}

  @UseGuards(JwtAuthGuard)
  @Post('create')
  create(
    @Body() dto: PostDTO,
    @CurrentUser() user: { id: string },
  ): Promise<string> {
    return this.postService.create(dto, user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('all')
  getAll(@CurrentUser() user: { id: string }): Promise<PostDTO[]> {
    return this.postService.getAll(user.id);
  }

  @Get('published')
  getAllPublished(): Promise<PublicPostDTO[]> {
    return this.postService.getAllPublished();
  }

  @UseGuards(JwtAuthGuard)
  @Get('drafts')
  getAllDrafts(@CurrentUser() user: { id: string }): Promise<PostDTO[]> {
    return this.postService.getAllDrafts(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('update')
  update(
    @Body() dto: PostDTO,
    @CurrentUser() user: { id: string },
  ): Promise<string> {
    return this.postService.update(dto, user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('delete')
  delete(
    @Body() post: { id: string },
    @CurrentUser() user: { id: string },
  ): Promise<string> {
    return this.postService.delete(post, user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('delete-many')
  deleteMany(
    @Body() post: { ids: string[] },
    @CurrentUser() user: { id: string },
  ): Promise<string> {
    return this.postService.deleteMany(post, user.id);
  }
}

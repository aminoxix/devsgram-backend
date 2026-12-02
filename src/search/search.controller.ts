import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { SearchService } from './search.service';
import { SearchQueryDTO } from './dto';
import { OptionalJwtAuthGuard } from 'src/auth/optional-jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  search(
    @Query() query: SearchQueryDTO,
    @CurrentUser() user: { id: string } | false,
  ) {
    return this.searchService.search(query.q ?? '', user ? user.id : undefined);
  }
}

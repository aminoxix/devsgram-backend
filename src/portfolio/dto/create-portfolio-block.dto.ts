import { PortfolioBlockType } from '@prisma/client';
import { IsEnum, IsObject } from 'class-validator';

// `content`'s actual required fields depend on `type` (TEXT needs `text`,
// IMAGE needs `imageUrl`, etc.) -- validated against `type` in
// PortfolioService.validateBlockContent() rather than as a class-validator
// discriminated union, which this project's dependencies don't include
// support for.
export class CreatePortfolioBlockDTO {
  @IsEnum(PortfolioBlockType)
  type: PortfolioBlockType;

  @IsObject()
  content: Record<string, unknown>;
}

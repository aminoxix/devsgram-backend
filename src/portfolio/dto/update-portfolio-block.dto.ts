import { IsObject } from 'class-validator';

// A block's `type` is fixed at creation -- only `content` can be edited
// (same shape rule CreatePortfolioBlockDTO's comment explains), validated
// against the block's existing `type` in PortfolioService.
export class UpdatePortfolioBlockDTO {
  @IsObject()
  content: Record<string, unknown>;
}

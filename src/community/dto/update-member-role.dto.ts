import { CommunityRole } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateMemberRoleDTO {
  @IsEnum(CommunityRole)
  role: CommunityRole;
}

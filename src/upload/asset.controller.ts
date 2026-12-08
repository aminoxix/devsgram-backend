import { AssetDTO } from './dto/asset.dto';
import { AssetService } from './asset.service';
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

// Was unguarded -- anyone, logged in or not, could request a write-SAS
// token for an arbitrary blob name against our storage account. Every
// caller of this endpoint (post composer, now the reel composer) is already
// required to be logged in to publish, so this was never actually relied on
// to work anonymously; closing it just matches the access the feature using
// it already assumes. The caller's id also now namespaces the generated
// blob name (see AssetService) instead of trusting the client's filename
// as-is.
@Controller('asset')
@UseGuards(JwtAuthGuard)
export class AssetController {
  constructor(private readonly assetService: AssetService) {}
  @Post('upload')
  upload(@Body() dto: AssetDTO, @CurrentUser() user: SafeUser): Promise<string> {
    return this.assetService.upload(dto, user.id);
  }
}

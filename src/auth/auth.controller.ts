import { AuthService, AuthResponse } from './auth.service';
import { LoginUserDTO, SignupUserDTO } from './dto';
import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import { CurrentUser } from './current-user.decorator';
import { SafeUser } from './jwt.strategy';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}
  @Post('login')
  async login(@Body() dto: LoginUserDTO): Promise<AuthResponse> {
    return await this.authService.login(dto);
  }

  @Post('register')
  async register(@Body() dto: SignupUserDTO): Promise<AuthResponse> {
    return await this.authService.register(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@CurrentUser() user: SafeUser): Promise<SafeUser> {
    return user;
  }
}

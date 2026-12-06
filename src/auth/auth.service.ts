import { HttpException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import { LoginUserDTO, SignupUserDTO } from './dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { hashPassword, verifyPassword } from './password.util';
import { isUniqueConstraintViolation } from 'src/common/prisma.helpers';

export type AuthResponse = {
  accessToken: string;
  user: {
    id: string;
    email: string;
    username: string | null;
  };
};

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
  ) {}

  private toAuthResponse(user: Pick<User, 'id' | 'email' | 'username'>): AuthResponse {
    return {
      accessToken: this.jwt.sign({ sub: user.id, email: user.email }),
      user: { id: user.id, email: user.email, username: user.username },
    };
  }

  async login({ identifier, password }: LoginUserDTO): Promise<AuthResponse> {
    // Matches either field in one query rather than guessing which one
    // from the identifier's shape (e.g. "does it contain @") -- usernames
    // aren't validated against containing "@" at signup, so a heuristic
    // guess would misroute a username like "dev@night" to the email
    // lookup and 401 a real account. findFirst (not findUnique) because
    // Prisma's unique-where type requires picking one field, not an OR
    // across two.
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: identifier }, { username: identifier }] },
    });
    if (!user) {
      throw new HttpException('Unauthorized user.', 401);
    }
    let isAuthorized: boolean;
    try {
      isAuthorized = await verifyPassword(user.hashPassword, password);
    } catch {
      throw new HttpException('Unauthorized user.', 401);
    }
    if (!isAuthorized) {
      throw new HttpException('Unauthorized user.', 401);
    }
    return this.toAuthResponse(user);
  }

  async register({
    email,
    password,
    username,
  }: SignupUserDTO): Promise<AuthResponse> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existing) {
      throw new HttpException('User already exists.', 409);
    }
    try {
      const hashedPassword = await hashPassword(password);
      const user = await this.prisma.user.create({
        data: { email, hashPassword: hashedPassword, username },
      });
      return this.toAuthResponse(user);
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new HttpException('Username already taken.', 409);
      }
      throw new HttpException('Something went wrong.', 500);
    }
  }
}

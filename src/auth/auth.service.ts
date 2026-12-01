import { HttpException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import { LoginUserDTO, SignupUserDTO } from './dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { hashPassword, verifyPassword } from './password.util';

export type AuthResponse = {
  accessToken: string;
  user: {
    id: string;
    email: string;
    username: string | null;
  };
};

const PRISMA_UNIQUE_CONSTRAINT = 'P2002';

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

  async login({ email, password }: LoginUserDTO): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({
      where: { email },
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
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PRISMA_UNIQUE_CONSTRAINT
      ) {
        throw new HttpException('Username already taken.', 409);
      }
      throw new HttpException('Something went wrong.', 500);
    }
  }
}

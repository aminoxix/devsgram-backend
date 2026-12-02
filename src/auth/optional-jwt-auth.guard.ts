import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

// Like JwtAuthGuard, but never rejects the request: req.user is set when a
// valid token is present, and left undefined otherwise. For endpoints that
// are public but behave differently for a logged-in caller (e.g. marking
// which posts the current user has liked).
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = unknown>(_err: unknown, user: TUser): TUser {
    return user;
  }
}

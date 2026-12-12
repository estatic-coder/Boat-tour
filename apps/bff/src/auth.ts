import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import type { Role } from '@excursions/shared-types';

export interface AuthUser {
  sub: string;
  email: string;
  fullName: string;
  role: Role;
}

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export function getJwtSecret(): string {
  return process.env.JWT_SECRET ?? 'change_me_jwt_secret_at_least_32_chars';
}

export function signAuthJwt(user: { id: string; email: string; fullName: string; role: Role }): string {
  return jwt.sign(
    { sub: user.id, email: user.email, fullName: user.fullName, role: user.role },
    getJwtSecret(),
    { expiresIn: (process.env.JWT_EXPIRES_IN ?? '12h') as jwt.SignOptions['expiresIn'] },
  );
}

export function verifyAuthJwt(token: string): AuthUser {
  try {
    return jwt.verify(token, getJwtSecret()) as AuthUser;
  } catch {
    throw new UnauthorizedException('Invalid or expired token');
  }
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers?.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer token');
    }
    const token = authHeader.slice(7).trim();
    req.user = verifyAuthJwt(token);
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const req = context.switchToHttp().getRequest();
    const user = req.user as AuthUser | undefined;
    if (!user) throw new UnauthorizedException('Authentication required');
    if (!required.includes(user.role)) {
      throw new ForbiddenException(`Role ${user.role} lacks permission`);
    }
    return true;
  }
}

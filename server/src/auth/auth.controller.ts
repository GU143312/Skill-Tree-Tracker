import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import type { AuthenticatedRequest } from './auth.types';

type LoginBody = {
  email?: string;
  password?: string;
};

type RegisterBody = {
  email?: string;
  password?: string;
  displayName?: string;
  role?: string;
};

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  async login(@Body() body: LoginBody) {
    const email = body.email?.trim().toLowerCase();
    const password = body.password?.trim();

    if (!email || !password) {
      throw new BadRequestException('Email and password are required.');
    }

    return this.authService.validateLogin(email, password);
  }

  @Post('register')
  async register(@Body() body: RegisterBody) {
    const email = body.email?.trim().toLowerCase();
    const password = body.password?.trim();
    const displayName = body.displayName?.trim();
    const role = body.role?.trim().toLowerCase();

    if (!email || !password || !displayName || !role) {
      throw new BadRequestException(
        'Email, password, displayName, and role are required.',
      );
    }

    if (role !== 'teacher' && role !== 'student') {
      throw new BadRequestException('Role must be either teacher or student.');
    }

    return this.authService.register({
      email,
      password,
      displayName,
      role,
    });
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@Req() req: AuthenticatedRequest) {
    return this.authService.getCurrentUser(req.user!.userId);
  }
}

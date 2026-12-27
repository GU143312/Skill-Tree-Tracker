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

import { loginBodySchema, registerBodySchema } from './auth.schema';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  async login(@Body() body: unknown) {
    const parsed = loginBodySchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException('Enter a valid email and password.');
    return this.authService.validateLogin(
      parsed.data.email,
      parsed.data.password,
    );
  }

  @Post('register')
  async register(@Body() body: unknown) {
    const parsed = registerBodySchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException(
        'Check your email, password (6–128 characters), display name (1–80 characters) and role.',
      );
    return this.authService.register(parsed.data);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@Req() req: AuthenticatedRequest) {
    return this.authService.getCurrentUser(req.user!.userId);
  }
}

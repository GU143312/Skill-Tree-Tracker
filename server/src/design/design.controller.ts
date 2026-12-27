import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { parse } from '../courses/course-input';
import { publishSchema, saveSchema, stampSchema } from './document';
import { DesignService } from './design.service';

@UseGuards(AuthGuard)
@Controller()
export class DesignController {
  constructor(private readonly design: DesignService) {}
  @Get('course-kits')
  kits(@Req() req: AuthenticatedRequest) {
    return this.design.kits(req.user!);
  }
  @Get('course-kits/:key')
  kit(@Req() req: AuthenticatedRequest, @Param('key') key: string) {
    return this.design.kit(req.user!, key);
  }
  @Post('course-kits/:key/import')
  install(@Req() req: AuthenticatedRequest, @Param('key') key: string) {
    return this.design.install(req.user!, key);
  }
  @Get('learning/nodes/:id/resources/:file')
  asset(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('file') file: string,
  ) {
    return this.design.asset(req.user!, id, file);
  }
  @Post('courses/:id/copy')
  copy(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { title } = parse(
      z.object({ title: z.string().trim().min(1).max(160) }).strict(),
      body,
    );
    return this.design.copy(req.user!, id, title);
  }
  @Get('courses/:id/design')
  get(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.design.get(req.user!, id);
  }
  @Patch('courses/:id/design')
  save(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.design.save(req.user!, id, parse(saveSchema, body));
  }
  @Post('courses/:id/design/discard')
  discard(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.design.discard(req.user!, id, parse(stampSchema, body));
  }
  @Post('courses/:id/design/publish')
  publish(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.design.publish(req.user!, id, parse(publishSchema, body));
  }
}

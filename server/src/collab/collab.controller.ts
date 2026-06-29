import { Controller, Get } from '@nestjs/common';

@Controller('collab')
export class CollabController {
  @Get()
  status() {
    return { protocol: 'websocket', status: 'ready' };
  }
}

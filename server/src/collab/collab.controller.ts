import { Controller, Get } from '@nestjs/common';
import { HocusPocusService } from './hocuspocus.service';
@Controller('collab')
export class CollabController {
  constructor(private readonly service: HocusPocusService) {}
  @Get()
  status() {
    return this.service.status();
  }
}

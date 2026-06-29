import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { HealthController } from './health/health.controller';
import { AppService } from './app.service';
import { HocusPocusService } from './collab/hocuspocus.service';
import { WebsocketGateway } from './gateways/websocket/websocket.gateway';
import { PrismaService } from './prisma.service';
import { TreeController } from './tree/tree.controller';
import { TreeService } from './tree/tree.service';
import { AssessmentController } from './assessment/assessment.controller';
import { AssessmentService } from './assessment/assessment.service';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { CollabController } from './collab/collab.controller';
import { CourseController } from './courses/course.controller';
import { CourseService } from './courses/course.service';
import { DemoSeedService } from './demo-seed.service';

//NestJS应用的根模块
@Module({
  imports: [],
  controllers: [
    AppController,
    HealthController,
    TreeController,
    AssessmentController,
    AuthController,
    CourseController,
    CollabController,
  ],
  providers: [
    AppService,
    PrismaService,
    TreeService,
    WebsocketGateway,
    HocusPocusService,
    AssessmentService,
    AuthService,
    CourseService,
    DemoSeedService,
  ],
})
export class AppModule {}

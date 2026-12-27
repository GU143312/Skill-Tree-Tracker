import { ProjectController } from './projects/project.controller';
import { ProjectService } from './projects/project.service';
import { TeachingService } from './teaching/teaching.service';
import { TeachingController } from './teaching/teaching.controller';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { HealthController } from './health/health.controller';
import { AppService } from './app.service';
import { HocusPocusService } from './collab/hocuspocus.service';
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
import { RosterService } from './courses/roster.service';
import { RosterController } from './courses/roster.controller';
import { LearningController } from './learning/learning.controller';
import { LearningService } from './learning/learning.service';
import { DemoSeedService } from './demo-seed.service';
import { DesignController } from './design/design.controller';
import { DesignService } from './design/design.service';

//NestJS应用的根模块
@Module({
  imports: [],
  controllers: [
    ProjectController,
    DesignController,
    AppController,
    HealthController,
    TreeController,
    AssessmentController,
    AuthController,
    CourseController,
    RosterController,
    LearningController,
    TeachingController,
    CollabController,
  ],
  providers: [
    ProjectService,
    DesignService,
    AppService,
    PrismaService,
    TreeService,
    HocusPocusService,
    AssessmentService,
    AuthService,
    CourseService,
    RosterService,
    LearningService,
    TeachingService,
    DemoSeedService,
  ],
})
export class AppModule {}

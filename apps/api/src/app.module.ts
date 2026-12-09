import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import * as path from "node:path";
import { PrismaModule } from "./prisma/prisma.module";
import { HealthModule } from "./modules/health/health.module";
import { AuthModule } from "./modules/auth/auth.module";
import { ProfilesModule } from "./modules/profiles/profiles.module";
import { AiModule } from "./modules/ai/ai.module";
import { MasteryModule } from "./modules/mastery/mastery.module";
import { HabitsModule } from "./modules/habits/habits.module";
import { GoalsModule } from "./modules/goals/goals.module";
import { ClassroomModule } from "./modules/classroom/classroom.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(process.cwd(), ".env"),
        path.resolve(process.cwd(), "../../.env"),
      ],
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    ProfilesModule,
    AiModule,
    MasteryModule,
    HabitsModule,
    GoalsModule,
    ClassroomModule,
  ],
})
export class AppModule {}

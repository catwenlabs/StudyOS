import { Global, Module } from "@nestjs/common";
import { HabitsController } from "./habits.controller";
import { HabitsService } from "./habits.service";

@Global()
@Module({
  controllers: [HabitsController],
  providers: [HabitsService],
  exports: [HabitsService],
})
export class HabitsModule {}

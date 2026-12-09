import { Global, Module } from "@nestjs/common";
import { ProfileContextService } from "../../common/profile-context.service";
import { MasteryService } from "./mastery.service";
import { ReviewsController } from "./reviews.controller";

@Global()
@Module({
  controllers: [ReviewsController],
  providers: [MasteryService, ProfileContextService],
  exports: [MasteryService, ProfileContextService],
})
export class MasteryModule {}

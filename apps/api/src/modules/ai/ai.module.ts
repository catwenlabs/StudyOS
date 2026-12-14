import { Global, Module } from "@nestjs/common";
import { AiGatewayService } from "./ai-gateway.service";
import { AiOutputReviewerService } from "./ai-output-reviewer.service";
import { SettingsController } from "./settings.controller";

@Global()
@Module({
  controllers: [SettingsController],
  providers: [AiOutputReviewerService, AiGatewayService],
  exports: [AiOutputReviewerService, AiGatewayService],
})
export class AiModule {}

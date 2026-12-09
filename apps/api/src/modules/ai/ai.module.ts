import { Global, Module } from "@nestjs/common";
import { AiGatewayService } from "./ai-gateway.service";
import { SettingsController } from "./settings.controller";

@Global()
@Module({
  controllers: [SettingsController],
  providers: [AiGatewayService],
  exports: [AiGatewayService],
})
export class AiModule {}

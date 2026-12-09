import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger("Bootstrap");

  app.setGlobalPrefix("api/v1");
  app.enableCors({
    origin: process.env.WEB_ORIGIN || "http://localhost:3000",
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "X-Learner-Profile-Id"],
  });

  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port);
  logger.log(`StudyOS API listening on http://localhost:${port}/api/v1`);
}

bootstrap();

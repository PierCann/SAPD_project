import { GamePipeline } from './modules/transport/game-pipeline';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { loadConfig } from './config';

export function configureApp(app: INestApplication) {
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));
}

async function bootstrap() {
  const config = loadConfig();
  const app = await NestFactory.create(AppModule.register(config), { bufferLogs: true });
  configureApp(app);
  app.enableShutdownHooks();
  await app.init();
  await app.get(GamePipeline).recoverTimers();
  await app.listen(config.port);
}

if (require.main === module) void bootstrap();

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ExpressAdapter } from '@nestjs/platform-express';
import * as dotenv from 'dotenv';
import 'reflect-metadata';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { ConfigurationModule } from './configuration/configuration.module';
import { ConfigurationService } from './configuration/configuration.service';

async function bootstrap() {
  dotenv.config();
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    new ExpressAdapter(),
    { bufferLogs: false },
  );

  configureApp(app);

  const configService = app
    .select(ConfigurationModule)
    .get(ConfigurationService);

  // Starts listening for shutdown hooks (closes the database connection).
  if (!configService.isDevelopment) {
    app.enableShutdownHooks();
  }

  await app.listen(configService.port, '0.0.0.0');

  console.info(`server running on ${await app.getUrl()} `);

  return app;
}
void bootstrap();

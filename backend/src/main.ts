import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { SocketAdapter } from './realtime/socket.adapter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService);
  const logger = new Logger('HTTP');
  app.enableShutdownHooks();
  app.use(helmet());
  app.use(cookieParser());
  app.use((request: Request, _response: Response, next: NextFunction) => {
    logger.log(`${request.method} ${request.originalUrl}`);
    next();
  });
  app.setGlobalPrefix('api');
  const clientUrl = config.getOrThrow<string>('clientUrl');
  app.enableCors({ origin: clientUrl, credentials: true });
  app.useWebSocketAdapter(new SocketAdapter(app, clientUrl));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useLogger(['log', 'warn', 'error']);
  await app.listen(config.get<number>('port', 5000));
}

void bootstrap();

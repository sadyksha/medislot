import { ClassSerializerInterceptor, INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

/** Shared HTTP setup used by main.ts and the end-to-end tests. */
export function configureApp(app: INestApplication): void {
  const rawOrigins = process.env.CORS_ORIGIN?.trim();
  const origin =
    !rawOrigins || rawOrigins === '*'
      ? '*'
      : rawOrigins
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);

  app.enableCors({ origin });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
}

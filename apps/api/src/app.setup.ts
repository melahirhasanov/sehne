import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { ApiError } from '@sehne/shared';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import type { Env } from './config/env.js';
import { ACCESS_COOKIE } from './auth/session.service.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Bankın və video serverin öz sorğuları: Origin yoxdur, əvəzində imza yoxlanır. */
const SIGNED_PATHS = new Set(['/api/v1/payments/callback', '/api/v1/lessons/webhook']);

/** main.ts və testlər eyni qurulumdan istifadə edir. */
export function setupApp(app: NestExpressApplication, env: Env) {
  // Sayt API-yə eyni serverdən müraciət edir, istifadəçinin IP-si yalnız ondan qəbul olunur.
  app.set('trust proxy', 'loopback');
  app.setGlobalPrefix('api/v1');
  // 200 suallıq hovuz susmaya görə olan 100 KB-a sığmır.
  app.useBodyParser('json', { limit: '2mb', type: ['application/json', 'application/webhook+json'] });
  app.use(helmet());
  app.use(cookieParser());
  // CSRF: dəyişiklik edən sorğu yalnız öz saytımızdan gələ bilər.
  app.use((request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    if (SAFE.has(request.method) || SIGNED_PATHS.has(request.path) || request.get('origin') === env.WEB_ORIGIN) return next();
    response.status(403).json({ code: 'BAD_ORIGIN', message: 'Sorğu saytın özündən gəlməlidir' } satisfies ApiError);
  });
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
  if (env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder().setTitle('Səhnə API').setVersion('1').addCookieAuth(ACCESS_COOKIE).build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  }
}

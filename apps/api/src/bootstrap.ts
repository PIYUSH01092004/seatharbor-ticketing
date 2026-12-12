import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter.js';

export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);
  const nodeEnv = config.get<string>('NODE_ENV') ?? process.env.NODE_ENV ?? 'development';

  const httpAdapter = app.getHttpAdapter();
  const expressInstance = httpAdapter?.getInstance?.() as
    { set?: (key: string, val: unknown) => void } | undefined;
  const trustProxyRaw = config.get<string>('TRUST_PROXY') ?? process.env.TRUST_PROXY;
  if (
    (trustProxyRaw === '1' || trustProxyRaw === 'true') &&
    expressInstance &&
    typeof expressInstance.set === 'function'
  ) {
    expressInstance.set('trust proxy', 1);
  }

  app.setGlobalPrefix('api');

  app.use(
    helmet({
      contentSecurityPolicy: nodeEnv === 'production' ? undefined : false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const corsOriginsRaw =
    config.get<string>('CORS_ORIGIN') ?? process.env.CORS_ORIGIN ?? 'http://localhost:5173';
  const allowedOrigins = corsOriginsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'X-Idempotent-Replay'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  app.useGlobalFilters(new GlobalExceptionFilter());

  const enableSwagger =
    (config.get<string>('ENABLE_SWAGGER') ?? (nodeEnv !== 'production' ? 'true' : 'false')) ===
    'true';

  if (enableSwagger && nodeEnv !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('SeatHarbor Event Ticketing API')
      .setDescription(
        'RESTful API for concurrency-safe event discovery, booking, and administration.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
    });
  }
}

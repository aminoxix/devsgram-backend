// Must run before any other import touches process.env: nothing else in
// this app loads .env (Prisma Client only resolves DATABASE_URL internally,
// via its own schema-scoped lookup, not a general-purpose dotenv load), so
// every other .env var (ANTHROPIC_API_KEY, AZURE_BLOB_STORAGE_*, ...) was
// silently never reaching process.env until now.
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // remove not defined properties & save server to get any unwanted data
    }),
  ); // important: dto won't work, for validation
  await app.listen(8000);
}
bootstrap();

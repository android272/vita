import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { applyWebCors } from './cors.js';
import { readPort } from './read-port.js';

const DEFAULT_PORT = 3001;

async function bootstrap(): Promise<void> {
  const port = readPort(process.env.PORT, DEFAULT_PORT);
  const app = await NestFactory.create(AppModule);
  applyWebCors(app, process.env.WEB_ORIGIN);
  app.enableShutdownHooks();
  // Bind every interface so a published container port can reach the API.
  await app.listen(port, '0.0.0.0');
  console.log(`Vita API listening on port ${port}`);
}

try {
  await bootstrap();
} catch (error: unknown) {
  const message =
    error instanceof Error ? error.message : 'Failed to start Vita API';
  console.error(message);
  process.exit(1);
}

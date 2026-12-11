import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { readPort } from './read-port.js';

const DEFAULT_PORT = 3001;

async function bootstrap(): Promise<void> {
  const port = readPort(process.env.PORT, DEFAULT_PORT);
  const app = await NestFactory.create(AppModule);
  await app.listen(port);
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

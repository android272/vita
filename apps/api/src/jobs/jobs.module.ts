import { Module } from '@nestjs/common';
import { ExampleProcessor } from './example.processor.js';
import { JobsService } from './jobs.service.js';
import { readRedisConnection } from './redis-config.js';
import { REDIS_PING, pingRedis, type RedisPing } from './redis-ping.js';

@Module({
  providers: [
    ExampleProcessor,
    JobsService,
    {
      provide: REDIS_PING,
      useFactory: (): RedisPing => {
        return () => pingRedis(readRedisConnection());
      },
    },
  ],
  exports: [JobsService, REDIS_PING],
})
export class JobsModule {}

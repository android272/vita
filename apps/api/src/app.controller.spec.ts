import { Test, type TestingModule } from '@nestjs/testing';
import { createHealthStatus } from '@vita/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = moduleRef.get(AppController);
  });

  it('returns the placeholder health status', () => {
    expect(appController.getHealth()).toEqual(createHealthStatus());
  });
});

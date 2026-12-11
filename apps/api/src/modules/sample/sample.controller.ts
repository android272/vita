import { Controller, Get } from '@nestjs/common';
import { RequireModule } from '../../registry/require-module.js';

export interface SampleModuleStatus {
  moduleId: 'sample';
  status: 'ok';
}

/**
 * Reference route for the module gate. Feature modules use the same
 * decorator and reach shared data only through the repository layer.
 */
@Controller('sample')
@RequireModule('sample')
export class SampleController {
  @Get()
  getSample(): SampleModuleStatus {
    return { moduleId: 'sample', status: 'ok' };
  }
}

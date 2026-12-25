import { Injectable } from '@nestjs/common';
import { kitchenExporters } from '../modules/kitchen-surfaces.js';
import { EXPORT_CATALOG, type ExportCatalog } from './export-types.js';

export { EXPORT_CATALOG };

@Injectable()
export class MonorepoExportCatalog implements ExportCatalog {
  exporters() {
    return kitchenExporters();
  }
}

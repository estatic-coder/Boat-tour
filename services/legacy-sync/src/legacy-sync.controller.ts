import { Body, Controller, Get, Header, Post } from '@nestjs/common';
import { LegacySyncService } from './legacy-sync.service.js';

@Controller('internal')
export class LegacySyncController {
  constructor(private readonly svc: LegacySyncService) {}

  @Get('health')
  health() {
    return this.svc.health();
  }

  @Post('legacy/poll')
  poll() {
    return this.svc.pollDirectory();
  }

  @Post('legacy/upload')
  upload(@Body() body: { filename: string; content: string }) {
    return this.svc.importCsvContent(body.filename || 'manual-upload.csv', body.content || '');
  }

  @Get('legacy/export')
  exportCsv() {
    return this.svc.exportReconciledManifest();
  }

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  metrics() {
    return this.svc.metricsText();
  }

  @Get('legacy/status')
  status() {
    return this.svc.getStatus();
  }
}

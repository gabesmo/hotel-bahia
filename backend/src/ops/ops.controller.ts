import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Public } from '../auth/auth.decorators.js';
import type { Env } from '../config/env.js';
import { MetricsService } from './metrics.service.js';

@Controller()
export class OpsController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService<Env, true>,
    private readonly metrics: MetricsService,
  ) {}

  /** Usado por el HEALTHCHECK de Docker y el monitor externo. 503 si la BD no responde. */
  @Public()
  @Get('health')
  async health() {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({ status: 'error', db: 'down' });
    }
    return { status: 'ok', db: 'up', uptime: Math.round(process.uptime()) };
  }

  @Public()
  @Get('version')
  version() {
    return {
      version: this.config.get('APP_VERSION', { infer: true }),
      commit: this.config.get('GIT_COMMIT', { infer: true }),
    };
  }

  @Public()
  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  metricsEndpoint() {
    return this.metrics.render();
  }
}

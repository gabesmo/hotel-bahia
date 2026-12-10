import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { type Observable, tap } from 'rxjs';
import { MetricsService } from './metrics.service.js';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const start = process.hrtime.bigint();
    // `finish` cubre tanto respuestas correctas como errores ya traducidos por Nest.
    res.once('finish', () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      // Se usa la ruta con patrón (/rooms/:id) para no explotar la cardinalidad.
      const route = (req.route?.path as string | undefined) ?? 'unmatched';
      this.metrics.observe(req.method, route, res.statusCode, seconds);
    });
    return next.handle().pipe(tap({ error: () => undefined }));
  }
}

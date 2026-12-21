import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { finalize, tap, type Observable } from 'rxjs';
import { recordHttpRequest } from './observability.js';

interface HttpMetricsContext {
  method: string;
}

interface HttpMetricsResponse {
  statusCode: number;
}

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<HttpMetricsContext>();
    const response = http.getResponse<HttpMetricsResponse>();
    const method = boundedMethod(request.method);
    const startedAt = performance.now();
    let recorded = false;

    const record = (statusCode: number): void => {
      if (recorded) return;
      recorded = true;
      const attributes = { 'http.request.method': method, 'http.response.status_code': statusCode };
      recordHttpRequest(performance.now() - startedAt, attributes);
    };

    return next.handle().pipe(
      tap({
        error: (error: unknown) => record(error instanceof HttpException ? error.getStatus() : 500),
      }),
      finalize(() => record(response.statusCode)),
    );
  }
}

function boundedMethod(method: string): string {
  switch (method.toUpperCase()) {
    case 'GET':
    case 'POST':
    case 'PUT':
    case 'PATCH':
    case 'DELETE':
    case 'OPTIONS':
    case 'HEAD':
      return method.toUpperCase();
    default:
      return 'OTHER';
  }
}

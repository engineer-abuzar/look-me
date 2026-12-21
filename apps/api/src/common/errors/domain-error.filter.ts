import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { DomainError } from '@creator/domain';
import type { ProblemDetails } from '@creator/api-types';

@Catch()
export class DomainErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<{
      status(status: number): { json(body: ProblemDetails): void };
    }>();
    const request = context.getRequest<{ url?: string }>();

    if (exception instanceof DomainError) {
      const body: ProblemDetails = {
        title: exception.message,
        status: exception.status,
        detail: exception.message,
        code: exception.code,
        ...(request.url === undefined ? {} : { instance: request.url }),
      };
      response.status(exception.status).json(body);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body: ProblemDetails = {
        title: exception.message,
        status,
        code: status === 404 ? 'NOT_FOUND' : 'VALIDATION_FAILED',
        ...(request.url === undefined ? {} : { instance: request.url }),
      };
      response.status(status).json(body);
      return;
    }

    response.status(500).json({
      title: 'Internal server error',
      status: 500,
      code: 'INTERNAL_ERROR',
      ...(request.url === undefined ? {} : { instance: request.url }),
    });
  }
}

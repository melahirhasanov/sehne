import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { type ApiError, apiErrorSchema } from '@sehne/shared';
import type { Response } from 'express';

const MESSAGES: Record<number, string> = {
  400: 'Sorğu yanlışdır',
  401: 'Əvvəlcə hesabına daxil ol',
  403: 'Bu əməliyyat üçün icazən yoxdur',
  404: 'Axtardığın məlumat tapılmadı',
  413: 'Göndərilən məlumat çox böyükdür',
  429: 'Çox tez-tez cəhd edirsən, bir az gözlə',
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    if (status >= 500) this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    response.status(status).json(this.body(exception, status));
  }

  private body(exception: unknown, status: number): ApiError {
    if (exception instanceof HttpException) {
      const parsed = apiErrorSchema.safeParse(exception.getResponse());
      if (parsed.success) return parsed.data;
    }
    // Daxili xətanın mətni istifadəçiyə göstərilmir.
    return {
      code: HttpStatus[status] ?? 'INTERNAL_SERVER_ERROR',
      message: MESSAGES[status] ?? 'Serverdə xəta baş verdi, bir az sonra yenidən yoxla',
    };
  }
}

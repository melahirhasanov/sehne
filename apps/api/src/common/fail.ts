import { HttpException } from '@nestjs/common';
import type { ApiError } from '@sehne/shared';

export const fail = (status: number, code: string, message: string, fields?: Record<string, string>) =>
  new HttpException({ code, message, ...(fields && { fields }) } satisfies ApiError, status);

export const notFound = () => fail(404, 'NOT_FOUND', 'Axtardığın məlumat tapılmadı');
export const forbidden = () => fail(403, 'FORBIDDEN', 'Bu əməliyyat üçün icazən yoxdur');

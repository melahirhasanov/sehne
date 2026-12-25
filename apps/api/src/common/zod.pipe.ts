import { applyDecorators, Injectable, type PipeTransform } from '@nestjs/common';
import { ApiBody } from '@nestjs/swagger';
import { type ZodType, z } from 'zod';
import { fail } from './fail.js';

@Injectable()
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
    throw fail(400, 'VALIDATION_FAILED', 'Göndərilən məlumat yanlışdır', fields);
  }
}

/** Sorğu gövdəsini OpenAPI sənədində göstərir. */
export const Accepts = (schema: ZodType) =>
  applyDecorators(ApiBody({ schema: z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'input' }) as never }));

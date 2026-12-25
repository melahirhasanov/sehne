import { Controller, Get, HttpStatus, Inject, Logger, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Health } from '@sehne/shared';
import type { Response } from 'express';
import { Public } from '../access/access.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOkResponse({ description: 'API və baza işləyir' })
  @ApiServiceUnavailableResponse({ description: 'Baza cavab vermir' })
  async check(@Res({ passthrough: true }) response: Response): Promise<Health> {
    let database: Health['database'] = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      this.logger.error('Baza cavab vermir', error instanceof Error ? error.stack : undefined);
      database = 'down';
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return { status: database === 'up' ? 'ok' : 'degraded', database, time: new Date().toISOString() };
  }
}

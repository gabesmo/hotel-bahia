import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { Role } from '../common/enums.js';
import { MonthQuery, YearQuery } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/** RF-07: panel administrativo (solo administrador). */
@Controller('reports')
@Roles(Role.ADMIN)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('occupancy')
  occupancy(@Query() query: MonthQuery) {
    return this.reports.occupancy(query.month);
  }

  @Get('revenue')
  revenue(@Query() query: YearQuery) {
    return this.reports.revenue(query.year);
  }

  @Get('reservations-by-status')
  byStatus(@Query() query: MonthQuery) {
    return this.reports.byStatus(query.month);
  }
}

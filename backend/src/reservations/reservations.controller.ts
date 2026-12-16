import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { type AuthUser, Public, Roles } from '../auth/auth.decorators.js';
import { Role } from '../common/enums.js';
import { AvailabilityService } from './availability.service.js';
import {
  AvailabilityQuery,
  CalendarQuery,
  CreateReservationDto,
  FreeRoomsQuery,
  ListReservationsQuery,
  UpdateReservationStatusDto,
} from './reservations.dto.js';
import { ReservationsService } from './reservations.service.js';

type AuthRequest = Request & { user: AuthUser };

@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  /** RF-02: público, para que el huésped vea qué hay libre y cuánto cuesta antes de ingresar. */
  @Public()
  @Get()
  byType(@Query() query: AvailabilityQuery) {
    return this.availability.byType(query.checkIn, query.checkOut, query.guests);
  }

  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @Get('rooms')
  rooms(@Query() query: FreeRoomsQuery) {
    return this.availability.freeRooms(query.checkIn, query.checkOut, query.roomTypeId);
  }

  /** RF-02: calendario mensual de ocupación para recepción. */
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @Get('calendar')
  calendar(@Query() query: CalendarQuery) {
    return this.availability.calendar(query.month);
  }
}

@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  /** Cualquier usuario con sesión reserva a su nombre. */
  @Post()
  create(@Req() req: AuthRequest, @Body() dto: CreateReservationDto) {
    return this.reservations.create(req.user, dto);
  }

  @Get('mine')
  mine(@Req() req: AuthRequest) {
    return this.reservations.mine(req.user);
  }

  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @Get()
  list(@Query() query: ListReservationsQuery) {
    return this.reservations.list(query);
  }

  @Get(':id')
  get(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.reservations.get(id, req.user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.reservations.cancel(id, req.user);
  }

  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @Patch(':id/status')
  advance(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateReservationStatusDto) {
    return this.reservations.advance(id, req.user, dto.status);
  }
}

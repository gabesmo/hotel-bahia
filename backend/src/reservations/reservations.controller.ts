import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, StreamableFile } from '@nestjs/common';
import type { Request } from 'express';
import { type AuthUser, Public, Roles } from '../auth/auth.decorators.js';
import { Role } from '../common/enums.js';
import { AvailabilityService } from './availability.service.js';
import {
  AddChargeDto,
  AvailabilityQuery,
  ChangeRoomDto,
  CalendarQuery,
  CreateReservationDto,
  FreeRoomsQuery,
  ListReservationsQuery,
  UpdateReservationStatusDto,
} from './reservations.dto.js';
import { ReservationsService } from './reservations.service.js';
import { StayService } from './stay.service.js';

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
  constructor(
    private readonly reservations: ReservationsService,
    private readonly stay: StayService,
  ) {}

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

  /** RF-06: cambio de habitación (recepción). */
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @Post(':id/room')
  @HttpCode(200)
  changeRoom(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeRoomDto) {
    return this.stay.changeRoom(id, req.user, dto);
  }

  /** RF-05: consumo del minibar cargado a la cuenta (recepción). */
  @Roles(Role.ADMIN, Role.RECEPTIONIST)
  @Post(':id/charges')
  addCharge(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddChargeDto) {
    return this.stay.addCharge(id, req.user, dto);
  }

  /** RF-06: cuenta (hospedaje + consumos). El huésped puede ver la suya. */
  @Get(':id/account')
  account(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.stay.account(id, req.user);
  }

  @Get(':id/account/pdf')
  async accountPdf(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    const { code, pdf } = await this.stay.accountPdf(id, req.user);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `attachment; filename="cuenta-${code}.pdf"` });
  }
}

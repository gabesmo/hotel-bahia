import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { Role } from '../common/enums.js';
import { CreateRoomDto, ListRoomsQuery, UpdateRoomDto, UpdateRoomStatusDto } from './rooms.dto.js';
import { RoomsService } from './rooms.service.js';

// El inventario es interno: solo personal (Recepción lee/cambia estado, Admin gestiona todo).
@Controller('rooms')
@Roles(Role.ADMIN, Role.RECEPTIONIST)
export class RoomsController {
  constructor(private readonly service: RoomsService) {}

  @Get()
  list(@Query() query: ListRoomsQuery) {
    return this.service.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id);
  }

  @Roles(Role.ADMIN)
  @Post()
  create(@Body() dto: CreateRoomDto) {
    return this.service.create(dto);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomDto) {
    return this.service.update(id, dto);
  }

  @Patch(':id/status')
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomStatusDto) {
    return this.service.setStatus(id, dto.status);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}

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
import { Public, Roles } from '../auth/auth.decorators.js';
import { Role } from '../common/enums.js';
import { CreateRoomTypeDto, ListRoomTypesQuery, UpdateRoomTypeDto } from './room-types.dto.js';
import { RoomTypesService } from './room-types.service.js';

@Controller('room-types')
export class RoomTypesController {
  constructor(private readonly service: RoomTypesService) {}

  // RF-01: el catálogo es público.
  @Public()
  @Get()
  list(@Query() query: ListRoomTypesQuery) {
    return this.service.list(query);
  }

  @Public()
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id);
  }

  @Roles(Role.ADMIN)
  @Post()
  create(@Body() dto: CreateRoomTypeDto) {
    return this.service.create(dto);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomTypeDto) {
    return this.service.update(id, dto);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}

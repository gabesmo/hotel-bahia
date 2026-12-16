import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { Role } from '../common/enums.js';
import { CreateSupplyItemDto, SetStockDto, UpdateSupplyItemDto } from './supplies.dto.js';
import { SuppliesService } from './supplies.service.js';

/** RF-05. Recepción consulta y repone; el catálogo de productos lo administra el administrador. */
@Controller('supplies')
@Roles(Role.ADMIN, Role.RECEPTIONIST)
export class SuppliesController {
  constructor(private readonly service: SuppliesService) {}

  @Get('items')
  listItems() {
    return this.service.listItems();
  }

  @Roles(Role.ADMIN)
  @Post('items')
  createItem(@Body() dto: CreateSupplyItemDto) {
    return this.service.createItem(dto);
  }

  @Roles(Role.ADMIN)
  @Patch('items/:id')
  updateItem(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSupplyItemDto) {
    return this.service.updateItem(id, dto);
  }

  @Get('low-stock')
  lowStock() {
    return this.service.lowStock();
  }

  @Get('rooms/:roomId')
  roomStock(@Param('roomId', ParseUUIDPipe) roomId: string) {
    return this.service.roomStock(roomId);
  }

  @Put('rooms/:roomId/items/:itemId')
  setStock(
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: SetStockDto,
  ) {
    return this.service.setStock(roomId, itemId, dto.quantity);
  }
}

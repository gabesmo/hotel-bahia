import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AppConfigService } from './app-config.service';
import type {
  Account,
  AvailabilityResult,
  LowStockAlert,
  OccupancyReport,
  RevenueReport,
  StatusReport,
  RoomStockLine,
  SupplyItem,
  SupplyItemInput,
  CalendarData,
  CatalogFilters,
  NewReservation,
  Reservation,
  ReservationStatus,
  Room,
  RoomInput,
  RoomStatus,
  RoomType,
  RoomTypeInput,
  VersionInfo,
} from './models';

function toParams(filters: object): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== null && value !== undefined && value !== '') params = params.set(key, String(value));
  }
  return params;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(AppConfigService);

  private url(path: string): string {
    return `${this.config.apiUrl}${path}`;
  }

  version(): Promise<VersionInfo> {
    return firstValueFrom(this.http.get<VersionInfo>(this.url('/version')));
  }

  // --- Tipos de habitación (RF-01 / RF-04)
  listRoomTypes(filters: CatalogFilters = {}): Promise<RoomType[]> {
    return firstValueFrom(this.http.get<RoomType[]>(this.url('/room-types'), { params: toParams(filters) }));
  }

  createRoomType(input: RoomTypeInput): Promise<RoomType> {
    return firstValueFrom(this.http.post<RoomType>(this.url('/room-types'), input));
  }

  updateRoomType(id: string, input: Partial<RoomTypeInput>): Promise<RoomType> {
    return firstValueFrom(this.http.patch<RoomType>(this.url(`/room-types/${id}`), input));
  }

  deleteRoomType(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(this.url(`/room-types/${id}`)));
  }

  // --- Habitaciones (RF-04)
  listRooms(filters: { status?: RoomStatus | ''; typeId?: string } = {}): Promise<Room[]> {
    return firstValueFrom(this.http.get<Room[]>(this.url('/rooms'), { params: toParams(filters) }));
  }

  createRoom(input: RoomInput): Promise<Room> {
    return firstValueFrom(this.http.post<Room>(this.url('/rooms'), input));
  }

  updateRoom(id: string, input: Partial<RoomInput>): Promise<Room> {
    return firstValueFrom(this.http.patch<Room>(this.url(`/rooms/${id}`), input));
  }

  setRoomStatus(id: string, status: RoomStatus): Promise<Room> {
    return firstValueFrom(this.http.patch<Room>(this.url(`/rooms/${id}/status`), { status }));
  }

  deleteRoom(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(this.url(`/rooms/${id}`)));
  }

  // --- Disponibilidad (RF-02)
  availability(checkIn: string, checkOut: string, guests?: number | null): Promise<AvailabilityResult> {
    const params = toParams({ checkIn, checkOut, guests });
    return firstValueFrom(this.http.get<AvailabilityResult>(this.url('/availability'), { params }));
  }

  freeRooms(checkIn: string, checkOut: string, roomTypeId?: string): Promise<Room[]> {
    const params = toParams({ checkIn, checkOut, roomTypeId });
    return firstValueFrom(this.http.get<Room[]>(this.url('/availability/rooms'), { params }));
  }

  calendar(month: string): Promise<CalendarData> {
    return firstValueFrom(this.http.get<CalendarData>(this.url('/availability/calendar'), { params: toParams({ month }) }));
  }

  // --- Reservas (RF-03)
  createReservation(input: NewReservation): Promise<Reservation> {
    return firstValueFrom(this.http.post<Reservation>(this.url('/reservations'), input));
  }

  myReservations(): Promise<Reservation[]> {
    return firstValueFrom(this.http.get<Reservation[]>(this.url('/reservations/mine')));
  }

  listReservations(filters: { status?: ReservationStatus | ''; code?: string; from?: string; to?: string } = {}): Promise<Reservation[]> {
    return firstValueFrom(this.http.get<Reservation[]>(this.url('/reservations'), { params: toParams(filters) }));
  }

  cancelReservation(id: string): Promise<Reservation> {
    return firstValueFrom(this.http.post<Reservation>(this.url(`/reservations/${id}/cancel`), {}));
  }

  advanceReservation(id: string, status: ReservationStatus): Promise<Reservation> {
    return firstValueFrom(this.http.patch<Reservation>(this.url(`/reservations/${id}/status`), { status }));
  }

  getReservation(id: string): Promise<Reservation> {
    return firstValueFrom(this.http.get<Reservation>(this.url(`/reservations/${id}`)));
  }

  // --- Recepción (RF-06)
  changeRoom(id: string, roomId: string, reason?: string): Promise<Reservation> {
    return firstValueFrom(this.http.post<Reservation>(this.url(`/reservations/${id}/room`), { roomId, reason: reason || undefined }));
  }

  addCharge(id: string, itemId: string, quantity: number): Promise<Account> {
    return firstValueFrom(this.http.post<Account>(this.url(`/reservations/${id}/charges`), { itemId, quantity }));
  }

  account(id: string): Promise<Account> {
    return firstValueFrom(this.http.get<Account>(this.url(`/reservations/${id}/account`)));
  }

  accountPdf(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(this.url(`/reservations/${id}/account/pdf`), { responseType: 'blob' }));
  }

  // --- Dotación (RF-05)
  supplyItems(): Promise<SupplyItem[]> {
    return firstValueFrom(this.http.get<SupplyItem[]>(this.url('/supplies/items')));
  }

  createSupplyItem(input: SupplyItemInput): Promise<SupplyItem> {
    return firstValueFrom(this.http.post<SupplyItem>(this.url('/supplies/items'), input));
  }

  updateSupplyItem(id: string, changes: Partial<SupplyItemInput>): Promise<SupplyItem> {
    return firstValueFrom(this.http.patch<SupplyItem>(this.url(`/supplies/items/${id}`), changes));
  }

  roomStock(roomId: string): Promise<RoomStockLine[]> {
    return firstValueFrom(this.http.get<RoomStockLine[]>(this.url(`/supplies/rooms/${roomId}`)));
  }

  setStock(roomId: string, itemId: string, quantity: number): Promise<RoomStockLine[]> {
    return firstValueFrom(this.http.put<RoomStockLine[]>(this.url(`/supplies/rooms/${roomId}/items/${itemId}`), { quantity }));
  }

  lowStock(): Promise<LowStockAlert[]> {
    return firstValueFrom(this.http.get<LowStockAlert[]>(this.url('/supplies/low-stock')));
  }

  // --- Panel administrativo (RF-07)
  occupancyReport(month: string): Promise<OccupancyReport> {
    return firstValueFrom(this.http.get<OccupancyReport>(this.url('/reports/occupancy'), { params: toParams({ month }) }));
  }

  revenueReport(year: number): Promise<RevenueReport> {
    return firstValueFrom(this.http.get<RevenueReport>(this.url('/reports/revenue'), { params: toParams({ year }) }));
  }

  statusReport(month: string): Promise<StatusReport> {
    return firstValueFrom(this.http.get<StatusReport>(this.url('/reports/reservations-by-status'), { params: toParams({ month }) }));
  }
}

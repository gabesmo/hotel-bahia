import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AppConfigService } from './app-config.service';
import type {
  CatalogFilters,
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
}

import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import {
  ROOM_STATUS_LABEL,
  apiErrorMessage,
  type Room,
  type RoomStatus,
  type RoomType,
  type RoomTypeInput,
} from '../../core/models';

const splitList = (value: string) =>
  value
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);

@Component({
  selector: 'app-inventory',
  imports: [ReactiveFormsModule, FormsModule, CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Inventario de habitaciones</h1>

    @if (message(); as msg) {
      <p [class]="msg.kind === 'error' ? 'error' : 'success'" role="status">{{ msg.text }}</p>
    }

    <!-- ===== Habitaciones ===== -->
    <section class="card">
      <header class="section-header">
        <h2>Habitaciones ({{ filteredRooms().length }})</h2>
        <label class="inline">
          Estado
          <select [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event)" name="statusFilter">
            <option value="">Todos</option>
            @for (s of statuses; track s) {
              <option [value]="s">{{ statusLabel[s] }}</option>
            }
          </select>
        </label>
      </header>

      @if (auth.isAdmin()) {
        <form class="row-form" [formGroup]="roomForm" (ngSubmit)="createRoom()" aria-label="Nueva habitación">
          <input formControlName="number" placeholder="Número (ej. 101)" aria-label="Número" />
          <input type="number" formControlName="floor" placeholder="Piso" aria-label="Piso" min="0" />
          <select formControlName="typeId" aria-label="Tipo">
            <option value="" disabled>Tipo…</option>
            @for (t of types(); track t.id) {
              <option [value]="t.id">{{ t.name }}</option>
            }
          </select>
          <button class="btn btn--primary" type="submit" [disabled]="roomForm.invalid || busy()">Agregar</button>
        </form>
      }

      <table class="table">
        <thead>
          <tr><th>Número</th><th>Piso</th><th>Tipo</th><th>Estado</th>@if (auth.isAdmin()) {<th></th>}</tr>
        </thead>
        <tbody>
          @for (room of filteredRooms(); track room.id) {
            <tr>
              <td>{{ room.number }}</td>
              <td>{{ room.floor }}</td>
              <td>{{ room.type?.name }}</td>
              <td>
                <select
                  [class]="'status status--' + room.status.toLowerCase()"
                  [ngModel]="room.status"
                  (ngModelChange)="changeStatus(room, $event)"
                  [attr.aria-label]="'Estado de la habitación ' + room.number"
                  [disabled]="busy()"
                >
                  @for (s of statuses; track s) {
                    <option [value]="s">{{ statusLabel[s] }}</option>
                  }
                </select>
              </td>
              @if (auth.isAdmin()) {
                <td><button class="btn btn--danger btn--sm" (click)="deleteRoom(room)" [disabled]="busy()">Eliminar</button></td>
              }
            </tr>
          } @empty {
            <tr><td colspan="5" class="muted">No hay habitaciones.</td></tr>
          }
        </tbody>
      </table>
    </section>

    <!-- ===== Tipos ===== -->
    <section class="card">
      <h2>Tipos de habitación</h2>
      <table class="table">
        <thead>
          <tr><th>Nombre</th><th>Capacidad</th><th>Tarifa</th><th>Amenidades</th>@if (auth.isAdmin()) {<th></th>}</tr>
        </thead>
        <tbody>
          @for (t of types(); track t.id) {
            <tr>
              <td>{{ t.name }}</td>
              <td>{{ t.capacity }}</td>
              <td>{{ t.pricePerNight | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td>
              <td>{{ t.amenities.join(', ') }}</td>
              @if (auth.isAdmin()) {
                <td class="actions">
                  <button class="btn btn--sm" (click)="editType(t)" [disabled]="busy()">Editar</button>
                  <button class="btn btn--danger btn--sm" (click)="deleteType(t)" [disabled]="busy()">Eliminar</button>
                </td>
              }
            </tr>
          }
        </tbody>
      </table>

      @if (auth.isAdmin()) {
        <form class="type-form" [formGroup]="typeForm" (ngSubmit)="saveType()" aria-label="Tipo de habitación">
          <h3>{{ editingTypeId() ? 'Editar tipo' : 'Nuevo tipo' }}</h3>
          <label>Nombre <input formControlName="name" /></label>
          <label>Capacidad <input type="number" min="1" formControlName="capacity" /></label>
          <label>Tarifa por noche (COP) <input type="number" min="0" step="10000" formControlName="pricePerNight" /></label>
          <label class="span-2">Descripción <textarea rows="2" formControlName="description"></textarea></label>
          <label class="span-2">Amenidades (separadas por coma) <input formControlName="amenities" /></label>
          <label class="span-2">URLs de imágenes (una por línea) <textarea rows="2" formControlName="images"></textarea></label>
          <div class="span-2 actions">
            <button class="btn btn--primary" type="submit" [disabled]="typeForm.invalid || busy()">
              {{ editingTypeId() ? 'Guardar cambios' : 'Crear tipo' }}
            </button>
            @if (editingTypeId()) {
              <button class="btn" type="button" (click)="cancelEdit()">Cancelar</button>
            }
          </div>
        </form>
      }
    </section>
  `,
})
export class Inventory implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  protected readonly auth = inject(AuthService);

  readonly statuses = Object.keys(ROOM_STATUS_LABEL) as RoomStatus[];
  readonly statusLabel = ROOM_STATUS_LABEL;

  readonly rooms = signal<Room[]>([]);
  readonly types = signal<RoomType[]>([]);
  readonly statusFilter = signal<RoomStatus | ''>('');
  readonly busy = signal(false);
  readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);
  readonly editingTypeId = signal<string | null>(null);

  readonly filteredRooms = computed(() => {
    const status = this.statusFilter();
    return status ? this.rooms().filter((r) => r.status === status) : this.rooms();
  });

  readonly roomForm = this.fb.nonNullable.group({
    number: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9-]{1,10}$/)]],
    floor: [1, [Validators.required, Validators.min(0)]],
    typeId: ['', Validators.required],
  });

  readonly typeForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    capacity: [2, [Validators.required, Validators.min(1)]],
    pricePerNight: [0, [Validators.required, Validators.min(0)]],
    description: [''],
    amenities: [''],
    images: [''],
  });

  ngOnInit(): void {
    void this.reload();
  }

  async reload(): Promise<void> {
    await this.run(async () => {
      const [rooms, types] = await Promise.all([this.api.listRooms(), this.api.listRoomTypes()]);
      this.rooms.set(rooms);
      this.types.set(types);
    });
  }

  async createRoom(): Promise<void> {
    const ok = await this.run(() => this.api.createRoom(this.roomForm.getRawValue()), 'Habitación creada');
    if (ok) {
      this.roomForm.reset();
      await this.reload();
    }
  }

  async changeStatus(room: Room, status: RoomStatus): Promise<void> {
    const ok = await this.run(async () => {
      const updated = await this.api.setRoomStatus(room.id, status);
      this.rooms.update((list) => list.map((r) => (r.id === room.id ? updated : r)));
    }, `Habitación ${room.number}: ${ROOM_STATUS_LABEL[status]}`);
    // Si falla, se recarga para que el selector muestre el estado real.
    if (!ok) await this.reload();
  }

  async deleteRoom(room: Room): Promise<void> {
    if (!confirm(`¿Eliminar la habitación ${room.number}?`)) return;
    if (await this.run(() => this.api.deleteRoom(room.id), 'Habitación eliminada')) await this.reload();
  }

  editType(type: RoomType): void {
    this.editingTypeId.set(type.id);
    this.typeForm.setValue({
      name: type.name,
      capacity: type.capacity,
      pricePerNight: type.pricePerNight,
      description: type.description,
      amenities: type.amenities.join(', '),
      images: type.images.join('\n'),
    });
  }

  cancelEdit(): void {
    this.editingTypeId.set(null);
    this.typeForm.reset();
  }

  async saveType(): Promise<void> {
    const raw = this.typeForm.getRawValue();
    const input: RoomTypeInput = {
      ...raw,
      name: raw.name.trim(),
      amenities: splitList(raw.amenities),
      images: splitList(raw.images),
    };
    const id = this.editingTypeId();
    const ok = await this.run(
      () => (id ? this.api.updateRoomType(id, input) : this.api.createRoomType(input)),
      id ? 'Tipo actualizado' : 'Tipo creado',
    );
    if (ok) {
      this.cancelEdit();
      await this.reload();
    }
  }

  async deleteType(type: RoomType): Promise<void> {
    if (!confirm(`¿Eliminar el tipo ${type.name}?`)) return;
    if (await this.run(() => this.api.deleteRoomType(type.id), 'Tipo eliminado')) await this.reload();
  }

  /** Ejecuta una acción mostrando el resultado; devuelve true si salió bien. */
  private async run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    this.busy.set(true);
    try {
      await action();
      this.message.set(success ? { kind: 'ok', text: success } : null);
      return true;
    } catch (error) {
      this.message.set({ kind: 'error', text: apiErrorMessage(error) });
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}

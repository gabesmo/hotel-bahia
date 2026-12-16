import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import {
  CANCELLABLE_STATUSES,
  NEXT_RESERVATION_STEP,
  RESERVATION_STATUS_LABEL,
  ROOM_STATUS_LABEL,
  addDays,
  apiErrorMessage,
  hotelToday,
  type CalendarData,
  type CalendarReservation,
  type Reservation,
  type ReservationStatus,
  type Room,
} from '../../core/models';

export interface CalendarRow {
  room: Room;
  cells: { date: string; reservation: CalendarReservation | null; starts: boolean }[];
}

/** Arma la grilla habitación × día: cada noche ocupada apunta a su reserva. */
export function buildCalendar(data: CalendarData): { days: string[]; rows: CalendarRow[]; occupancy: number[] } {
  const days: string[] = [];
  for (let d = data.from; d <= data.to; d = addDays(d, 1)) days.push(d);
  const rows = data.rooms.map((room) => ({
    room,
    cells: days.map((date) => {
      const reservation = data.reservations.find((r) => r.roomId === room.id && r.checkIn <= date && date < r.checkOut) ?? null;
      return { date, reservation, starts: !!reservation && (reservation.checkIn === date || date === data.from) };
    }),
  }));
  const occupancy = days.map((_, i) => rows.filter((row) => row.cells[i].reservation).length);
  return { days, rows, occupancy };
}

/** RF-02 y RF-03 para recepción: calendario mensual de ocupación, reservas y habitaciones libres. */
@Component({
  selector: 'app-reception',
  imports: [FormsModule, DatePipe, CurrencyPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Recepción</h1>

    @if (message(); as msg) {
      <p [class]="(msg.kind === 'error' ? 'error' : 'success') + ' flash'" role="status">{{ msg.text }}</p>
    }

    @if (lowStock() > 0) {
      <p class="card notice" role="note">
        Hay {{ lowStock() }} {{ lowStock() === 1 ? 'producto' : 'productos' }} con existencias bajas en las habitaciones.
        <a routerLink="/dotacion">Ir a Dotación</a>
      </p>
    }

    <!-- ===== Calendario mensual de ocupación (RF-02) ===== -->
    <section class="card">
      <header class="section-header">
        <h2>Ocupación de {{ month() + '-01' | date: 'MMMM y' : 'UTC' }}</h2>
        <div class="actions">
          <button type="button" class="btn btn--sm" (click)="shiftMonth(-1)" aria-label="Mes anterior">←</button>
          <input type="month" [ngModel]="month()" (ngModelChange)="setMonth($event)" name="month" aria-label="Mes" />
          <button type="button" class="btn btn--sm" (click)="shiftMonth(1)" aria-label="Mes siguiente">→</button>
        </div>
      </header>
      @if (calendar(); as cal) {
        <div class="calendar" role="region" aria-label="Calendario de ocupación" tabindex="0">
          <table class="calendar__table">
            <thead>
              <tr>
                <th scope="col">Hab.</th>
                @for (day of cal.days; track day) {
                  <th scope="col" [class.today]="day === today">{{ day.slice(8) }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of cal.rows; track row.room.id) {
                <tr>
                  <th scope="row" [title]="row.room.type?.name + ' · ' + roomStatus[row.room.status]">
                    {{ row.room.number }}
                    @if (row.room.status === 'MAINTENANCE') {<small class="muted"> mant.</small>}
                  </th>
                  @for (cell of row.cells; track cell.date) {
                    <td
                      [class]="cell.reservation ? 'cal-cell pill--' + cell.reservation.status.toLowerCase() : 'cal-cell'"
                      [class.today]="cell.date === today"
                      [title]="cell.reservation ? cell.reservation.code + ' · ' + cell.reservation.guestName + ' · ' + statusLabel[cell.reservation.status] : ''"
                    >
                      @if (cell.starts) {<span class="cal-code">{{ cell.reservation!.code.slice(3) }}</span>}
                    </td>
                  }
                </tr>
              }
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Ocupadas</th>
                @for (n of cal.occupancy; track $index) {
                  <td class="cal-total">{{ n }}</td>
                }
              </tr>
            </tfoot>
          </table>
        </div>
        <p class="legend muted">
          @for (s of legend; track s) {
            <span><i [class]="'swatch pill--' + s.toLowerCase()"></i>{{ statusLabel[s] }}</span>
          }
        </p>
      } @else {
        <p class="muted">Cargando calendario…</p>
      }
    </section>

    <!-- ===== Reservas (RF-03) ===== -->
    <section class="card">
      <header class="section-header">
        <h2>Reservas ({{ reservations().length }})</h2>
        <div class="actions">
          <label class="inline">
            Estado
            <select [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event); loadReservations()" name="status">
              <option value="">Todas</option>
              @for (s of statuses; track s) {
                <option [value]="s">{{ statusLabel[s] }}</option>
              }
            </select>
          </label>
          <input [ngModel]="codeFilter()" (ngModelChange)="codeFilter.set($event)" (keyup.enter)="loadReservations()" name="code" placeholder="Código HB-…" aria-label="Buscar por código" />
          <button type="button" class="btn btn--sm" (click)="loadReservations()">Buscar</button>
        </div>
      </header>
      <table class="table">
        <thead>
          <tr><th>Código</th><th>Huésped</th><th>Hab.</th><th>Fechas</th><th>Total</th><th>Estado</th><th></th></tr>
        </thead>
        <tbody>
          @for (r of reservations(); track r.id) {
            <tr>
              <td class="code">{{ r.code }}</td>
              <td>{{ r.guest?.name }}<br /><small class="muted">{{ r.guest?.email }}</small></td>
              <td>{{ r.room?.number }}<br /><small class="muted">{{ r.room?.type?.name }}</small></td>
              <td>{{ r.checkIn | date: 'dd/MM/yy' : 'UTC' }} → {{ r.checkOut | date: 'dd/MM/yy' : 'UTC' }}</td>
              <td>
                {{ r.totalAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}
                @if (r.cancellationFee > 0) {<br /><small class="muted">cargo {{ r.cancellationFee | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</small>}
              </td>
              <td><span [class]="'pill pill--' + r.status.toLowerCase()">{{ statusLabel[r.status] }}</span></td>
              <td>
                <div class="actions">
                  <a class="btn btn--sm" [routerLink]="['/recepcion/reservas', r.id]">Cuenta</a>
                  @if (nextStep[r.status]; as step) {
                    <button type="button" class="btn btn--sm" (click)="advance(r, step.status)" [disabled]="busy()">{{ step.label }}</button>
                  }
                  @if (cancellable.includes(r.status)) {
                    <button type="button" class="btn btn--danger btn--sm" (click)="cancel(r)" [disabled]="busy()">Cancelar</button>
                  }
                </div>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="muted">No hay reservas.</td></tr>
          }
        </tbody>
      </table>
    </section>

    <!-- ===== Habitaciones libres por rango (RF-02) ===== -->
    <section class="card">
      <h2>Habitaciones libres</h2>
      <form class="range-form" (ngSubmit)="searchFree()" aria-label="Buscar habitaciones libres">
        <input type="date" [ngModel]="freeFrom()" (ngModelChange)="freeFrom.set($event)" name="freeFrom" [min]="today" aria-label="Llegada" />
        <input type="date" [ngModel]="freeTo()" (ngModelChange)="freeTo.set($event)" name="freeTo" [min]="freeFrom()" aria-label="Salida" />
        <button type="submit" class="btn btn--primary" [disabled]="busy()">Buscar</button>
      </form>
      @if (freeRooms(); as rooms) {
        @if (rooms.length === 0) {
          <p class="muted">No hay habitaciones libres en esas fechas.</p>
        } @else {
          <ul class="chips" aria-label="Habitaciones libres">
            @for (room of rooms; track room.id) {
              <li class="chip">{{ room.number }} · {{ room.type?.name }}</li>
            }
          </ul>
        }
      }
    </section>
  `,
})
export class Reception implements OnInit {
  private readonly api = inject(ApiService);

  readonly today = hotelToday();
  readonly statusLabel = RESERVATION_STATUS_LABEL;
  readonly roomStatus = ROOM_STATUS_LABEL;
  readonly nextStep = NEXT_RESERVATION_STEP;
  readonly cancellable = CANCELLABLE_STATUSES;
  readonly statuses = Object.keys(RESERVATION_STATUS_LABEL) as ReservationStatus[];
  readonly legend: ReservationStatus[] = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'];

  readonly month = signal(this.today.slice(0, 7));
  readonly calendarData = signal<CalendarData | null>(null);
  readonly calendar = computed(() => {
    const data = this.calendarData();
    return data ? buildCalendar(data) : null;
  });

  readonly reservations = signal<Reservation[]>([]);
  readonly statusFilter = signal<ReservationStatus | ''>('');
  readonly codeFilter = signal('');

  readonly freeFrom = signal(this.today);
  readonly freeTo = signal(addDays(this.today, 1));
  readonly freeRooms = signal<Room[] | null>(null);

  readonly lowStock = signal(0);
  readonly busy = signal(false);
  readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  ngOnInit(): void {
    void this.loadCalendar();
    void this.loadReservations();
    void this.loadLowStock();
  }

  /** Aviso de existencias bajas (RF-05); si falla no estorba el resto de la pantalla. */
  async loadLowStock(): Promise<void> {
    try {
      this.lowStock.set((await this.api.lowStock()).length);
    } catch {
      this.lowStock.set(0);
    }
  }

  setMonth(value: string): void {
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    this.month.set(value);
    void this.loadCalendar();
  }

  shiftMonth(delta: number): void {
    const [y, m] = this.month().split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    this.setMonth(d.toISOString().slice(0, 7));
  }

  async loadCalendar(): Promise<void> {
    await this.run(async () => this.calendarData.set(await this.api.calendar(this.month())));
  }

  async loadReservations(): Promise<void> {
    await this.run(async () =>
      this.reservations.set(await this.api.listReservations({ status: this.statusFilter(), code: this.codeFilter().trim() })),
    );
  }

  async searchFree(): Promise<void> {
    await this.run(async () => this.freeRooms.set(await this.api.freeRooms(this.freeFrom(), this.freeTo())));
  }

  async advance(r: Reservation, status: ReservationStatus): Promise<void> {
    const ok = await this.run(() => this.api.advanceReservation(r.id, status), `${r.code}: ${RESERVATION_STATUS_LABEL[status]}`);
    if (ok) await this.refresh();
  }

  async cancel(r: Reservation): Promise<void> {
    if (!confirm(`¿Cancelar la reserva ${r.code} de ${r.guest?.name ?? 'el huésped'}?`)) return;
    const ok = await this.run(() => this.api.cancelReservation(r.id), `Reserva ${r.code} cancelada`);
    if (ok) await this.refresh();
  }

  private async refresh(): Promise<void> {
    await Promise.all([this.loadCalendar(), this.loadReservations()]);
  }

  /** Ejecuta una acción mostrando el resultado; devuelve true si salió bien. */
  private async run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    this.busy.set(true);
    try {
      await action();
      if (success) this.message.set({ kind: 'ok', text: success });
      return true;
    } catch (error) {
      this.message.set({ kind: 'error', text: apiErrorMessage(error) });
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}

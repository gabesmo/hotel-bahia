import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { saveBlob } from '../../core/download';
import {
  NEXT_RESERVATION_STEP,
  RESERVATION_STATUS_LABEL,
  apiErrorMessage,
  type Account,
  type ReservationStatus,
  type Room,
  type RoomStockLine,
} from '../../core/models';

const MOVABLE: ReservationStatus[] = ['PENDING', 'CONFIRMED', 'CHECKED_IN'];

/** RF-06 y RF-05 para recepción: detalle de una estadía, su cuenta, consumos y cambio de habitación. */
@Component({
  selector: 'app-stay',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p><a routerLink="/recepcion">← Volver a recepción</a></p>

    @if (message(); as msg) {
      <p [class]="(msg.kind === 'error' ? 'error' : 'success') + ' flash'" role="status">{{ msg.text }}</p>
    }

    @if (account(); as a) {
      @let r = a.reservation;
      <header class="section-header">
        <div>
          <h1><span class="code">{{ r.code }}</span> · Habitación {{ r.room?.number }}</h1>
          <p class="muted">
            {{ r.guest?.name }} ({{ r.guest?.email }}) · {{ r.room?.type?.name }} ·
            {{ r.checkIn | date: 'mediumDate' : 'UTC' }} → {{ r.checkOut | date: 'mediumDate' : 'UTC' }} ·
            {{ r.guests }} {{ r.guests === 1 ? 'huésped' : 'huéspedes' }}
          </p>
        </div>
        <div class="actions">
          <span [class]="'pill pill--' + r.status.toLowerCase()">{{ statusLabel[r.status] }}</span>
          @if (nextStep[r.status]; as step) {
            <button type="button" class="btn btn--primary btn--sm" (click)="advance(step.status)" [disabled]="busy()">{{ step.label }}</button>
          }
        </div>
      </header>

      <section class="card" aria-label="Cuenta">
        <header class="section-header">
          <h2>Cuenta</h2>
          <button type="button" class="btn btn--sm" (click)="downloadPdf()" [disabled]="busy()">Descargar PDF</button>
        </header>
        <table class="table">
          <thead><tr><th>Concepto</th><th class="num">Cant.</th><th class="num">Valor unit.</th><th class="num">Total</th></tr></thead>
          <tbody>
            @for (line of a.lines; track $index) {
              <tr>
                <td>{{ line.description }}</td>
                <td class="num">{{ line.quantity }}</td>
                <td class="num">{{ line.unitPrice | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td>
                <td class="num">{{ line.amount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td>
              </tr>
            }
          </tbody>
          <tfoot>
            <tr><th colspan="3" class="num">Hospedaje</th><td class="num">{{ a.lodgingAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td></tr>
            <tr><th colspan="3" class="num">Consumos</th><td class="num">{{ a.chargesAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td></tr>
            <tr class="total"><th colspan="3" class="num">Total</th><td class="num" data-testid="total">{{ a.total | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td></tr>
          </tfoot>
        </table>
        @if (a.roomChanges.length) {
          <h3>Cambios de habitación</h3>
          <ul class="muted">
            @for (c of a.roomChanges; track c.changedAt) {
              <li>{{ c.changedAt | date: 'short' }}: {{ c.fromRoom }} → {{ c.toRoom }}@if (c.reason) { ({{ c.reason }})}</li>
            }
          </ul>
        }
      </section>

      @if (r.status === 'CHECKED_IN') {
        <section class="card" aria-label="Consumos del minibar">
          <h2>Minibar de la habitación {{ r.room?.number }}</h2>
          <form class="range-form" (ngSubmit)="addCharge()">
            <select [ngModel]="itemId()" (ngModelChange)="itemId.set($event)" name="item" aria-label="Producto" required>
              <option value="">Producto…</option>
              @for (s of minibar(); track s.itemId) {
                <option [value]="s.itemId" [disabled]="s.quantity === 0">
                  {{ s.name }} · {{ s.unitPrice | currency: 'COP' : 'symbol-narrow' : '1.0-0' }} · quedan {{ s.quantity }}
                </option>
              }
            </select>
            <input type="number" min="1" max="50" [ngModel]="quantity()" (ngModelChange)="quantity.set($event)" name="quantity" aria-label="Cantidad" />
            <button type="submit" class="btn btn--primary" [disabled]="busy() || !itemId() || quantity() < 1">Cargar a la cuenta</button>
          </form>
        </section>
      }

      @if (movable()) {
        <section class="card" aria-label="Cambio de habitación">
          <h2>Cambiar de habitación</h2>
          <p class="muted">
            Se conserva el precio pactado.
            @if (r.status === 'CHECKED_IN') { La habitación actual quedará en limpieza. }
          </p>
          <form class="range-form" (ngSubmit)="changeRoom()">
            <select [ngModel]="targetRoom()" (ngModelChange)="targetRoom.set($event)" name="room" aria-label="Habitación nueva" required>
              <option value="">Habitación libre…</option>
              @for (room of freeRooms(); track room.id) {
                <option [value]="room.id">{{ room.number }} · {{ room.type?.name }} (hasta {{ room.type?.capacity }})</option>
              }
            </select>
            <input [ngModel]="reason()" (ngModelChange)="reason.set($event)" name="reason" maxlength="200" placeholder="Motivo (opcional)" aria-label="Motivo" />
            <button type="submit" class="btn" [disabled]="busy() || !targetRoom()">Cambiar</button>
          </form>
        </section>
      }
    } @else if (!message()) {
      <p class="muted">Cargando…</p>
    }
  `,
})
export class Stay implements OnInit {
  private readonly api = inject(ApiService);

  /** Parámetro de la ruta /recepcion/reservas/:id */
  readonly id = input.required<string>();

  readonly statusLabel = RESERVATION_STATUS_LABEL;
  readonly nextStep = NEXT_RESERVATION_STEP;
  readonly account = signal<Account | null>(null);
  readonly stock = signal<RoomStockLine[]>([]);
  readonly rooms = signal<Room[]>([]);
  readonly busy = signal(false);
  readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  readonly itemId = signal('');
  readonly quantity = signal(1);
  readonly targetRoom = signal('');
  readonly reason = signal('');

  readonly minibar = computed(() => this.stock().filter((s) => s.kind === 'MINIBAR'));
  readonly movable = computed(() => {
    const status = this.account()?.reservation.status;
    return !!status && MOVABLE.includes(status);
  });
  /**
   * Habitaciones libres para las fechas de la estadía, sin la actual y con capacidad suficiente.
   * Con el huésped ya alojado, además, la habitación debe estar disponible ahora mismo.
   */
  readonly freeRooms = computed(() => {
    const r = this.account()?.reservation;
    if (!r) return [];
    return this.rooms().filter(
      (room) =>
        room.id !== r.roomId &&
        (room.type?.capacity ?? 0) >= r.guests &&
        (r.status !== 'CHECKED_IN' || room.status === 'AVAILABLE'),
    );
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    await this.run(async () => {
      const account = await this.api.account(this.id());
      this.account.set(account);
      const r = account.reservation;
      const [stock, rooms] = await Promise.all([
        r.status === 'CHECKED_IN' ? this.api.roomStock(r.roomId) : [],
        MOVABLE.includes(r.status) ? this.api.freeRooms(r.checkIn, r.checkOut) : [],
      ]);
      this.stock.set(stock);
      this.rooms.set(rooms);
    });
  }

  async addCharge(): Promise<void> {
    const item = this.minibar().find((s) => s.itemId === this.itemId());
    const ok = await this.run(async () => {
      this.account.set(await this.api.addCharge(this.id(), this.itemId(), Number(this.quantity())));
      this.stock.set(await this.api.roomStock(this.account()!.reservation.roomId));
    }, `Se cargó ${this.quantity()} × ${item?.name ?? 'producto'} a la cuenta`);
    if (ok) {
      this.itemId.set('');
      this.quantity.set(1);
    }
  }

  async changeRoom(): Promise<void> {
    const room = this.rooms().find((x) => x.id === this.targetRoom());
    const ok = await this.run(() => this.api.changeRoom(this.id(), this.targetRoom(), this.reason().trim()), `Reserva movida a la habitación ${room?.number}`);
    if (ok) {
      this.targetRoom.set('');
      this.reason.set('');
      await this.reload();
    }
  }

  async advance(status: ReservationStatus): Promise<void> {
    const ok = await this.run(() => this.api.advanceReservation(this.id(), status), `Reserva ${RESERVATION_STATUS_LABEL[status].toLowerCase()}`);
    if (ok) await this.reload();
  }

  async downloadPdf(): Promise<void> {
    await this.run(async () => saveBlob(await this.api.accountPdf(this.id()), `cuenta-${this.account()?.reservation.code}.pdf`));
  }

  /** Recarga sin borrar el mensaje de la acción anterior. */
  private async reload(): Promise<void> {
    const message = this.message();
    await this.load();
    if (this.message()?.kind !== 'error') this.message.set(message);
  }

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

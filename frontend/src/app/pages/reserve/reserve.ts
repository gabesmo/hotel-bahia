import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, numberAttribute, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { RESERVATION_STATUS_LABEL, apiErrorMessage, type Reservation, type TypeAvailability } from '../../core/models';

/** RF-03: confirma la reserva de un tipo de habitación para las fechas elegidas en el catálogo. */
@Component({
  selector: 'app-reserve',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Reservar</h1>

    @if (created(); as r) {
      <section class="card summary" role="status">
        <h2>¡Reserva registrada!</h2>
        <p>Tu código de reserva es <strong class="code">{{ r.code }}</strong>. Guárdalo para tu llegada.</p>
        <dl class="summary__list">
          <dt>Habitación</dt><dd>{{ r.room?.number }} · {{ r.room?.type?.name }}</dd>
          <dt>Fechas</dt><dd>{{ r.checkIn | date: 'longDate' : 'UTC' }} → {{ r.checkOut | date: 'longDate' : 'UTC' }}</dd>
          <dt>Total</dt><dd>{{ r.totalAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</dd>
          <dt>Estado</dt><dd>{{ statusLabel[r.status] }}</dd>
        </dl>
        <p class="muted">Cancelación sin cargo hasta el {{ r.freeCancellationUntil | date: "d 'de' MMMM, h:mm a" }}</p>
        <div class="actions">
          <a class="btn btn--primary" routerLink="/mis-reservas">Ver mis reservas</a>
          <a class="btn" routerLink="/">Volver al catálogo</a>
        </div>
      </section>
    } @else if (loading()) {
      <p class="muted">Consultando disponibilidad…</p>
    } @else if (option(); as o) {
      <section class="card summary">
        <h2>{{ o.name }}</h2>
        <dl class="summary__list">
          <dt>Llegada</dt><dd>{{ checkIn() | date: 'fullDate' : 'UTC' }}</dd>
          <dt>Salida</dt><dd>{{ checkOut() | date: 'fullDate' : 'UTC' }}</dd>
          <dt>Noches</dt><dd>{{ o.quote.nights }}</dd>
          <dt>Tarifa</dt><dd>{{ o.quote.baseAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</dd>
          @if (o.quote.surchargeAmount > 0) {
            <dt>Temporada alta</dt>
            <dd>+ {{ o.quote.surchargeAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }} ({{ o.quote.highSeasonNights }} {{ o.quote.highSeasonNights === 1 ? 'noche' : 'noches' }})</dd>
          }
          <dt>Total</dt><dd><strong>{{ o.quote.totalAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong></dd>
        </dl>

        <label class="inline">
          Huéspedes
          <input type="number" min="1" [max]="o.capacity" [ngModel]="guestCount()" (ngModelChange)="guestCount.set($event)" name="guests" />
          <span class="muted">máximo {{ o.capacity }}</span>
        </label>

        <p class="muted">Puedes cancelar sin cargo hasta 48 horas antes de la llegada (15:00). Después se cobra la primera noche.</p>

        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
        <div class="actions">
          <button type="button" class="btn btn--primary" (click)="confirm()" [disabled]="busy() || !guestsValid() || o.availableRooms === 0">
            Confirmar reserva
          </button>
          <a class="btn" routerLink="/">Cambiar búsqueda</a>
        </div>
        @if (o.availableRooms === 0) {
          <p class="error">Ya no quedan habitaciones de este tipo en esas fechas.</p>
        }
      </section>
    } @else {
      <p class="error" role="alert">{{ error() ?? 'No encontramos esa opción.' }}</p>
      <a class="btn" routerLink="/">Volver al catálogo</a>
    }
  `,
})
export class Reserve implements OnInit {
  private readonly api = inject(ApiService);

  // Parámetros de la URL (/reservar?type=…&checkIn=…&checkOut=…&guests=…).
  readonly type = input<string>('');
  readonly checkIn = input<string>('');
  readonly checkOut = input<string>('');
  readonly guests = input(1, { transform: (v: unknown) => numberAttribute(v, 1) });

  readonly statusLabel = RESERVATION_STATUS_LABEL;
  readonly option = signal<TypeAvailability | null>(null);
  readonly created = signal<Reservation | null>(null);
  readonly guestCount = signal(1);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly guestsValid = computed(() => {
    const n = Number(this.guestCount());
    const max = this.option()?.capacity ?? 0;
    return Number.isInteger(n) && n >= 1 && n <= max;
  });

  async ngOnInit(): Promise<void> {
    this.guestCount.set(this.guests());
    if (!this.type() || !this.checkIn() || !this.checkOut()) {
      this.error.set('Elige un tipo de habitación y las fechas en el catálogo.');
      this.loading.set(false);
      return;
    }
    try {
      const result = await this.api.availability(this.checkIn(), this.checkOut());
      this.option.set(result.types.find((t) => t.id === this.type()) ?? null);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo consultar la disponibilidad'));
    } finally {
      this.loading.set(false);
    }
  }

  async confirm(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.created.set(
        await this.api.createReservation({
          roomTypeId: this.type(),
          checkIn: this.checkIn(),
          checkOut: this.checkOut(),
          guests: Number(this.guestCount()),
        }),
      );
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo crear la reserva'));
    } finally {
      this.busy.set(false);
    }
  }
}

import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { saveBlob } from '../../core/download';
import { CANCELLABLE_STATUSES, RESERVATION_STATUS_LABEL, apiErrorMessage, type Reservation } from '../../core/models';

/** RF-03: el huésped consulta sus reservas y las cancela (sin cargo hasta 48 h antes). */
@Component({
  selector: 'app-my-reservations',
  imports: [CurrencyPipe, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Mis reservas</h1>

    @if (message(); as msg) {
      <p [class]="(msg.kind === 'error' ? 'error' : 'success') + ' flash'" role="status">{{ msg.text }}</p>
    }

    @if (loading()) {
      <p class="muted">Cargando…</p>
    } @else if (reservations().length === 0) {
      <p class="muted">Aún no tienes reservas. <a routerLink="/">Busca una habitación</a>.</p>
    } @else {
      <ul class="reservation-list" aria-label="Reservas">
        @for (r of reservations(); track r.id) {
          <li class="card reservation">
            <header class="reservation__header">
              <h2>{{ r.room?.type?.name }} · Habitación {{ r.room?.number }}</h2>
              <span [class]="'pill pill--' + r.status.toLowerCase()">{{ statusLabel[r.status] }}</span>
            </header>
            <p>
              <strong class="code">{{ r.code }}</strong> ·
              {{ r.checkIn | date: 'mediumDate' : 'UTC' }} → {{ r.checkOut | date: 'mediumDate' : 'UTC' }}
              · {{ r.nights }} {{ r.nights === 1 ? 'noche' : 'noches' }} · {{ r.guests }} {{ r.guests === 1 ? 'huésped' : 'huéspedes' }}
            </p>
            <p>
              Total {{ r.totalAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}
              @if (r.surchargeAmount > 0) {
                <small class="muted">(incluye {{ r.surchargeAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }} de temporada alta)</small>
              }
            </p>
            <div class="reservation__actions">
              <button type="button" class="btn btn--sm" (click)="downloadAccount(r)" [disabled]="busy()">Descargar cuenta (PDF)</button>
            </div>
            @if (r.status === 'CANCELLED') {
              <p class="muted">
                Cancelada el {{ r.cancelledAt | date: 'medium' }} ·
                {{ r.cancellationFee > 0 ? 'cargo de ' + (r.cancellationFee | currency: 'COP' : 'symbol-narrow' : '1.0-0') : 'sin cargo' }}
              </p>
            } @else if (canCancel(r)) {
              <div class="reservation__actions">
                <button type="button" class="btn btn--danger btn--sm" (click)="cancel(r)" [disabled]="busy()">Cancelar reserva</button>
                <span class="muted">
                  @if (isFree(r)) {
                    Sin cargo hasta el {{ r.freeCancellationUntil | date: "d 'de' MMMM, h:mm a" }}
                  } @else {
                    Si cancelas ahora se cobra la primera noche
                  }
                </span>
              </div>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class MyReservations implements OnInit {
  private readonly api = inject(ApiService);

  readonly statusLabel = RESERVATION_STATUS_LABEL;
  readonly reservations = signal<Reservation[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      this.reservations.set(await this.api.myReservations());
    } catch (error) {
      this.message.set({ kind: 'error', text: apiErrorMessage(error, 'No se pudieron cargar tus reservas') });
    } finally {
      this.loading.set(false);
    }
  }

  canCancel(r: Reservation): boolean {
    return CANCELLABLE_STATUSES.includes(r.status);
  }

  isFree(r: Reservation, now = Date.now()): boolean {
    return now <= Date.parse(r.freeCancellationUntil);
  }

  async downloadAccount(r: Reservation): Promise<void> {
    this.busy.set(true);
    try {
      saveBlob(await this.api.accountPdf(r.id), `cuenta-${r.code}.pdf`);
    } catch (error) {
      this.message.set({ kind: 'error', text: apiErrorMessage(error, 'No se pudo descargar la cuenta') });
    } finally {
      this.busy.set(false);
    }
  }

  async cancel(r: Reservation): Promise<void> {
    const warning = this.isFree(r) ? 'No tiene cargo.' : 'Se cobrará la primera noche.';
    if (!confirm(`¿Cancelar la reserva ${r.code}? ${warning}`)) return;
    this.busy.set(true);
    try {
      const updated = await this.api.cancelReservation(r.id);
      this.reservations.update((list) => list.map((x) => (x.id === r.id ? updated : x)));
      this.message.set({ kind: 'ok', text: `Reserva ${r.code} cancelada` });
    } catch (error) {
      this.message.set({ kind: 'error', text: apiErrorMessage(error) });
    } finally {
      this.busy.set(false);
    }
  }
}

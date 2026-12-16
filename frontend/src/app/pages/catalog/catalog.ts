import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import {
  apiErrorMessage,
  hotelToday,
  type CatalogFilters,
  type RoomType,
  type TypeAvailability,
} from '../../core/models';

@Component({
  selector: 'app-catalog',
  imports: [ReactiveFormsModule, CurrencyPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hero">
      <h1>Habitaciones del Hotel Bahía</h1>
      <p>Encuentra el espacio ideal para tu estadía frente al mar.</p>
    </section>

    <form class="card filters" [formGroup]="form" (ngSubmit)="search()" aria-label="Filtros del catálogo">
      <label>
        Llegada
        <input type="date" formControlName="checkIn" [min]="today" />
      </label>
      <label>
        Salida
        <input type="date" formControlName="checkOut" [min]="form.controls.checkIn.value || today" />
      </label>
      <label>
        Huéspedes
        <input type="number" min="1" formControlName="guests" placeholder="Cualquiera" />
      </label>
      <label>
        Tipo
        <input type="text" formControlName="type" placeholder="Ej. Suite" />
      </label>
      <label>
        Precio mínimo
        <input type="number" min="0" step="10000" formControlName="minPrice" placeholder="$" />
      </label>
      <label>
        Precio máximo
        <input type="number" min="0" step="10000" formControlName="maxPrice" placeholder="$" />
      </label>
      <div class="filters__actions">
        <button type="submit" class="btn btn--primary" [disabled]="form.invalid || loading()">Buscar</button>
        <button type="button" class="btn" (click)="clear()">Limpiar</button>
      </div>
      @if (formError()) {
        <p class="error" role="alert">{{ formError() }}</p>
      }
    </form>

    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    } @else if (loading()) {
      <p class="muted">Cargando habitaciones…</p>
    } @else if (types().length === 0) {
      <p class="muted">No hay habitaciones que coincidan con tu búsqueda.</p>
    } @else {
      @if (!stay()) {
        <p class="muted">Elige las fechas de llegada y salida para ver la disponibilidad y reservar.</p>
      }
      <ul class="grid" aria-label="Tipos de habitación">
        @for (type of types(); track type.id) {
          <li class="card room-card">
            @if (type.images[0]; as image) {
              <img [src]="image" [alt]="'Habitación ' + type.name" loading="lazy" width="800" height="500" />
            }
            <div class="room-card__body">
              <header class="room-card__header">
                <h2>{{ type.name }}</h2>
                <span class="price">{{ type.pricePerNight | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}<small>/noche</small></span>
              </header>
              <p class="muted">Hasta {{ type.capacity }} {{ type.capacity === 1 ? 'huésped' : 'huéspedes' }}</p>
              <p>{{ type.description }}</p>
              <ul class="chips" aria-label="Amenidades">
                @for (amenity of type.amenities; track amenity) {
                  <li class="chip">{{ amenity }}</li>
                }
              </ul>
              @if (stay(); as s) {
                @if (availability()[type.id]; as a) {
                  <div class="quote" data-testid="quote">
                    <p>
                      <strong>{{ a.quote.totalAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong>
                      por {{ a.quote.nights }} {{ a.quote.nights === 1 ? 'noche' : 'noches' }}
                      @if (a.quote.surchargeAmount > 0) {
                        <small class="muted">(incluye {{ a.quote.surchargeAmount | currency: 'COP' : 'symbol-narrow' : '1.0-0' }} de temporada alta)</small>
                      }
                    </p>
                    <p class="muted">{{ a.availableRooms }} {{ a.availableRooms === 1 ? 'habitación libre' : 'habitaciones libres' }}</p>
                    <a
                      class="btn btn--primary"
                      routerLink="/reservar"
                      [queryParams]="{ type: type.id, checkIn: s.checkIn, checkOut: s.checkOut, guests: s.guests }"
                    >Reservar</a>
                  </div>
                }
              }
            </div>
          </li>
        }
      </ul>
    }
  `,
})
export class Catalog implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  readonly today = hotelToday();
  readonly types = signal<RoomType[]>([]);
  readonly availability = signal<Record<string, TypeAvailability>>({});
  readonly stay = signal<{ checkIn: string; checkOut: string; guests: number } | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly formError = signal<string | null>(null);

  readonly form = this.fb.group({
    checkIn: this.fb.control<string | null>(null),
    checkOut: this.fb.control<string | null>(null),
    guests: this.fb.control<number | null>(null, [Validators.min(1)]),
    type: this.fb.control<string | null>(null),
    minPrice: this.fb.control<number | null>(null, [Validators.min(0)]),
    maxPrice: this.fb.control<number | null>(null, [Validators.min(0)]),
  });

  ngOnInit(): void {
    void this.search();
  }

  async search(): Promise<void> {
    const raw = this.form.getRawValue();
    const filters: CatalogFilters = { ...raw, checkIn: raw.checkIn || null, checkOut: raw.checkOut || null, type: raw.type?.trim() || null };
    const problem = this.validate(filters);
    this.formError.set(problem);
    if (problem || this.form.invalid) return;

    const hasDates = !!filters.checkIn && !!filters.checkOut;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [types, availability] = await Promise.all([
        this.api.listRoomTypes(filters),
        hasDates ? this.api.availability(filters.checkIn!, filters.checkOut!, filters.guests) : null,
      ]);
      this.types.set(types);
      this.availability.set(Object.fromEntries((availability?.types ?? []).map((t) => [t.id, t])));
      this.stay.set(hasDates ? { checkIn: filters.checkIn!, checkOut: filters.checkOut!, guests: filters.guests ?? 1 } : null);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo cargar el catálogo'));
    } finally {
      this.loading.set(false);
    }
  }

  clear(): void {
    this.form.reset();
    void this.search();
  }

  private validate(f: CatalogFilters): string | null {
    if (f.minPrice != null && f.maxPrice != null && f.minPrice > f.maxPrice) {
      return 'El precio mínimo no puede ser mayor que el máximo.';
    }
    if (!!f.checkIn !== !!f.checkOut) return 'Indica la fecha de llegada y la de salida.';
    if (f.checkIn && f.checkOut) {
      if (f.checkIn < this.today) return 'La fecha de llegada no puede estar en el pasado.';
      if (f.checkOut <= f.checkIn) return 'La fecha de salida debe ser posterior a la de llegada.';
    }
    return null;
  }
}

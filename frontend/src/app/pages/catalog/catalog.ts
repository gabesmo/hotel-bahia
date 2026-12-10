import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { apiErrorMessage, type CatalogFilters, type RoomType } from '../../core/models';

@Component({
  selector: 'app-catalog',
  imports: [ReactiveFormsModule, CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hero">
      <h1>Habitaciones del Hotel Bahía</h1>
      <p>Encuentra el espacio ideal para tu estadía frente al mar.</p>
    </section>

    <form class="card filters" [formGroup]="form" (ngSubmit)="search()" aria-label="Filtros del catálogo">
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
      @if (priceRangeInvalid()) {
        <p class="error" role="alert">El precio mínimo no puede ser mayor que el máximo.</p>
      }
    </form>

    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    } @else if (loading()) {
      <p class="muted">Cargando habitaciones…</p>
    } @else if (types().length === 0) {
      <p class="muted">No hay habitaciones que coincidan con tu búsqueda.</p>
    } @else {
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

  readonly types = signal<RoomType[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly priceRangeInvalid = signal(false);

  readonly form = this.fb.group({
    guests: this.fb.control<number | null>(null, [Validators.min(1)]),
    type: this.fb.control<string | null>(null),
    minPrice: this.fb.control<number | null>(null, [Validators.min(0)]),
    maxPrice: this.fb.control<number | null>(null, [Validators.min(0)]),
  });

  ngOnInit(): void {
    void this.search();
  }

  async search(): Promise<void> {
    const filters: CatalogFilters = this.form.getRawValue();
    const invalidRange =
      filters.minPrice != null && filters.maxPrice != null && filters.minPrice > filters.maxPrice;
    this.priceRangeInvalid.set(invalidRange);
    if (invalidRange || this.form.invalid) return;

    this.loading.set(true);
    this.error.set(null);
    try {
      this.types.set(await this.api.listRoomTypes({ ...filters, type: filters.type?.trim() || null }));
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
}

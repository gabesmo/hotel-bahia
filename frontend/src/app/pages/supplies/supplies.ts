import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import {
  SUPPLY_KIND_LABEL,
  apiErrorMessage,
  type LowStockAlert,
  type Room,
  type RoomStockLine,
  type SupplyItem,
  type SupplyKind,
} from '../../core/models';

/** RF-05: existencias por habitación, reposición, alertas de existencias bajas y catálogo de productos. */
@Component({
  selector: 'app-supplies',
  imports: [CurrencyPipe, FormsModule, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Dotación</h1>

    @if (message(); as msg) {
      <p [class]="(msg.kind === 'error' ? 'error' : 'success') + ' flash'" role="status">{{ msg.text }}</p>
    }

    <section class="card" aria-label="Existencias bajas">
      <h2>Existencias bajas ({{ alerts().length }})</h2>
      @if (alerts().length === 0) {
        <p class="muted">Todas las habitaciones tienen su dotación completa.</p>
      } @else {
        <ul class="chips">
          @for (a of alerts(); track a.roomId + a.itemId) {
            <li>
              <button type="button" class="chip chip--alert" (click)="selectRoom(a.roomId)">
                {{ a.roomNumber }} · {{ a.itemName }}: {{ a.quantity }}
              </button>
            </li>
          }
        </ul>
      }
    </section>

    <section class="card" aria-label="Existencias por habitación">
      <header class="section-header">
        <h2>Existencias por habitación</h2>
        <select [ngModel]="roomId()" (ngModelChange)="selectRoom($event)" name="room" aria-label="Habitación">
          <option value="">Elige una habitación…</option>
          @for (room of rooms(); track room.id) {
            <option [value]="room.id">{{ room.number }} · {{ room.type?.name }}</option>
          }
        </select>
      </header>
      @if (roomId()) {
        <table class="table">
          <thead><tr><th>Producto</th><th>Tipo</th><th class="num">Precio</th><th class="num">Existencias</th><th>Reponer a</th></tr></thead>
          <tbody>
            @for (s of stock(); track s.itemId) {
              <tr [class.low]="s.low">
                <td>{{ s.name }} @if (s.low) {<span class="pill pill--cancelled">Bajo</span>}</td>
                <td>{{ kindLabel[s.kind] }}</td>
                <td class="num">{{ s.kind === 'MINIBAR' ? (s.unitPrice | currency: 'COP' : 'symbol-narrow' : '1.0-0') : '—' }}</td>
                <td class="num">{{ s.quantity }}</td>
                <td>
                  <form class="inline-form" (ngSubmit)="restock(s, qty.valueAsNumber)">
                    <input #qty type="number" min="0" max="1000" [value]="s.quantity" [attr.aria-label]="'Cantidad de ' + s.name" />
                    <button type="submit" class="btn btn--sm" [disabled]="busy()">Guardar</button>
                  </form>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="muted">No hay productos en el catálogo.</td></tr>
            }
          </tbody>
        </table>
      }
    </section>

    <section class="card" aria-label="Catálogo de productos">
      <h2>Catálogo de productos</h2>
      <table class="table">
        <thead><tr><th>Producto</th><th>Tipo</th><th class="num">Precio</th><th class="num">Cantidad inicial</th><th class="num">Alerta en</th></tr></thead>
        <tbody>
          @for (item of items(); track item.id) {
            <tr>
              <td>{{ item.name }}</td>
              <td>{{ kindLabel[item.kind] }}</td>
              <td class="num">{{ item.unitPrice | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td>
              <td class="num">{{ item.defaultQuantity }}</td>
              <td class="num">≤ {{ item.lowStockThreshold }}</td>
            </tr>
          }
        </tbody>
      </table>

      @if (auth.isAdmin()) {
        <form class="type-form" [formGroup]="form" (ngSubmit)="createItem()" aria-label="Nuevo producto">
          <h3>Nuevo producto</h3>
          <label>Nombre <input formControlName="name" maxlength="60" /></label>
          <label>
            Tipo
            <select formControlName="kind">
              <option value="MINIBAR">Minibar (se cobra)</option>
              <option value="AMENITY">Dotación (no se cobra)</option>
            </select>
          </label>
          <label>Precio <input type="number" min="0" step="500" formControlName="unitPrice" /></label>
          <label>Cantidad inicial por habitación <input type="number" min="0" formControlName="defaultQuantity" /></label>
          <label>Alerta cuando queden <input type="number" min="0" formControlName="lowStockThreshold" /></label>
          <div class="actions"><button type="submit" class="btn btn--primary" [disabled]="form.invalid || busy()">Agregar</button></div>
        </form>
      }
    </section>
  `,
})
export class Supplies implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly kindLabel = SUPPLY_KIND_LABEL;
  readonly alerts = signal<LowStockAlert[]>([]);
  readonly rooms = signal<Room[]>([]);
  readonly items = signal<SupplyItem[]>([]);
  readonly roomId = signal('');
  readonly stock = signal<RoomStockLine[]>([]);
  readonly busy = signal(false);
  readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    kind: ['MINIBAR' as SupplyKind, Validators.required],
    unitPrice: [0, [Validators.required, Validators.min(0)]],
    defaultQuantity: [2, [Validators.required, Validators.min(0)]],
    lowStockThreshold: [1, [Validators.required, Validators.min(0)]],
  });

  ngOnInit(): void {
    void this.run(async () => {
      const [alerts, rooms, items] = await Promise.all([this.api.lowStock(), this.api.listRooms(), this.api.supplyItems()]);
      this.alerts.set(alerts);
      this.rooms.set(rooms);
      this.items.set(items);
    });
  }

  async selectRoom(roomId: string): Promise<void> {
    this.roomId.set(roomId);
    this.stock.set([]);
    if (roomId) await this.run(async () => this.stock.set(await this.api.roomStock(roomId)));
  }

  async restock(line: RoomStockLine, quantity: number): Promise<void> {
    if (!Number.isInteger(quantity) || quantity < 0) {
      this.message.set({ kind: 'error', text: 'La cantidad debe ser un entero mayor o igual a 0' });
      return;
    }
    const room = this.rooms().find((r) => r.id === this.roomId());
    await this.run(async () => {
      this.stock.set(await this.api.setStock(this.roomId(), line.itemId, quantity));
      this.alerts.set(await this.api.lowStock());
    }, `${line.name} en la habitación ${room?.number}: ${quantity}`);
  }

  async createItem(): Promise<void> {
    const input = this.form.getRawValue();
    const ok = await this.run(async () => {
      const item = await this.api.createSupplyItem({ ...input, name: input.name.trim() });
      this.items.update((list) => [...list, item]);
      this.alerts.set(await this.api.lowStock());
      if (this.roomId()) this.stock.set(await this.api.roomStock(this.roomId()));
    }, `Producto ${input.name.trim()} agregado a todas las habitaciones`);
    if (ok) this.form.reset();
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

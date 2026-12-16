import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import {
  RESERVATION_STATUS_LABEL,
  apiErrorMessage,
  hotelToday,
  type OccupancyReport,
  type RevenueReport,
  type StatusReport,
} from '../../core/models';
import { PLOT, REVENUE_SERIES, occupancyChart, revenueChart } from './charts';

const compactCop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', notation: 'compact', maximumFractionDigits: 1 });
const monthName = new Intl.DateTimeFormat('es-CO', { month: 'short', timeZone: 'UTC' });
const longMonth = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });

interface Tooltip {
  chart: 'occupancy' | 'revenue';
  index: number;
}

/** RF-07: ocupación diaria, ingresos por mes y reservas por estado. */
@Component({
  selector: 'app-dashboard',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dashboard.scss',
  template: `
    <header class="section-header">
      <h1>Panel administrativo</h1>
      <label class="filter">
        Mes
        <input type="month" [ngModel]="month()" (ngModelChange)="changeMonth($event)" name="month" required />
      </label>
    </header>

    @if (error(); as msg) {
      <p class="error flash" role="alert">{{ msg }}</p>
    }

    <div class="viz-root" [class.is-loading]="loading()">
      <section class="tiles" aria-label="Indicadores">
        <div class="tile">
          <span class="tile__label">Ingresos de {{ monthLabel() }}</span>
          <span class="tile__value" data-testid="kpi-month-revenue">{{ monthRevenue() | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</span>
        </div>
        <div class="tile">
          <span class="tile__label">Ocupación promedio del mes</span>
          <span class="tile__value" data-testid="kpi-occupancy">{{ occupancy()?.averageRate ?? 0 | number: '1.0-1' }} %</span>
        </div>
        <div class="tile">
          <span class="tile__label">Reservas que llegan en el mes</span>
          <span class="tile__value" data-testid="kpi-reservations">{{ status()?.total ?? 0 }}</span>
        </div>
        <div class="tile">
          <span class="tile__label">Ingresos de {{ year() }}</span>
          <span class="tile__value" data-testid="kpi-year-revenue">{{ revenue()?.total ?? 0 | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</span>
        </div>
      </section>

      <!-- ===== Ocupación diaria ===== -->
      <section class="card chart-card" aria-labelledby="occ-title">
        <h2 id="occ-title">Ocupación diaria · {{ monthLabel() }}</h2>
        <p class="muted small">Habitaciones con reserva confirmada, en curso o finalizada cada noche, sobre {{ occupancy()?.rooms ?? 0 }} habitaciones.</p>
        <div class="chart">
          <svg [attr.viewBox]="viewBox" role="img" [attr.aria-label]="'Ocupación diaria de ' + monthLabel()">
            @for (t of occChart().ticks; track t.label) {
              <line class="grid" [attr.x1]="plot.left" [attr.x2]="plot.width - plot.right" [attr.y1]="t.y" [attr.y2]="t.y" />
              <text class="tick" [attr.x]="plot.left - 6" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text>
            }
            @for (b of occChart().bars; track b.day.date; let i = $index) {
              <path class="mark mark--1" [class.is-dim]="isDim('occupancy', i)" [attr.d]="b.path" />
              @if (b.label) {
                <text class="tick" [attr.x]="b.cx" [attr.y]="plot.height - 8" text-anchor="middle">{{ b.label }}</text>
              }
              <rect class="hit" [attr.x]="b.slotX" [attr.y]="plot.top" [attr.width]="b.slotWidth" [attr.height]="plot.height - plot.top - plot.bottom"
                tabindex="0" [attr.aria-label]="(b.day.date | date: 'd MMM' : 'UTC') + ': ' + b.day.occupied + ' de ' + b.day.rooms + ' habitaciones'"
                (mouseenter)="show('occupancy', i)" (focus)="show('occupancy', i)" (mouseleave)="hide()" (blur)="hide()" />
            }
          </svg>
          @if (occTooltip(); as tip) {
            <div [class]="'tooltip tooltip--' + tip.align" role="status" [style.left.%]="tip.left" [style.top.%]="tip.top">
              <strong>{{ tip.day.date | date: 'EEEE d MMM' : 'UTC' }}</strong>
              <span>{{ tip.day.occupied }} de {{ tip.day.rooms }} habitaciones · {{ tip.day.rate | number: '1.0-1' }} %</span>
            </div>
          }
        </div>
        <details>
          <summary>Ver tabla</summary>
          <table class="table">
            <thead><tr><th>Día</th><th class="num">Ocupadas</th><th class="num">Ocupación</th></tr></thead>
            <tbody>
              @for (d of occupancy()?.days ?? []; track d.date) {
                <tr><td>{{ d.date | date: 'EEE d' : 'UTC' }}</td><td class="num">{{ d.occupied }} / {{ d.rooms }}</td><td class="num">{{ d.rate | number: '1.0-1' }} %</td></tr>
              }
            </tbody>
          </table>
        </details>
      </section>

      <!-- ===== Ingresos por mes ===== -->
      <section class="card chart-card" aria-labelledby="rev-title">
        <header class="chart-head">
          <h2 id="rev-title">Ingresos por mes · {{ year() }}</h2>
          <ul class="legend" aria-label="Series">
            @for (s of series; track s.key; let i = $index) {
              <li><span class="swatch" [class]="'swatch mark--' + (i + 1)"></span>{{ s.label }}</li>
            }
          </ul>
        </header>
        <div class="chart">
          <svg [attr.viewBox]="viewBox" role="img" [attr.aria-label]="'Ingresos por mes de ' + year()">
            @for (t of revChart().ticks; track $index) {
              <line class="grid" [attr.x1]="plot.left" [attr.x2]="plot.width - plot.right" [attr.y1]="t.y" [attr.y2]="t.y" />
              <text class="tick" [attr.x]="plot.left - 6" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text>
            }
            @for (c of revChart().columns; track c.month.month; let i = $index) {
              @for (s of c.segments; track s.key) {
                <path [class]="'mark mark--' + seriesSlot[s.key]" [class.is-dim]="isDim('revenue', i)" [attr.d]="s.path" />
              }
              <text class="tick" [attr.x]="c.cx" [attr.y]="plot.height - 8" text-anchor="middle">{{ shortMonth(c.month.month) }}</text>
              <rect class="hit" [attr.x]="c.slotX" [attr.y]="plot.top" [attr.width]="c.slotWidth" [attr.height]="plot.height - plot.top - plot.bottom"
                tabindex="0" [attr.aria-label]="shortMonth(c.month.month) + ': ' + (c.month.total | currency: 'COP' : 'symbol-narrow' : '1.0-0')"
                (mouseenter)="show('revenue', i)" (focus)="show('revenue', i)" (mouseleave)="hide()" (blur)="hide()" />
            }
          </svg>
          @if (revTooltip(); as tip) {
            <div [class]="'tooltip tooltip--' + tip.align" role="status" [style.left.%]="tip.left" [style.top.%]="tip.top">
              <strong>{{ longMonthOf(tip.month.month) }}</strong>
              @for (s of series; track s.key; let i = $index) {
                <span><i [class]="'swatch mark--' + (i + 1)"></i>{{ s.label }}: {{ tip.month[s.key] | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</span>
              }
              <span class="tooltip__total">Total: {{ tip.month.total | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</span>
            </div>
          }
        </div>
        <details>
          <summary>Ver tabla</summary>
          <table class="table">
            <thead><tr><th>Mes</th>@for (s of series; track s.key) {<th class="num">{{ s.label }}</th>}<th class="num">Total</th></tr></thead>
            <tbody>
              @for (m of revenue()?.months ?? []; track m.month) {
                <tr>
                  <td>{{ longMonthOf(m.month) }}</td>
                  <td class="num">{{ m.lodging | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td>
                  <td class="num">{{ m.cancellationFees | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td>
                  <td class="num">{{ m.charges | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td>
                  <td class="num">{{ m.total | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </details>
      </section>

      <!-- ===== Reservas por estado ===== -->
      <section class="card chart-card" aria-labelledby="st-title">
        <h2 id="st-title">Reservas por estado · llegadas de {{ monthLabel() }}</h2>
        <ul class="hbars">
          @for (row of statusRows(); track row.status) {
            <li>
              <span class="hbars__label">{{ statusLabel[row.status] }}</span>
              <span class="hbars__track"><span class="hbars__bar mark--1" [style.width.%]="row.width"></span></span>
              <span class="hbars__value">{{ row.count }}</span>
            </li>
          }
        </ul>
      </section>
    </div>
  `,
})
export class Dashboard implements OnInit {
  private readonly api = inject(ApiService);

  readonly plot = PLOT;
  readonly viewBox = `0 0 ${PLOT.width} ${PLOT.height}`;
  readonly series = REVENUE_SERIES;
  readonly seriesSlot = { lodging: 1, cancellationFees: 2, charges: 3 } as const;
  readonly statusLabel = RESERVATION_STATUS_LABEL;

  readonly month = signal(hotelToday().slice(0, 7));
  readonly year = computed(() => Number(this.month().slice(0, 4)));
  readonly occupancy = signal<OccupancyReport | null>(null);
  readonly revenue = signal<RevenueReport | null>(null);
  readonly status = signal<StatusReport | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly hovered = signal<Tooltip | null>(null);

  readonly monthLabel = computed(() => longMonth.format(new Date(`${this.month()}-01T00:00:00Z`)));
  readonly monthRevenue = computed(() => this.revenue()?.months.find((m) => m.month === this.month())?.total ?? 0);
  readonly occChart = computed(() => occupancyChart(this.occupancy()?.days ?? []));
  readonly revChart = computed(() => revenueChart(this.revenue()?.months ?? [], (v) => compactCop.format(v)));
  readonly statusRows = computed(() => {
    const rows = this.status()?.byStatus ?? [];
    const max = Math.max(1, ...rows.map((r) => r.count));
    return rows.map((r) => ({ ...r, width: (r.count / max) * 100 }));
  });

  readonly occTooltip = computed(() => {
    const h = this.hovered();
    const bar = h?.chart === 'occupancy' ? this.occChart().bars[h.index] : undefined;
    return bar ? { day: bar.day, ...this.anchor(bar.cx, bar.top) } : null;
  });
  readonly revTooltip = computed(() => {
    const h = this.hovered();
    const col = h?.chart === 'revenue' ? this.revChart().columns[h.index] : undefined;
    return col ? { month: col.month, ...this.anchor(col.cx, col.top) } : null;
  });

  ngOnInit(): void {
    void this.load(true);
  }

  changeMonth(value: string): void {
    if (!/^\d{4}-\d{2}$/.test(value ?? '')) return;
    const yearChanged = value.slice(0, 4) !== this.month().slice(0, 4);
    this.month.set(value);
    void this.load(yearChanged);
  }

  show(chart: Tooltip['chart'], index: number): void {
    this.hovered.set({ chart, index });
  }

  hide(): void {
    this.hovered.set(null);
  }

  isDim(chart: Tooltip['chart'], index: number): boolean {
    const h = this.hovered();
    return !!h && h.chart === chart && h.index !== index;
  }

  shortMonth(month: string): string {
    return monthName.format(new Date(`${month}-01T00:00:00Z`)).replace('.', '');
  }

  longMonthOf(month: string): string {
    return longMonth.format(new Date(`${month}-01T00:00:00Z`));
  }

  /**
   * Posición del tooltip en % del gráfico, para que siga al SVG cuando se escala. Cerca de los
   * bordes se alinea hacia adentro para no salirse de la tarjeta.
   */
  private anchor(x: number, y: number): { left: number; top: number; align: 'start' | 'center' | 'end' } {
    const left = (x / PLOT.width) * 100;
    return { left, top: (y / PLOT.height) * 100, align: left < 25 ? 'start' : left > 75 ? 'end' : 'center' };
  }

  /** Mantiene lo anterior (atenuado) mientras llegan los datos nuevos: sin saltos de diseño. */
  private async load(withRevenue: boolean): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const month = this.month();
    try {
      const [occupancy, status, revenue] = await Promise.all([
        this.api.occupancyReport(month),
        this.api.statusReport(month),
        withRevenue ? this.api.revenueReport(this.year()) : Promise.resolve(this.revenue()),
      ]);
      if (month !== this.month()) return; // llegó tarde: ya se eligió otro mes
      this.occupancy.set(occupancy);
      this.status.set(status);
      this.revenue.set(revenue);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo cargar el panel'));
    } finally {
      this.loading.set(false);
    }
  }
}

import type { OccupancyDay, RevenueMonth } from '../../core/models';

/** Geometría de los gráficos del panel (SVG sin librerías). Funciones puras, fáciles de probar. */

export const PLOT = { width: 720, height: 200, left: 48, right: 8, top: 10, bottom: 26 } as const;
const innerWidth = PLOT.width - PLOT.left - PLOT.right;
const innerHeight = PLOT.height - PLOT.top - PLOT.bottom;
const baseline = PLOT.top + innerHeight;
/** Separación (color de la superficie) entre segmentos apilados. */
const GAP = 2;
const MAX_BAR = 24;

/** Barra con las esquinas superiores redondeadas y la base recta sobre el eje. */
export function barPath(x: number, y: number, w: number, h: number, radius = 4): string {
  if (h <= 0 || w <= 0) return '';
  const r = Math.min(radius, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * Máximo "redondo" del eje para que las marcas (0, mitad y máximo) caigan en valores legibles,
 * sin dejar las barras aplastadas: 2,1 M → 3 M (y no 5 M).
 */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 3, 4, 5, 6, 8, 10].find((s) => s * power >= value)!;
  return step * power;
}

export interface Tick {
  y: number;
  label: string;
}

export interface OccupancyBar {
  day: OccupancyDay;
  /** Zona sensible al puntero: toda la columna del día. */
  slotX: number;
  slotWidth: number;
  path: string;
  /** Centro de la barra, para anclar el tooltip. */
  cx: number;
  top: number;
  label: string | null;
}

export function occupancyChart(days: OccupancyDay[]): { bars: OccupancyBar[]; ticks: Tick[] } {
  const slot = days.length ? innerWidth / days.length : innerWidth;
  const width = Math.min(MAX_BAR, Math.max(2, slot - GAP * 2));
  const bars = days.map((day, i) => {
    const slotX = PLOT.left + i * slot;
    const x = slotX + (slot - width) / 2;
    const h = (Math.min(day.rate, 100) / 100) * innerHeight;
    const dayOfMonth = Number(day.date.slice(8));
    return {
      day,
      slotX,
      slotWidth: slot,
      path: barPath(x, baseline - h, width, h),
      cx: x + width / 2,
      top: baseline - h,
      label: dayOfMonth === 1 || dayOfMonth % 5 === 0 ? String(dayOfMonth) : null,
    };
  });
  const ticks = [0, 50, 100].map((v) => ({ y: baseline - (v / 100) * innerHeight, label: `${v} %` }));
  return { bars, ticks };
}

export type RevenueSeries = 'lodging' | 'cancellationFees' | 'charges';
export const REVENUE_SERIES: { key: RevenueSeries; label: string }[] = [
  { key: 'lodging', label: 'Hospedaje' },
  { key: 'cancellationFees', label: 'Penalidades' },
  { key: 'charges', label: 'Consumos' },
];

export interface RevenueColumn {
  month: RevenueMonth;
  slotX: number;
  slotWidth: number;
  cx: number;
  top: number;
  segments: { key: RevenueSeries; path: string }[];
}

/** Columnas apiladas (hospedaje abajo); solo el segmento superior lleva las esquinas redondeadas. */
export function revenueChart(months: RevenueMonth[], formatTick: (value: number) => string): { columns: RevenueColumn[]; ticks: Tick[] } {
  const max = niceMax(Math.max(0, ...months.map((m) => m.total)));
  const scale = (v: number) => (v / max) * innerHeight;
  const slot = months.length ? innerWidth / months.length : innerWidth;
  const width = Math.min(MAX_BAR * 1.5, slot * 0.55);
  const columns = months.map((month, i) => {
    const slotX = PLOT.left + i * slot;
    const x = slotX + (slot - width) / 2;
    const present = REVENUE_SERIES.filter((s) => month[s.key] > 0);
    let y = baseline;
    const segments = present.map((s, index) => {
      const isTop = index === present.length - 1;
      const full = scale(month[s.key]);
      y -= full;
      // El hueco de 2 px sale de la base de cada segmento superior; uno diminuto conserva 1 px.
      const h = index === 0 ? full : Math.max(1, full - GAP);
      return { key: s.key, path: isTop ? barPath(x, y, width, h) : rect(x, y, width, h) };
    });
    return { month, slotX, slotWidth: slot, cx: x + width / 2, top: baseline - scale(month.total), segments };
  });
  const ticks = [0, 0.5, 1].map((f) => ({ y: baseline - f * innerHeight, label: formatTick(max * f) }));
  return { columns, ticks };
}

function rect(x: number, y: number, w: number, h: number): string {
  return h > 0 ? `M${x},${y + h}V${y}H${x + w}V${y + h}Z` : '';
}

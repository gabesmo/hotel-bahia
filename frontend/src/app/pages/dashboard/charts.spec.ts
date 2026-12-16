import type { OccupancyDay, RevenueMonth } from '../../core/models';
import { PLOT, barPath, niceMax, occupancyChart, revenueChart } from './charts';

const baseline = PLOT.height - PLOT.bottom;
const innerHeight = PLOT.height - PLOT.top - PLOT.bottom;

describe('niceMax', () => {
  it('redondea hacia arriba a un valor con mitad legible', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(7)).toBe(8);
    expect(niceMax(130_000)).toBe(200_000);
    expect(niceMax(624_000)).toBe(800_000);
    expect(niceMax(2_088_000)).toBe(3_000_000);
    expect(niceMax(450)).toBe(500);
    expect(niceMax(1000)).toBe(1000);
    expect(niceMax(9_500)).toBe(10_000);
  });
});

describe('barPath', () => {
  it('redondea solo la parte superior y no dibuja barras vacías', () => {
    expect(barPath(0, 10, 20, 30)).toBe('M0,40V14Q0,10 4,10H16Q20,10 20,14V40Z');
    expect(barPath(0, 10, 20, 0)).toBe('');
    // Una barra muy baja no puede tener un radio mayor que su altura.
    expect(barPath(0, 10, 20, 2)).toBe('M0,12V12Q0,10 2,10H18Q20,10 20,12V12Z');
  });
});

describe('occupancyChart', () => {
  const day = (d: number, rate: number): OccupancyDay => ({ date: `2031-03-${String(d).padStart(2, '0')}`, occupied: rate / 25, rooms: 4, rate });

  it('escala cada barra a 0–100 % y rotula el día 1 y los múltiplos de 5', () => {
    const days = Array.from({ length: 31 }, (_, i) => day(i + 1, i === 2 ? 50 : 0));
    const { bars, ticks } = occupancyChart(days);
    expect(bars).toHaveLength(31);
    expect(bars[2].top).toBeCloseTo(baseline - innerHeight / 2);
    expect(bars[0].path).toBe('');
    expect(bars.filter((b) => b.label).map((b) => b.label)).toEqual(['1', '5', '10', '15', '20', '25', '30']);
    expect(ticks.map((t) => t.label)).toEqual(['0 %', '50 %', '100 %']);
    // Las columnas sensibles al puntero cubren todo el ancho, sin huecos.
    expect(bars[1].slotX).toBeCloseTo(bars[0].slotX + bars[0].slotWidth);
  });
});

describe('revenueChart', () => {
  const month = (m: number, lodging: number, cancellationFees = 0, charges = 0): RevenueMonth => ({
    month: `2031-${String(m).padStart(2, '0')}`, lodging, cancellationFees, charges, total: lodging + cancellationFees + charges,
  });

  it('apila hospedaje, penalidades y consumos con el máximo del eje redondeado', () => {
    const { columns, ticks } = revenueChart([month(1, 0), month(2, 500_000, 100_000, 24_000), month(3, 400_000)], (v) => `$${v}`);
    expect(ticks.map((t) => t.label)).toEqual(['$0', '$400000', '$800000']);
    expect(columns[0].segments).toEqual([]);
    expect(columns[1].segments.map((s) => s.key)).toEqual(['lodging', 'cancellationFees', 'charges']);
    // Solo el segmento superior lleva curvas (esquinas redondeadas).
    expect(columns[1].segments.map((s) => s.path.includes('Q'))).toEqual([false, false, true]);
    expect(columns[2].segments).toHaveLength(1);
    expect(columns[2].segments[0].path).toContain('Q');
    expect(columns[1].top).toBeCloseTo(baseline - 0.78 * innerHeight);
  });

  it('sin ingresos el eje no se rompe', () => {
    const { ticks } = revenueChart([month(1, 0)], (v) => String(v));
    expect(ticks.map((t) => t.label)).toEqual(['0', '0.5', '1']);
  });
});

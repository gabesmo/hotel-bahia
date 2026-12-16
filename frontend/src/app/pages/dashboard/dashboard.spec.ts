import { settle } from '../../../testing/settle';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { hotelToday, type OccupancyReport, type RevenueReport, type StatusReport } from '../../core/models';
import { Dashboard } from './dashboard';

registerLocaleData(localeEsCo);
const API = 'http://localhost:3000/reports';

const occupancy = (month: string): OccupancyReport => ({
  month, rooms: 4, averageRate: 12.5,
  days: Array.from({ length: 30 }, (_, i) => ({ date: `${month}-${String(i + 1).padStart(2, '0')}`, occupied: i === 2 ? 2 : 0, rooms: 4, rate: i === 2 ? 50 : 0 })),
});
const revenue = (year: number): RevenueReport => ({
  year, total: 1_030_000,
  months: Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    return i === 2
      ? { month, lodging: 500_000, cancellationFees: 100_000, charges: 24_000, total: 624_000 }
      : { month, lodging: 0, cancellationFees: 0, charges: 0, total: 0 };
  }),
});
const status = (month: string): StatusReport => ({
  month, total: 4,
  byStatus: [
    { status: 'PENDING', count: 1 }, { status: 'CONFIRMED', count: 2 }, { status: 'CHECKED_IN', count: 0 },
    { status: 'COMPLETED', count: 1 }, { status: 'CANCELLED', count: 0 },
  ],
});

describe('Dashboard', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: LOCALE_ID, useValue: 'es-CO' }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function flush(month: string, withRevenue = true) {
    http.expectOne(`${API}/occupancy?month=${month}`).flush(occupancy(month));
    http.expectOne(`${API}/reservations-by-status?month=${month}`).flush(status(month));
    if (withRevenue) http.expectOne(`${API}/revenue?year=${month.slice(0, 4)}`).flush(revenue(Number(month.slice(0, 4))));
  }

  async function render() {
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    flush(hotelToday().slice(0, 7));
    await settle(fixture);
    return fixture;
  }

  it('arranca en el mes actual con indicadores, gráficos y tablas', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="kpi-occupancy"]')?.textContent).toContain('12,5');
    expect(el.querySelector('[data-testid="kpi-reservations"]')?.textContent?.trim()).toBe('4');
    expect(el.querySelector('[data-testid="kpi-year-revenue"]')?.textContent).toMatch(/1\.030\.000/);
    expect(el.querySelectorAll('.hit')).toHaveLength(30 + 12);
    expect(el.querySelectorAll('.legend li')).toHaveLength(3);
    const statuses = [...el.querySelectorAll('.hbars li')].map((li) => [...li.querySelectorAll('span')].map((s) => s.textContent!.trim()).filter(Boolean).join(' '));
    expect(statuses).toEqual(['Pendiente 1', 'Confirmada 2', 'En curso 0', 'Finalizada 1', 'Cancelada 0']);
    expect(el.querySelectorAll('details table')).toHaveLength(2);
  });

  it('cambiar de mes en el mismo año no vuelve a pedir los ingresos; de año sí', async () => {
    const fixture = await render();
    const c = fixture.componentInstance;
    c.changeMonth('2031-03');
    flush('2031-03');
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="kpi-month-revenue"]')?.textContent).toMatch(/624\.000/);

    c.changeMonth('2031-04');
    flush('2031-04', false);
    await settle(fixture);
    expect(c.monthRevenue()).toBe(0);
    expect(c.revenue()?.year).toBe(2031);

    c.changeMonth('');
    expect(c.month()).toBe('2031-04');
  });

  it('muestra el tooltip al pasar o enfocar una barra y atenúa las demás', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const hits = el.querySelectorAll<SVGRectElement>('.hit');
    hits[2].dispatchEvent(new Event('mouseenter'));
    await settle(fixture);
    expect(el.querySelector('.tooltip')?.textContent).toContain('2 de 4 habitaciones');
    expect(el.querySelectorAll('.mark.is-dim').length).toBeGreaterThan(0);

    hits[2].dispatchEvent(new Event('mouseleave'));
    hits[30 + 2].dispatchEvent(new Event('focus'));
    await settle(fixture);
    const tip = el.querySelector('.tooltip')!.textContent!;
    expect(tip).toMatch(/Hospedaje: \$\s?500\.000/);
    expect(tip).toMatch(/Total: \$\s?624\.000/);
    hits[30 + 2].dispatchEvent(new Event('blur'));
    await settle(fixture);
    expect(el.querySelector('.tooltip')).toBeNull();
  });

  it('avisa si no se puede cargar', async () => {
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    const month = hotelToday().slice(0, 7);
    http.expectOne(`${API}/occupancy?month=${month}`).flush({ message: 'Acceso denegado' }, { status: 403, statusText: 'Forbidden' });
    http.expectOne(`${API}/reservations-by-status?month=${month}`).flush(status(month));
    http.expectOne(`${API}/revenue?year=${month.slice(0, 4)}`).flush(revenue(2031));
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain('Acceso denegado');
  });
});

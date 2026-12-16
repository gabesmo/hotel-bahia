import { settle } from '../../../testing/settle';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CalendarData, Room } from '../../core/models';
import { Reception, buildCalendar } from './reception';

registerLocaleData(localeEsCo);
const API = 'http://localhost:3000';
const room = (id: string, number: string): Room => ({ id, number, floor: 1, status: 'AVAILABLE', typeId: 't1', type: { name: 'Doble' } }) as never;

const data: CalendarData = {
  month: '2027-03', from: '2027-03-01', to: '2027-03-31',
  rooms: [room('a', '101'), room('b', '102')],
  reservations: [
    { id: 'r1', code: 'HB-AAAAAA', status: 'CONFIRMED', roomId: 'a', checkIn: '2027-02-27', checkOut: '2027-03-03', guestName: 'Ana' },
    { id: 'r2', code: 'HB-BBBBBB', status: 'PENDING', roomId: 'b', checkIn: '2027-03-02', checkOut: '2027-03-04', guestName: 'Luis' },
  ],
};

describe('buildCalendar', () => {
  it('marca cada noche ocupada, el inicio de cada reserva y la ocupación por día', () => {
    const cal = buildCalendar(data);
    expect(cal.days).toHaveLength(31);
    const [r101, r102] = cal.rows;
    // La reserva que viene de febrero se ve desde el día 1 y ocupa las noches 1 y 2.
    expect(r101.cells.slice(0, 4).map((c) => c.reservation?.code ?? null)).toEqual(['HB-AAAAAA', 'HB-AAAAAA', null, null]);
    expect(r101.cells[0].starts).toBe(true);
    expect(r101.cells[1].starts).toBe(false);
    // El día de salida queda libre.
    expect(r102.cells.slice(1, 4).map((c) => c.reservation?.code ?? null)).toEqual(['HB-BBBBBB', 'HB-BBBBBB', null]);
    expect(r102.cells[1].starts).toBe(true);
    expect(cal.occupancy.slice(0, 4)).toEqual([1, 2, 1, 0]);
  });
});

describe('Reception', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Reception],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: LOCALE_ID, useValue: 'es-CO' }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => vi.restoreAllMocks());

  const reservation = {
    id: 'r2', code: 'HB-BBBBBB', status: 'PENDING', checkIn: '2027-03-02', checkOut: '2027-03-04', guests: 1, nights: 2,
    totalAmount: 200000, cancellationFee: 0, room: { number: '102', type: { name: 'Doble' } },
    guest: { id: 'g', name: 'Luis', email: 'luis@x.co' },
  };

  async function render(lowStock: object[] | "error" = []) {
    const fixture = TestBed.createComponent(Reception);
    fixture.detectChanges();
    http.expectOne((r) => r.url === `${API}/availability/calendar`).flush(data);
    http.expectOne((r) => r.url === `${API}/reservations`).flush([reservation]);
    const low = http.expectOne(`${API}/supplies/low-stock`);
    if (lowStock === 'error') low.flush(null, { status: 500, statusText: 'Error' });
    else low.flush(lowStock);
    await settle(fixture);
    return fixture;
  }

  it('pinta el calendario y la lista de reservas con su siguiente paso', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.calendar__table tbody tr')).toHaveLength(2);
    expect(el.textContent).toContain('HB-BBBBBB');
    expect(el.textContent).toContain('Luis');
    expect(el.textContent).toContain('Confirmar');
    expect(el.querySelector('a[href="/recepcion/reservas/r2"]')?.textContent).toContain('Cuenta');
    expect(el.querySelector('.notice')).toBeNull();
  });

  it('avisa las existencias bajas y no estorba si esa consulta falla', async () => {
    const alert = { roomId: 'a', roomNumber: '101', itemId: 'i', itemName: 'Toallas', quantity: 1, lowStockThreshold: 2 };
    const el = (await render([alert, { ...alert, itemId: 'j' }])).nativeElement as HTMLElement;
    expect(el.querySelector('.notice')?.textContent).toContain('Hay 2 productos con existencias bajas');
    const failed = (await render('error')).nativeElement as HTMLElement;
    expect(failed.querySelector('.notice')).toBeNull();
    expect(failed.textContent).toContain('HB-BBBBBB');
  });

  it('cambia de mes', async () => {
    const fixture = await render();
    const c = fixture.componentInstance;
    c.month.set('2027-12');
    c.shiftMonth(1);
    expect(c.month()).toBe('2028-01');
    http.expectOne((r) => r.url === `${API}/availability/calendar` && r.params.get('month') === '2028-01').flush({ ...data, month: '2028-01' });
    c.setMonth('basura');
    http.expectNone((r) => r.url === `${API}/availability/calendar`);
  });

  it('avanza el estado y recarga calendario y lista', async () => {
    const fixture = await render();
    void fixture.componentInstance.advance(reservation as never, 'CONFIRMED');
    const req = http.expectOne(`${API}/reservations/r2/status`);
    expect(req.request.body).toEqual({ status: 'CONFIRMED' });
    req.flush({ ...reservation, status: 'CONFIRMED' });
    await settle(fixture);
    http.expectOne((r) => r.url === `${API}/availability/calendar`).flush(data);
    http.expectOne((r) => r.url === `${API}/reservations`).flush([{ ...reservation, status: 'CONFIRMED' }]);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('HB-BBBBBB: Confirmada');
  });

  it('muestra el error de la API al cancelar', async () => {
    const fixture = await render();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    void fixture.componentInstance.cancel(reservation as never);
    http.expectOne(`${API}/reservations/r2/cancel`).flush({ message: 'No se puede cancelar' }, { status: 409, statusText: 'Conflict' });
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No se puede cancelar');
  });

  it('busca habitaciones libres por rango', async () => {
    const fixture = await render();
    void fixture.componentInstance.searchFree();
    http.expectOne((r) => r.url === `${API}/availability/rooms`).flush([room('a', '101')]);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('101 · Doble');
  });
});

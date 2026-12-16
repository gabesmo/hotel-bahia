import { settle } from '../../../testing/settle';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Account, ReservationStatus, RoomStockLine } from '../../core/models';
import { Stay } from './stay';

registerLocaleData(localeEsCo);
const API = 'http://localhost:3000';

function account(status: ReservationStatus = 'CHECKED_IN', overrides: Partial<Account> = {}): Account {
  return {
    reservation: {
      id: 'r1', code: 'HB-ABC234', status, checkIn: '2027-03-01', checkOut: '2027-03-03', guests: 2, nights: 2,
      pricePerNight: 100000, baseAmount: 200000, surchargeAmount: 0, totalAmount: 200000, cancellationFee: 0,
      roomId: 'a', room: { id: 'a', number: '101', type: { name: 'Doble', capacity: 2 } } as never,
      guest: { id: 'g', name: 'Ana', email: 'ana@x.co' },
      freeCancellationUntil: null, cancelledAt: null, createdAt: '2027-01-01T00:00:00Z',
    } as never,
    lines: [{ description: 'Hospedaje · Doble 101', quantity: 2, unitPrice: 100000, amount: 200000 }],
    lodgingAmount: 200000, chargesAmount: 0, total: 200000, roomChanges: [], issuedAt: '2027-03-02T00:00:00Z',
    ...overrides,
  };
}

const stock: RoomStockLine[] = [
  { itemId: 'w', name: 'Agua', kind: 'MINIBAR', unitPrice: 6000, lowStockThreshold: 1, quantity: 3, low: false },
  { itemId: 'b', name: 'Cerveza', kind: 'MINIBAR', unitPrice: 12000, lowStockThreshold: 1, quantity: 0, low: true },
  { itemId: 't', name: 'Toallas', kind: 'AMENITY', unitPrice: 0, lowStockThreshold: 2, quantity: 4, low: false },
];
const rooms = [
  { id: 'a', number: '101', status: 'OCCUPIED', type: { name: 'Doble', capacity: 2 } },
  { id: 'b', number: '102', status: 'AVAILABLE', type: { name: 'Doble', capacity: 2 } },
  { id: 'c', number: '103', status: 'AVAILABLE', type: { name: 'Sencilla', capacity: 1 } },
  { id: 'd', number: '104', status: 'CLEANING', type: { name: 'Doble', capacity: 2 } },
];

describe('Stay', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Stay],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: LOCALE_ID, useValue: 'es-CO' }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  async function render(a: Account = account()) {
    const fixture = TestBed.createComponent(Stay);
    fixture.componentRef.setInput('id', 'r1');
    fixture.detectChanges();
    http.expectOne(`${API}/reservations/r1/account`).flush(a);
    await settle(fixture);
    const status = a.reservation.status;
    if (status === 'CHECKED_IN') http.expectOne(`${API}/supplies/rooms/a`).flush(stock);
    if (['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(status)) {
      const req = http.expectOne((r) => r.url === `${API}/availability/rooms`);
      expect(req.request.params.get('checkIn')).toBe('2027-03-01');
      req.flush(rooms);
    }
    await settle(fixture);
    return fixture;
  }

  it('muestra la cuenta, solo el minibar en los consumos y las habitaciones libres que caben', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('HB-ABC234');
    expect(el.textContent).toContain('Ana');
    expect(el.querySelector('[data-testid="total"]')?.textContent).toMatch(/\$\s?200\.000/);
    const products = [...el.querySelectorAll('select[name="item"] option')].map((o) => o.textContent!.trim());
    expect(products).toHaveLength(3); // placeholder + 2 del minibar (sin la dotación)
    expect((el.querySelectorAll('select[name="item"] option')[2] as HTMLOptionElement).disabled).toBe(true);
    const targets = [...el.querySelectorAll('select[name="room"] option')].map((o) => o.textContent!.trim());
    // Sin la actual, sin la de 1 huésped y, con el huésped alojado, sin la que está en limpieza.
    expect(targets).toEqual(['Habitación libre…', '102 · Doble (hasta 2)']);
    expect(el.textContent).toContain('Check-out');
    expect(el.textContent).toContain('quedará en limpieza');
  });

  it('carga un consumo a la cuenta y refresca las existencias', async () => {
    const fixture = await render();
    const c = fixture.componentInstance;
    c.itemId.set('w');
    c.quantity.set(2);
    void c.addCharge();
    const req = http.expectOne(`${API}/reservations/r1/charges`);
    expect(req.request.body).toEqual({ itemId: 'w', quantity: 2 });
    req.flush(account('CHECKED_IN', { chargesAmount: 12000, total: 212000 }));
    await settle(fixture);
    http.expectOne(`${API}/supplies/rooms/a`).flush(stock.map((s) => (s.itemId === 'w' ? { ...s, quantity: 1 } : s)));
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Se cargó 2 × Agua a la cuenta');
    expect(el.querySelector('[data-testid="total"]')?.textContent).toMatch(/212\.000/);
    expect(c.itemId()).toBe('');
  });

  it('muestra el error del servidor si no hay existencias', async () => {
    const fixture = await render();
    const c = fixture.componentInstance;
    c.itemId.set('w');
    void c.addCharge();
    http.expectOne(`${API}/reservations/r1/charges`).flush({ message: 'No hay existencias suficientes de Agua' }, { status: 409, statusText: 'Conflict' });
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No hay existencias suficientes de Agua');
    expect(c.itemId()).toBe('w');
  });

  it('cambia de habitación con motivo y recarga la estadía', async () => {
    const fixture = await render(account('CONFIRMED'));
    const c = fixture.componentInstance;
    expect((fixture.nativeElement as HTMLElement).querySelector('select[name="item"]')).toBeNull();
    // Para una reserva futura sirve también la que hoy está en limpieza.
    expect(c.freeRooms().map((r) => r.number)).toEqual(['102', '104']);
    c.targetRoom.set('b');
    c.reason.set('  Ruido  ');
    void c.changeRoom();
    const req = http.expectOne(`${API}/reservations/r1/room`);
    expect(req.request.body).toEqual({ roomId: 'b', reason: 'Ruido' });
    req.flush({});
    await settle(fixture);
    http.expectOne(`${API}/reservations/r1/account`).flush(
      account('CONFIRMED', { roomChanges: [{ fromRoom: '101', toRoom: '102', reason: 'Ruido', changedAt: '2027-03-01T12:00:00Z' }] }),
    );
    await settle(fixture);
    http.expectOne((r) => r.url === `${API}/availability/rooms`).flush(rooms);
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Reserva movida a la habitación 102');
    expect(text).toContain('101 → 102');
    expect(text).toContain('(Ruido)');
  });

  it('avanza la reserva (check-in) y recarga', async () => {
    const fixture = await render(account('CONFIRMED'));
    void fixture.componentInstance.advance('CHECKED_IN');
    const req = http.expectOne(`${API}/reservations/r1/status`);
    expect(req.request.body).toEqual({ status: 'CHECKED_IN' });
    req.flush({});
    await settle(fixture);
    http.expectOne(`${API}/reservations/r1/account`).flush(account('CHECKED_IN'));
    await settle(fixture);
    http.expectOne(`${API}/supplies/rooms/a`).flush(stock);
    http.expectOne((r) => r.url === `${API}/availability/rooms`).flush(rooms);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Reserva en curso');
  });

  it('una estadía finalizada solo muestra la cuenta y descarga el PDF', async () => {
    const fixture = await render(account('COMPLETED'));
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('select')).toBeNull();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    void fixture.componentInstance.downloadPdf();
    http.expectOne(`${API}/reservations/r1/account/pdf`).flush(new Blob(['%PDF']));
    await settle(fixture);
    expect(click).toHaveBeenCalled();
  });

  it('informa si la reserva no existe', async () => {
    const fixture = TestBed.createComponent(Stay);
    fixture.componentRef.setInput('id', 'nope');
    fixture.detectChanges();
    http.expectOne(`${API}/reservations/nope/account`).flush({ message: 'Reserva no encontrada' }, { status: 404, statusText: 'Not Found' });
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Reserva no encontrada');
  });
});

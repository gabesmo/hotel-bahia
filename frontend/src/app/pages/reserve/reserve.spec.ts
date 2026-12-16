import { settle } from '../../../testing/settle';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Reserve } from './reserve';

registerLocaleData(localeEsCo);
const API = 'http://localhost:3000';
const quote = { nights: 2, highSeasonNights: 0, baseAmount: 200000, surchargeAmount: 0, totalAmount: 200000 };
const doble = { id: 't1', name: 'Doble', description: '', capacity: 2, pricePerNight: 100000, amenities: [], images: [], availableRooms: 1, quote };

describe('Reserve', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Reserve],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: LOCALE_ID, useValue: 'es-CO' }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  async function render(params: Record<string, string>) {
    const fixture = TestBed.createComponent(Reserve);
    for (const [k, v] of Object.entries(params)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    return fixture;
  }

  it('sin tipo o fechas pide volver al catálogo', async () => {
    const fixture = await render({ type: 't1' });
    await settle(fixture);
    http.expectNone(() => true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Elige un tipo de habitación');
  });

  it('muestra el resumen, crea la reserva y enseña el código', async () => {
    const fixture = await render({ type: 't1', checkIn: '2027-03-01', checkOut: '2027-03-03', guests: '2' });
    http.expectOne((r) => r.url === `${API}/availability`).flush({ checkIn: '2027-03-01', checkOut: '2027-03-03', types: [doble] });
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Doble');
    expect(el.textContent).toMatch(/\$\s?200\.000/);

    void fixture.componentInstance.confirm();
    const req = http.expectOne(`${API}/reservations`);
    expect(req.request.body).toEqual({ roomTypeId: 't1', checkIn: '2027-03-01', checkOut: '2027-03-03', guests: 2 });
    req.flush({
      id: 'r1', code: 'HB-ABC234', status: 'PENDING', checkIn: '2027-03-01', checkOut: '2027-03-03', totalAmount: 200000,
      room: { number: '101', type: { name: 'Doble' } }, freeCancellationUntil: '2027-02-27T20:00:00.000Z',
    });
    await settle(fixture);
    expect(el.textContent).toContain('HB-ABC234');
    expect(el.textContent).toContain('Pendiente');
  });

  it('no deja confirmar si se pasa la capacidad y muestra el 409 de la API', async () => {
    const fixture = await render({ type: 't1', checkIn: '2027-03-01', checkOut: '2027-03-03' });
    http.expectOne((r) => r.url === `${API}/availability`).flush({ checkIn: '2027-03-01', checkOut: '2027-03-03', types: [doble] });
    await settle(fixture);
    const c = fixture.componentInstance;
    c.guestCount.set(3);
    expect(c.guestsValid()).toBe(false);
    c.guestCount.set(2);
    expect(c.guestsValid()).toBe(true);

    void c.confirm();
    http.expectOne(`${API}/reservations`).flush(
      { message: 'No hay habitaciones Doble disponibles en esas fechas' },
      { status: 409, statusText: 'Conflict' },
    );
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No hay habitaciones Doble disponibles');
  });
});

import { settle } from '../../../testing/settle';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Reservation } from '../../core/models';
import { MyReservations } from './my-reservations';

registerLocaleData(localeEsCo);
const API = 'http://localhost:3000/reservations';

function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1', code: 'HB-ABC234', status: 'PENDING', checkIn: '2027-03-01', checkOut: '2027-03-03', guests: 2, nights: 2,
    pricePerNight: 100000, baseAmount: 200000, surchargeAmount: 0, totalAmount: 200000, cancellationFee: 0,
    roomId: 'room1', room: { id: 'room1', number: '101', floor: 1, status: 'AVAILABLE', typeId: 't1', type: { name: 'Doble' } } as never,
    freeCancellationUntil: '2999-01-01T00:00:00.000Z', cancelledAt: null, createdAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('MyReservations', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MyReservations],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: LOCALE_ID, useValue: 'es-CO' }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => vi.restoreAllMocks());

  async function render(list: Reservation[]) {
    const fixture = TestBed.createComponent(MyReservations);
    fixture.detectChanges();
    http.expectOne(`${API}/mine`).flush(list);
    await settle(fixture);
    return fixture;
  }

  it('sin reservas invita a buscar una habitación', async () => {
    const fixture = await render([]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Aún no tienes reservas');
  });

  it('lista las reservas con su código, estado y plazo de cancelación', async () => {
    const fixture = await render([reservation(), reservation({ id: 'r2', code: 'HB-XYZ789', status: 'CANCELLED', cancellationFee: 100000, cancelledAt: '2027-02-28T10:00:00Z' })]);
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('HB-ABC234');
    expect(text).toContain('Pendiente');
    expect(text).toContain('Sin cargo hasta');
    expect(text).toContain('Cancelada');
    expect(text).toMatch(/cargo de \$\s?100\.000/);
    expect(fixture.nativeElement.querySelectorAll('.btn--danger')).toHaveLength(1);
    expect(text.match(/Descargar cuenta/g)).toHaveLength(2);
  });

  it('descarga la cuenta en PDF con el token de la sesión', async () => {
    const fixture = await render([reservation()]);
    const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cuenta');
    const button = [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent?.includes('Descargar')) as HTMLButtonElement;
    button.click();
    http.expectOne(`${API}/r1/account/pdf`).flush(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));
    await settle(fixture);
    expect(createUrl).toHaveBeenCalled();
    expect(save).toHaveBeenCalled();
  });

  it('avisa si la cuenta no se pudo descargar', async () => {
    const fixture = await render([reservation()]);
    void fixture.componentInstance.downloadAccount(reservation());
    http.expectOne(`${API}/r1/account/pdf`).flush(null, { status: 500, statusText: 'Error' });
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No se pudo descargar la cuenta');
  });

  it('avisa del cargo si ya pasó el plazo gratuito', async () => {
    const fixture = await render([reservation({ freeCancellationUntil: '2000-01-01T00:00:00.000Z' })]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('se cobra la primera noche');
  });

  it('cancela tras confirmar y actualiza la tarjeta', async () => {
    const fixture = await render([reservation()]);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    void fixture.componentInstance.cancel(fixture.componentInstance.reservations()[0]);
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('No tiene cargo'));
    http.expectOne(`${API}/r1/cancel`).flush(reservation({ status: 'CANCELLED', cancelledAt: '2027-02-01T00:00:00Z' }));
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Reserva HB-ABC234 cancelada');
    expect(text).toContain('sin cargo');
  });

  it('si el usuario se arrepiente no llama a la API', async () => {
    const fixture = await render([reservation()]);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await fixture.componentInstance.cancel(fixture.componentInstance.reservations()[0]);
    http.expectNone(`${API}/r1/cancel`);
  });
});

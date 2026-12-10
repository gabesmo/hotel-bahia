import { settle } from '../../../testing/settle';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Catalog } from './catalog';

registerLocaleData(localeEsCo);
const URL = 'http://localhost:3000/room-types';
const suite = {
  id: '1', name: 'Suite', description: 'Frente al mar', capacity: 4, pricePerNight: 450000,
  amenities: ['Jacuzzi'], images: ['https://example.com/a.jpg'],
};

describe('Catalog', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Catalog],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: LOCALE_ID, useValue: 'es-CO' }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  async function render() {
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    return fixture;
  }

  it('carga y muestra los tipos con precio en COP', async () => {
    const fixture = await render();
    http.expectOne(URL).flush([suite]);
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Suite');
    expect(text).toContain('Hasta 4 huéspedes');
    expect(text).toMatch(/\$\s?450\.000/);
    expect(text).toContain('Jacuzzi');
  });

  it('envía solo los filtros con valor', async () => {
    const fixture = await render();
    http.expectOne(URL).flush([]);
    fixture.componentInstance.form.setValue({ guests: 3, type: '  sui ', minPrice: null, maxPrice: 500000 });
    void fixture.componentInstance.search();
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.params.toString()).toBe('guests=3&type=sui&maxPrice=500000');
    req.flush([]);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No hay habitaciones');
  });

  it('valida el rango de precios sin llamar a la API', async () => {
    const fixture = await render();
    http.expectOne(URL).flush([]);
    fixture.componentInstance.form.patchValue({ minPrice: 500, maxPrice: 100 });
    await fixture.componentInstance.search();
    http.expectNone(URL);
    expect(fixture.componentInstance.priceRangeInvalid()).toBe(true);
  });

  it('muestra el mensaje de error de la API', async () => {
    const fixture = await render();
    http.expectOne(URL).flush({ message: ['guests must not be less than 1'] }, { status: 400, statusText: 'Bad Request' });
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('guests must not be less than 1');
  });
});

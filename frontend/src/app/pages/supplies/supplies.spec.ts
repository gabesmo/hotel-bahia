import { settle } from '../../../testing/settle';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';
import { LOCALE_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/auth.service';
import type { LowStockAlert, RoomStockLine, SupplyItem } from '../../core/models';
import { Supplies } from './supplies';

registerLocaleData(localeEsCo);
const API = 'http://localhost:3000';

const items: SupplyItem[] = [
  { id: 't', name: 'Toallas', kind: 'AMENITY', unitPrice: 0, lowStockThreshold: 2, defaultQuantity: 4 },
  { id: 'w', name: 'Agua', kind: 'MINIBAR', unitPrice: 6000, lowStockThreshold: 1, defaultQuantity: 4 },
];
const alerts: LowStockAlert[] = [{ roomId: 'a', roomNumber: '101', itemId: 't', itemName: 'Toallas', quantity: 1, lowStockThreshold: 2 }];
const stock: RoomStockLine[] = [
  { itemId: 't', name: 'Toallas', kind: 'AMENITY', unitPrice: 0, lowStockThreshold: 2, quantity: 1, low: true },
  { itemId: 'w', name: 'Agua', kind: 'MINIBAR', unitPrice: 6000, lowStockThreshold: 1, quantity: 4, low: false },
];

describe('Supplies', () => {
  let http: HttpTestingController;

  function setup(admin: boolean) {
    TestBed.configureTestingModule({
      imports: [Supplies],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LOCALE_ID, useValue: 'es-CO' },
        { provide: AuthService, useValue: { isAdmin: signal(admin) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  }

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  async function render(admin = true, lowStock: LowStockAlert[] = alerts) {
    setup(admin);
    const fixture = TestBed.createComponent(Supplies);
    fixture.detectChanges();
    http.expectOne(`${API}/supplies/low-stock`).flush(lowStock);
    http.expectOne((r) => r.url === `${API}/rooms`).flush([{ id: 'a', number: '101', type: { name: 'Doble' } }]);
    http.expectOne(`${API}/supplies/items`).flush(items);
    await settle(fixture);
    return fixture;
  }

  async function pickRoom(fixture: Awaited<ReturnType<typeof render>>) {
    void fixture.componentInstance.selectRoom('a');
    http.expectOne(`${API}/supplies/rooms/a`).flush(stock);
    await settle(fixture);
  }

  it('muestra las alertas, el catálogo y el formulario solo al administrador', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Existencias bajas (1)');
    expect(el.querySelector('.chip--alert')?.textContent).toContain('101 · Toallas: 1');
    expect(el.textContent).toContain('Agua');
    expect(el.querySelector('form[aria-label="Nuevo producto"]')).not.toBeNull();

    TestBed.resetTestingModule();
    const reception = (await render(false, [])).nativeElement as HTMLElement;
    expect(reception.textContent).toContain('dotación completa');
    expect(reception.querySelector('form[aria-label="Nuevo producto"]')).toBeNull();
  });

  it('al tocar una alerta abre las existencias de esa habitación', async () => {
    const fixture = await render();
    (fixture.nativeElement.querySelector('.chip--alert') as HTMLButtonElement).click();
    http.expectOne(`${API}/supplies/rooms/a`).flush(stock);
    await settle(fixture);
    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('tr.low');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Bajo');
  });

  it('repone existencias y actualiza las alertas', async () => {
    const fixture = await render();
    await pickRoom(fixture);
    void fixture.componentInstance.restock(stock[0], 4);
    const req = http.expectOne(`${API}/supplies/rooms/a/items/t`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ quantity: 4 });
    req.flush(stock.map((s) => (s.itemId === 't' ? { ...s, quantity: 4, low: false } : s)));
    await settle(fixture);
    http.expectOne(`${API}/supplies/low-stock`).flush([]);
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Toallas en la habitación 101: 4');
    expect(text).toContain('Existencias bajas (0)');
  });

  it('rechaza cantidades inválidas sin llamar a la API', async () => {
    const fixture = await render();
    await pickRoom(fixture);
    await fixture.componentInstance.restock(stock[0], Number.NaN);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('entero mayor o igual a 0');
  });

  it('el administrador crea un producto y se dota a las habitaciones', async () => {
    const fixture = await render();
    await pickRoom(fixture);
    const c = fixture.componentInstance;
    c.form.setValue({ name: ' Gaseosa ', kind: 'MINIBAR', unitPrice: 7000, defaultQuantity: 2, lowStockThreshold: 1 });
    void c.createItem();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/supplies/items`);
    expect(req.request.body.name).toBe('Gaseosa');
    req.flush({ id: 'g', ...req.request.body });
    await settle(fixture);
    http.expectOne(`${API}/supplies/low-stock`).flush(alerts);
    await settle(fixture);
    http.expectOne(`${API}/supplies/rooms/a`).flush(stock);
    await settle(fixture);
    expect(c.items().map((i) => i.name)).toEqual(['Toallas', 'Agua', 'Gaseosa']);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Producto Gaseosa agregado a todas las habitaciones');
    expect(c.form.value.name).toBe('');
  });

  it('muestra el error si el nombre ya existe', async () => {
    const fixture = await render();
    const c = fixture.componentInstance;
    c.form.patchValue({ name: 'Agua' });
    void c.createItem();
    http.expectOne(`${API}/supplies/items`).flush({ message: 'Ya existe un producto con ese nombre' }, { status: 409, statusText: 'Conflict' });
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Ya existe un producto con ese nombre');
    expect(c.form.value.name).toBe('Agua');
  });

  it('elegir "ninguna" habitación limpia la tabla sin pedir nada', async () => {
    const fixture = await render();
    await fixture.componentInstance.selectRoom('');
    expect(fixture.componentInstance.stock()).toEqual([]);
  });
});

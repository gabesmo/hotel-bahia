import { settle } from '../testing/settle';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  it('muestra la versión y el commit del frontend y de la API', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne('http://localhost:3000/version').flush({ version: '1.2.3', commit: 'abcdef1234567' });
    await settle(fixture);
    const footer = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="version-footer"]')!;
    expect(footer.textContent).toContain('Frontend v0.0.0-dev · local');
    expect(footer.textContent).toContain('API v1.2.3 · abcdef1');
  });

  it('indica cuando la API no responde', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne('http://localhost:3000/version').flush(null, { status: 0, statusText: 'Unknown' });
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('API no disponible');
  });

  it('sin sesión muestra "Ingresar" y oculta Inventario', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne('http://localhost:3000/version').flush({ version: '1', commit: 'x' });
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Ingresar');
    expect(text).not.toContain('Inventario');
  });
});

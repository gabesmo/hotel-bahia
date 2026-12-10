import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, type ActivatedRouteSnapshot, type RouterStateSnapshot, UrlTree } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { AuthService, tokenExpired } from './auth.service';
import { roleGuard } from './role.guard';
import type { Role, Session } from './models';

const API = 'http://localhost:3000';

function fakeJwt(expSecondsFromNow: number): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'HS256' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + expSecondsFromNow })}.firma`;
}

function session(role: Role, exp = 3600): Session {
  return { accessToken: fakeJwt(exp), user: { id: 'u1', email: 'a@b.co', name: 'Ana', role } };
}

function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
  });
  return {
    auth: TestBed.inject(AuthService),
    http: TestBed.inject(HttpClient),
    ctrl: TestBed.inject(HttpTestingController),
    router: TestBed.inject(Router),
  };
}

describe('tokenExpired', () => {
  it('detecta tokens vencidos, vigentes y mal formados', () => {
    expect(tokenExpired(fakeJwt(-10))).toBe(true);
    expect(tokenExpired(fakeJwt(60))).toBe(false);
    expect(tokenExpired('basura')).toBe(true);
  });
});

describe('AuthService', () => {
  beforeEach(() => localStorage.clear());

  it('login guarda la sesión y expone el rol', async () => {
    const { auth, ctrl } = setup();
    const promise = auth.login('a@b.co', 'secreta');
    const req = ctrl.expectOne(`${API}/auth/login`);
    expect(req.request.body).toEqual({ email: 'a@b.co', password: 'secreta' });
    req.flush(session('ADMIN'));
    await promise;
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.isAdmin()).toBe(true);
    expect(auth.isStaff()).toBe(true);
    expect(JSON.parse(localStorage.getItem('hb.session')!).user.role).toBe('ADMIN');
  });

  it('restaura una sesión vigente y descarta una vencida', () => {
    localStorage.setItem('hb.session', JSON.stringify(session('RECEPTIONIST')));
    expect(setup().auth.isStaff()).toBe(true);

    TestBed.resetTestingModule();
    localStorage.setItem('hb.session', JSON.stringify(session('ADMIN', -5)));
    expect(setup().auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('hb.session')).toBeNull();
  });

  it('logout limpia la sesión', () => {
    localStorage.setItem('hb.session', JSON.stringify(session('GUEST')));
    const { auth } = setup();
    auth.logout(false);
    expect(auth.user()).toBeNull();
    expect(localStorage.getItem('hb.session')).toBeNull();
  });
});

describe('authInterceptor', () => {
  beforeEach(() => localStorage.clear());

  it('adjunta el token solo a la API', () => {
    localStorage.setItem('hb.session', JSON.stringify(session('ADMIN')));
    const { http, ctrl } = setup();
    void firstValueFrom(http.get(`${API}/rooms`));
    void firstValueFrom(http.get('https://otro-sitio.com/x'));
    expect(ctrl.expectOne(`${API}/rooms`).request.headers.get('Authorization')).toMatch(/^Bearer /);
    expect(ctrl.expectOne('https://otro-sitio.com/x').request.headers.has('Authorization')).toBe(false);
  });

  it('cierra la sesión ante un 401 de la API', async () => {
    localStorage.setItem('hb.session', JSON.stringify(session('ADMIN')));
    const { http, ctrl, auth } = setup();
    const p = firstValueFrom(http.get(`${API}/rooms`)).catch(() => 'error');
    ctrl.expectOne(`${API}/rooms`).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await p).toBe('error');
    expect(auth.isLoggedIn()).toBe(false);
  });
});

describe('roleGuard', () => {
  beforeEach(() => localStorage.clear());
  const run = (roles: Role[]) =>
    TestBed.runInInjectionContext(() =>
      roleGuard(...roles)({} as ActivatedRouteSnapshot, { url: '/inventario' } as RouterStateSnapshot),
    );

  it('sin sesión redirige al login con returnUrl', () => {
    const { router } = setup();
    const result = run(['ADMIN']) as UrlTree;
    expect(router.serializeUrl(result)).toBe('/login?returnUrl=%2Finventario');
  });

  it('permite el rol correcto y devuelve al inicio a los demás', () => {
    localStorage.setItem('hb.session', JSON.stringify(session('GUEST')));
    const { router } = setup();
    expect(router.serializeUrl(run(['ADMIN']) as UrlTree)).toBe('/');
    expect(run(['GUEST'])).toBe(true);
  });
});

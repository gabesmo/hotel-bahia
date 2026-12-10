import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AppConfigService } from './app-config.service';
import type { Role, Session } from './models';

const STORAGE_KEY = 'hb.session';

/** Lee `exp` del JWT (sin verificar: la verificación la hace la API). */
export function tokenExpired(token: string, now = Date.now()): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' && payload.exp * 1000 <= now;
  } catch {
    return true;
  }
}

function readStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (!session?.accessToken || !session.user || tokenExpired(session.accessToken)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(AppConfigService);
  private readonly router = inject(Router);

  private readonly session = signal<Session | null>(readStoredSession());
  readonly user = computed(() => this.session()?.user ?? null);
  readonly isLoggedIn = computed(() => this.session() !== null);
  readonly isStaff = computed(() => this.hasRole('ADMIN', 'RECEPTIONIST'));
  readonly isAdmin = computed(() => this.hasRole('ADMIN'));

  token(): string | null {
    return this.session()?.accessToken ?? null;
  }

  hasRole(...roles: Role[]): boolean {
    const role = this.session()?.user.role;
    return !!role && roles.includes(role);
  }

  async login(email: string, password: string): Promise<Session> {
    const session = await firstValueFrom(
      this.http.post<Session>(`${this.config.apiUrl}/auth/login`, { email, password }),
    );
    this.store(session);
    return session;
  }

  async register(name: string, email: string, password: string): Promise<Session> {
    const session = await firstValueFrom(
      this.http.post<Session>(`${this.config.apiUrl}/auth/register`, { name, email, password }),
    );
    this.store(session);
    return session;
  }

  logout(redirect = true): void {
    localStorage.removeItem(STORAGE_KEY);
    this.session.set(null);
    if (redirect) void this.router.navigateByUrl('/');
  }

  private store(session: Session): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    this.session.set(session);
  }
}

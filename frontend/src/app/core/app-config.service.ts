import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/**
 * Configuración en tiempo de ejecución, leída de /build-info.json.
 * El pipeline sobrescribe ese archivo al publicar: así la misma build sirve para
 * cualquier entorno y el sitio muestra la versión y el commit que realmente corren.
 */
export interface BuildInfo {
  version: string;
  commit: string;
  apiUrl: string;
}

const DEFAULTS: BuildInfo = { version: '0.0.0-dev', commit: 'local', apiUrl: 'http://localhost:3000' };

@Injectable({ providedIn: 'root' })
export class AppConfigService {
  // HttpBackend evita los interceptores (todavía no conocemos la URL de la API).
  private readonly http = new HttpClient(inject(HttpBackend));
  readonly info = signal<BuildInfo>(DEFAULTS);

  async load(): Promise<void> {
    try {
      const loaded = await firstValueFrom(this.http.get<Partial<BuildInfo>>('build-info.json'));
      this.info.set({ ...DEFAULTS, ...loaded });
    } catch {
      // Sin archivo (p. ej. en pruebas) se usan los valores por defecto.
    }
  }

  get apiUrl(): string {
    return this.info().apiUrl.replace(/\/+$/, '');
  }
}

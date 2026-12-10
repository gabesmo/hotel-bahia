import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { apiErrorMessage } from '../../core/models';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card auth-card">
      <h1>{{ mode() === 'login' ? 'Iniciar sesión' : 'Crear cuenta' }}</h1>
      <form [formGroup]="form" (ngSubmit)="submit()">
        @if (mode() === 'register') {
          <label>
            Nombre
            <input type="text" formControlName="name" autocomplete="name" />
          </label>
        }
        <label>
          Correo
          <input type="email" formControlName="email" autocomplete="email" />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            formControlName="password"
            [attr.autocomplete]="mode() === 'login' ? 'current-password' : 'new-password'"
          />
        </label>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
        <button type="submit" class="btn btn--primary" [disabled]="loading()">
          {{ mode() === 'login' ? 'Entrar' : 'Registrarme' }}
        </button>
      </form>
      <button type="button" class="link" (click)="toggle()">
        {{ mode() === 'login' ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Inicia sesión' }}
      </button>
    </section>
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);

  readonly mode = signal<'login' | 'register'>('login');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    name: [''],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  toggle(): void {
    this.mode.update((m) => (m === 'login' ? 'register' : 'login'));
    this.error.set(null);
  }

  async submit(): Promise<void> {
    const { name, email, password } = this.form.getRawValue();
    if (this.form.invalid) {
      this.error.set('Ingresa un correo válido y tu contraseña');
      return;
    }
    if (this.mode() === 'register' && (name.trim().length < 2 || password.length < 8)) {
      this.error.set('El nombre es obligatorio y la contraseña debe tener al menos 8 caracteres');
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      const session =
        this.mode() === 'login'
          ? await this.auth.login(email, password)
          : await this.auth.register(name.trim(), email, password);
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      const fallback = session.user.role === 'GUEST' ? '/' : '/inventario';
      // Solo rutas internas: evita redirecciones abiertas a otros dominios.
      const target = returnUrl?.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : fallback;
      await this.router.navigateByUrl(target);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo iniciar sesión'));
    } finally {
      this.loading.set(false);
    }
  }
}

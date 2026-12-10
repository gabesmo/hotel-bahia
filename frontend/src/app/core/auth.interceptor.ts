import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AppConfigService } from './app-config.service';
import { AuthService } from './auth.service';

/** Adjunta el JWT solo a peticiones hacia nuestra API y cierra sesión si expira (401). */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const apiUrl = inject(AppConfigService).apiUrl;
  const token = auth.token();
  const toApi = req.url.startsWith(`${apiUrl}/`);
  const isLogin = req.url.endsWith('/auth/login');

  const request = token && toApi ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && toApi && token && !isLogin) {
        auth.logout();
      }
      return throwError(() => error);
    }),
  );
};

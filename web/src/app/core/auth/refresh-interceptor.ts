import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { Auth } from './auth';

// a 401 from these means a wrong password or a used refresh token, which a refresh can't fix
const NO_RETRY = ['/api/v1/auth/login', '/api/v1/auth/refresh'];

// runs after tokenInterceptor, so a request that sent a token has the header here
export const refreshInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const router = inject(Router);
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || !req.headers.has('x-access-token') || NO_RETRY.includes(req.url)) {
        return throwError(() => err);
      }
      return auth.refresh().pipe(
        catchError(() => {
          router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
          return throwError(() => err);
        }),
        switchMap((token) => next(req.clone({ setHeaders: { 'x-access-token': token } }))),
      );
    }),
  );
};

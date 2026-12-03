import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { ErrorMessage } from './error-message';

const NO_ANSWER = 'Knight is not answering, so try again in a moment';

// pages show the API's 4xx messages themselves; no answer or a server fault goes here
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const errorMessage = inject(ErrorMessage);
  return next(req).pipe(
    tap({
      error: (err: HttpErrorResponse) => {
        if (err.status === 0 || err.status >= 500) {
          errorMessage.show(err.error?.error ?? NO_ANSWER);
        }
      },
    }),
  );
};

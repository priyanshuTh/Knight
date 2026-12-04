import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { Auth } from './core/auth/auth';
import { errorInterceptor } from './core/errors/error-interceptor';
import { refreshInterceptor } from './core/auth/refresh-interceptor';
import { tokenInterceptor } from './core/auth/token-interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // route parameters such as :cveId arrive as component inputs
    provideRouter(routes, withComponentInputBinding()),
    // errors first, so it sees the final result after any refresh and retry
    provideHttpClient(withInterceptors([errorInterceptor, tokenInterceptor, refreshInterceptor])),
    // restore a saved session before the first route loads
    provideAppInitializer(() => inject(Auth).restore()),
  ],
};

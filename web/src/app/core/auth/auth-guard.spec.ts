import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  RouterStateSnapshot,
} from '@angular/router';
import { Auth, User } from './auth';
import { authGuard } from './auth-guard';

describe('authGuard', () => {
  const user = signal<User | null>(null);

  const executeGuard: CanActivateFn = (...guardParameters) =>
    TestBed.runInInjectionContext(() => authGuard(...guardParameters));

  // the guard only reads state.url
  const visit = (url: string) =>
    executeGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot);

  beforeEach(() => {
    user.set(null);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Auth, useValue: { user } }],
    });
  });

  it('should send guests to log in, then back to the page they asked for', () => {
    expect(String(visit('/my/software'))).toBe('/login?returnUrl=%2Fmy%2Fsoftware');
  });

  it('should let members in', () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    expect(visit('/my/software')).toBe(true);
  });
});

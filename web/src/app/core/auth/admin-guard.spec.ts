import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  RouterStateSnapshot,
} from '@angular/router';
import { adminGuard } from './admin-guard';
import { Auth, User } from './auth';

describe('adminGuard', () => {
  const user = signal<User | null>(null);
  const isAdmin = signal(false);
  const aoife: User = {
    username: 'aoife',
    name: 'Aoife',
    email: 'aoife@example.com',
    admin: false,
  };

  const executeGuard: CanActivateFn = (...guardParameters) =>
    TestBed.runInInjectionContext(() => adminGuard(...guardParameters));

  // the guard only reads state.url
  const visit = (url: string) =>
    executeGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot);

  beforeEach(() => {
    user.set(null);
    isAdmin.set(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Auth, useValue: { user, isAdmin } }],
    });
  });

  it('should send guests to log in, then back to the page they asked for', () => {
    expect(String(visit('/admin'))).toBe('/login?returnUrl=%2Fadmin');
  });

  it('should turn away members who are not admins', () => {
    user.set(aoife);
    expect(String(visit('/admin'))).toBe('/denied');
  });

  it('should let admins in', () => {
    user.set({ ...aoife, admin: true });
    isAdmin.set(true);
    expect(visit('/admin')).toBe(true);
  });
});

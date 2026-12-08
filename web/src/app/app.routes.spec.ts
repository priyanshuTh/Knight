import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { Auth, User } from './core/auth/auth';

describe('routes', () => {
  const user = signal<User | null>(null);
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    user.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: Auth,
          useValue: { user, isAdmin: computed(() => user()?.admin === true), logout: vi.fn() },
        },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  it('should send a guest from My software to log in', async () => {
    await harness.navigateByUrl('/my/software');

    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fmy%2Fsoftware');
  });

  it('should send a guest from Am I affected? to log in', async () => {
    await harness.navigateByUrl('/my/exposure');

    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fmy%2Fexposure');
  });

  it('should send a guest from Fixed to log in', async () => {
    await harness.navigateByUrl('/my/fixed');

    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fmy%2Ffixed');
  });

  it('should send a guest from Alerts to log in', async () => {
    await harness.navigateByUrl('/my/alerts');

    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fmy%2Falerts');
  });

  it('should send a guest from their account to log in', async () => {
    await harness.navigateByUrl('/account');

    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Faccount');
  });

  it('should send a member from the admin users to access denied', async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await harness.navigateByUrl('/admin/users');

    expect(TestBed.inject(Router).url).toBe('/denied');
  });

  it("should send a member from a user's details to access denied", async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await harness.navigateByUrl('/admin/users/6ae0e5fce82f7e034228eb11');

    expect(TestBed.inject(Router).url).toBe('/denied');
  });

  it('should send a member from adding a vulnerability to access denied', async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await harness.navigateByUrl('/admin/vulnerabilities/new');

    expect(TestBed.inject(Router).url).toBe('/denied');
  });

  it('should send a member from editing a vulnerability to access denied', async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await harness.navigateByUrl('/admin/vulnerabilities/CVE-2021-44228/edit');

    expect(TestBed.inject(Router).url).toBe('/denied');
  });

  it('should send a member from the CPE names to access denied', async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await harness.navigateByUrl('/admin/cpe-names');

    expect(TestBed.inject(Router).url).toBe('/denied');
  });

  it('should open My software for a member', async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await harness.navigateByUrl('/my/software');

    expect(TestBed.inject(Router).url).toBe('/my/software');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('My software');
    expect(TestBed.inject(Title).getTitle()).toBe('My software · Knight');
  });

  it('should open the password reset pages for a guest', async () => {
    await harness.navigateByUrl('/forgot-password');
    expect(TestBed.inject(Title).getTitle()).toBe('Forgot your password? · Knight');

    await harness.navigateByUrl('/reset-password');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Choose a new password',
    );
    expect(TestBed.inject(Title).getTitle()).toBe('Choose a new password · Knight');
  });

  it('should open Find my software for a guest', async () => {
    await harness.navigateByUrl('/find-my-software');

    expect(TestBed.inject(Router).url).toBe('/find-my-software');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Find my software',
    );
    expect(TestBed.inject(Title).getTitle()).toBe('Find my software · Knight');
  });

  it('should open Statistics for a guest', async () => {
    await harness.navigateByUrl('/stats');

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Statistics');
    expect(TestBed.inject(Title).getTitle()).toBe('Statistics · Knight');
  });
});

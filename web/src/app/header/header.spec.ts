import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AlertCount } from '../core/alerts/alert-count';
import { Auth, User } from '../core/auth/auth';
import { Header } from './header';

describe('Header', () => {
  const user = signal<User | null>(null);
  const isAdmin = signal(false);
  const alerts = signal(0);
  let fixture: ComponentFixture<Header>;
  let page: HTMLElement;

  const labels = () =>
    Array.from(page.querySelectorAll('a, button'), (el) => el.textContent?.trim());

  beforeEach(async () => {
    user.set(null);
    isAdmin.set(false);
    alerts.set(0);
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        provideRouter([]),
        { provide: Auth, useValue: { user, isAdmin, logout: vi.fn() } },
        { provide: AlertCount, useValue: { total: alerts } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Header);
    page = fixture.nativeElement;
  });

  it('should show the crest beside the name, as a decoration', async () => {
    await fixture.whenStable();
    const brand = page.querySelector('.navbar-brand')!;
    expect(brand.textContent?.trim()).toBe('KNIGHT');
    expect(brand.querySelector('img')?.getAttribute('src')).toBe('media/knight-crest.png');
    expect(brand.querySelector('img')?.getAttribute('alt')).toBe('');
  });

  it('should offer Log in and Register to guests', async () => {
    await fixture.whenStable();
    expect(labels()).toContain('Log in');
    expect(labels()).toContain('Register');
    expect(labels()).toContain('Statistics');
    expect(labels()).not.toContain('My software');
    expect(labels()).not.toContain('Am I affected?');
    expect(labels()).not.toContain('Alerts');
    expect(labels()).not.toContain('Admin');
  });

  it('should show the username and Log out to members', async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await fixture.whenStable();
    expect(page.querySelector('a[href="/account"]')?.textContent).toBe('aoife (your account)');
    expect(labels()).toContain('Log out');
    expect(labels()).toContain('My software');
    expect(labels()).toContain('Am I affected?');
    expect(labels()).toContain('Alerts');
    expect(labels()).not.toContain('Register');
    expect(labels()).not.toContain('Admin');
  });

  it('should log a member out and go to the home page', async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await fixture.whenStable();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Log out')!.click();

    expect(TestBed.inject(Auth).logout).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it("should show how many alerts a member hasn't dismissed", async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    alerts.set(3);
    await fixture.whenStable();

    const link = page.querySelector('a[href="/my/alerts"]');
    expect(link?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Alerts 3 new');
    expect(link?.querySelector('.badge')).not.toBeNull();
  });

  it('should show the Admin link to admins', async () => {
    user.set({ username: 'admin', name: 'Admin', email: 'admin@example.com', admin: true });
    isAdmin.set(true);
    await fixture.whenStable();
    expect(labels()).toContain('Admin');
  });
});

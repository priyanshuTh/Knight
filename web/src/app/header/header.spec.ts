import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AlertCount } from '../core/alerts/alert-count';
import { Auth, User } from '../core/auth/auth';
import { OverdueCount } from '../core/exposure/overdue-count';
import { Header } from './header';

@Component({ template: '' })
class Blank {}

describe('Header', () => {
  const user = signal<User | null>(null);
  const isAdmin = signal(false);
  const alerts = signal(0);
  const overdue = signal(0);
  const aoife: User = {
    username: 'aoife',
    name: 'Aoife',
    email: 'aoife@example.com',
    admin: false,
  };
  let fixture: ComponentFixture<Header>;
  let page: HTMLElement;

  const labels = () =>
    Array.from(page.querySelectorAll('a, button'), (el) => el.textContent?.trim());
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();

  beforeEach(async () => {
    user.set(null);
    isAdmin.set(false);
    alerts.set(0);
    overdue.set(0);
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        provideRouter([
          { path: 'my/software', component: Blank },
          { path: 'vulnerabilities', component: Blank },
        ]),
        { provide: Auth, useValue: { user, isAdmin, logout: vi.fn() } },
        { provide: AlertCount, useValue: { total: alerts } },
        { provide: OverdueCount, useValue: { total: overdue } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Header);
    page = fixture.nativeElement;
    document.body.appendChild(page);
  });

  afterEach(() => page.remove());

  function myKnight(): HTMLButtonElement {
    return [...page.querySelectorAll('button')].find((b) =>
      b.textContent?.trim().startsWith('My Knight'),
    )!;
  }

  const menu = () => page.querySelector('#my-knight')!;

  async function openMenu(): Promise<void> {
    user.set(aoife);
    await fixture.whenStable();
    myKnight().click();
    await fixture.whenStable();
  }

  async function escape(from: Element): Promise<void> {
    from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
  }

  it('should show the crest beside the name, as a decoration', async () => {
    await fixture.whenStable();
    const brand = page.querySelector('.navbar-brand')!;
    expect(brand.textContent?.trim()).toBe('KNIGHT');
    expect(brand.querySelector('img')?.getAttribute('src')).toBe('media/knight-crest.png');
    expect(brand.querySelector('img')?.getAttribute('alt')).toBe('');
  });

  it('should offer Find my software, Log in and Register to guests', async () => {
    await fixture.whenStable();
    expect(page.querySelector('a.nav-link[href="/find-my-software"]')?.textContent).toBe(
      'Find my software',
    );
    expect(labels()).toContain('Log in');
    expect(labels()).toContain('Register');
    expect(labels()).toContain('Statistics');
    expect(labels()).not.toContain('My Knight');
    expect(labels()).not.toContain('My software');
    expect(labels()).not.toContain('Am I affected?');
    expect(labels()).not.toContain('Alerts');
    expect(labels()).not.toContain('Admin');
  });

  it('should show the username and Log out to members', async () => {
    user.set(aoife);
    await fixture.whenStable();
    expect(page.querySelector('a[href="/account"]')?.textContent).toBe('aoife (your account)');
    expect(labels()).toContain('Log out');
    expect(labels()).not.toContain('Register');
    expect(labels()).not.toContain('Admin');
  });

  it("should keep a member's own pages in the My Knight menu", async () => {
    user.set(aoife);
    await fixture.whenStable();
    expect(myKnight().getAttribute('aria-expanded')).toBe('false');
    expect(myKnight().getAttribute('aria-controls')).toBe('my-knight');
    expect(menu().classList).not.toContain('show');

    myKnight().click();
    await fixture.whenStable();

    expect(myKnight().getAttribute('aria-expanded')).toBe('true');
    expect(menu().classList).toContain('show');
    expect([...menu().querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/my/exposure',
      '/my/software',
      '/find-my-software',
      '/my/fixed',
      '/my/alerts',
    ]);
    expect(text(menu())).toBe('Am I affected? My software Find my software Fixed Alerts');

    myKnight().click();
    await fixture.whenStable();
    expect(menu().classList).not.toContain('show');
  });

  it('should close the menu with Escape and put focus back on its button', async () => {
    await openMenu();
    const link = menu().querySelector('a')!;
    link.focus();

    await escape(link);

    expect(menu().classList).not.toContain('show');
    expect(document.activeElement).toBe(myKnight());
  });

  // a link to the page already open doesn't navigate, so the click itself has to close it
  it('should close the menu when a link in it is followed, even to this page', async () => {
    await TestBed.inject(Router).navigateByUrl('/my/software');
    await openMenu();

    menu().querySelector<HTMLAnchorElement>('a[href="/my/software"]')!.click();
    await fixture.whenStable();

    expect(menu().classList).not.toContain('show');
  });

  it('should close both menus when the page changes', async () => {
    await openMenu();
    page.querySelector<HTMLButtonElement>('button[aria-label="Menu"]')!.click();
    await fixture.whenStable();

    await TestBed.inject(Router).navigateByUrl('/vulnerabilities');
    await fixture.whenStable();

    expect(menu().classList).not.toContain('show');
    expect(page.querySelector('#site-nav')!.classList).not.toContain('show');
  });

  it('should close the menu on a click elsewhere, but not on one inside it', async () => {
    await openMenu();

    menu().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.whenStable();
    expect(menu().classList).toContain('show');

    document.body.click();
    await fixture.whenStable();
    expect(menu().classList).not.toContain('show');
  });

  it('should close the menu when Tab leaves it', async () => {
    await openMenu();
    const last = [...menu().querySelectorAll('a')].at(-1)!;
    const account = page.querySelector('a[href="/account"]')!;

    last.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: account }));
    await fixture.whenStable();

    expect(menu().classList).not.toContain('show');
  });

  it('should show My Knight as the current place on its pages', async () => {
    user.set(aoife);
    await fixture.whenStable();
    const menuItem = myKnight().parentElement!;
    expect(menuItem.classList).not.toContain('current');

    await TestBed.inject(Router).navigateByUrl('/my/software');
    await fixture.whenStable();
    expect(menuItem.classList).toContain('current');

    await TestBed.inject(Router).navigateByUrl('/vulnerabilities');
    await fixture.whenStable();
    expect(menuItem.classList).not.toContain('current');
  });

  it('should show how many rows are overdue, on the menu and on Am I affected?', async () => {
    user.set(aoife);
    overdue.set(3);
    await fixture.whenStable();

    expect(text(myKnight())).toBe('My Knight 3 overdue');
    expect(myKnight().querySelector('.badge')?.classList).toContain('text-bg-danger');
    expect(text(page.querySelector('a[href="/my/exposure"]'))).toBe('Am I affected? 3 overdue');
  });

  it("should show how many alerts a member hasn't dismissed", async () => {
    user.set(aoife);
    alerts.set(3);
    await fixture.whenStable();

    const link = page.querySelector('a[href="/my/alerts"]');
    expect(text(link)).toBe('Alerts 3 new');
    expect(link?.querySelector('.badge')).not.toBeNull();
    expect(text(myKnight())).toBe('My Knight 3 new alerts');
  });

  it('should open and close the links on a phone with the Menu button', async () => {
    await TestBed.inject(Router).navigateByUrl('/vulnerabilities');
    await fixture.whenStable();
    const toggler = page.querySelector<HTMLButtonElement>('button[aria-label="Menu"]')!;
    const links = page.querySelector('#site-nav')!;
    expect(toggler.getAttribute('aria-controls')).toBe('site-nav');
    expect(toggler.getAttribute('aria-expanded')).toBe('false');

    toggler.click();
    await fixture.whenStable();
    expect(toggler.getAttribute('aria-expanded')).toBe('true');
    expect(links.classList).toContain('show');

    const login = links.querySelector('a[href="/login"]')!;
    await escape(login);
    expect(links.classList).not.toContain('show');
    expect(document.activeElement).toBe(toggler);

    toggler.click();
    await fixture.whenStable();
    links.querySelector<HTMLAnchorElement>('a[href="/vulnerabilities"]')!.click();
    await fixture.whenStable();
    expect(links.classList).not.toContain('show');
  });

  it('should log a member out and go to the home page', async () => {
    user.set(aoife);
    await fixture.whenStable();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Log out')!.click();

    expect(TestBed.inject(Auth).logout).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('should show the Admin link to admins', async () => {
    user.set({ username: 'admin', name: 'Admin', email: 'admin@example.com', admin: true });
    isAdmin.set(true);
    await fixture.whenStable();
    expect(labels()).toContain('Admin');
  });
});

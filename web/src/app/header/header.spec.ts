import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth, User } from '../core/auth/auth';
import { Header } from './header';

describe('Header', () => {
  const user = signal<User | null>(null);
  const isAdmin = signal(false);
  let fixture: ComponentFixture<Header>;
  let page: HTMLElement;

  const labels = () =>
    Array.from(page.querySelectorAll('a, button'), (el) => el.textContent?.trim());

  beforeEach(async () => {
    user.set(null);
    isAdmin.set(false);
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        provideRouter([]),
        { provide: Auth, useValue: { user, isAdmin, logout: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Header);
    page = fixture.nativeElement;
  });

  it('should offer Log in and Register to guests', async () => {
    await fixture.whenStable();
    expect(labels()).toContain('Log in');
    expect(labels()).toContain('Register');
    expect(labels()).toContain('Statistics');
    expect(labels()).not.toContain('My software');
    expect(labels()).not.toContain('Am I affected?');
    expect(labels()).not.toContain('Admin');
  });

  it('should show the username and Log out to members', async () => {
    user.set({ username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false });
    await fixture.whenStable();
    expect(page.textContent).toContain('aoife');
    expect(labels()).toContain('Log out');
    expect(labels()).toContain('My software');
    expect(labels()).toContain('Am I affected?');
    expect(labels()).not.toContain('Register');
    expect(labels()).not.toContain('Admin');
  });

  it('should show the Admin link to admins', async () => {
    user.set({ username: 'admin', name: 'Admin', email: 'admin@example.com', admin: true });
    isAdmin.set(true);
    await fixture.whenStable();
    expect(labels()).toContain('Admin');
  });
});

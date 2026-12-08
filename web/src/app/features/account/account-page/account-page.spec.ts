import { HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { UserRecord } from '../../../shared/models/user';
import { EmailForm } from '../email-form/email-form';
import { AccountPage } from './account-page';

describe('AccountPage', () => {
  let fixture: ComponentFixture<AccountPage>;
  let http: HttpTestingController;
  let page: HTMLElement;
  const ME = '/api/v1/auth/me';

  const aoife: UserRecord = {
    _id: '6ae0e5fce82f7e034228eb11',
    username: 'aoife',
    name: 'Aoife Murphy',
    email: 'aoife@example.com',
    admin: false,
    created_at: '2026-08-26',
    email_alerts: true,
    assets: [],
    fixed: [],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AccountPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AccountPage);
    page = fixture.nativeElement;
  });

  afterEach(() => http.verify());

  async function load(me: UserRecord): Promise<void> {
    TestBed.tick();
    http.expectOne((req) => req.url === ME && req.method === 'GET').flush(me);
    await fixture.whenStable();
  }

  function alertsSwitch(): HTMLInputElement {
    return page.querySelector<HTMLInputElement>('#email-alerts')!;
  }

  function flip(): void {
    alertsSwitch().click();
    // a browser draws the saving switch before any reply can come
    fixture.detectChanges();
  }

  // the reply is handled a few steps after it lands, so let those run, then wait
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  it('should say it is loading until the account arrives', async () => {
    TestBed.tick();
    // whenStable would wait for the reply, so render the loading page now
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading…');
    expect(page.querySelector('[role="status"] app-loader img')).not.toBeNull();

    await load(aoife);
    expect(page.querySelector('[role="status"]')?.textContent).not.toContain('Loading…');
    expect(page.querySelector('[role="status"] app-loader')).toBeNull();
  });

  it('should show the account details', async () => {
    await load(aoife);

    const facts = [...page.querySelectorAll('dd')].map((dd) => dd.textContent!.trim());
    expect(facts).toEqual(['Aoife Murphy', 'aoife', 'aoife@example.com', '2026-08-26', 'Member']);
    expect(page.querySelector('app-password-form')).not.toBeNull();
  });

  it('should show the new email once it is changed', async () => {
    await load(aoife);

    const emailForm = fixture.debugElement.query(By.directive(EmailForm));
    (emailForm.componentInstance as EmailForm).changed.emit('aoife@knight.test');
    TestBed.tick();
    http
      .expectOne((req) => req.url === ME && req.method === 'GET')
      .flush({ ...aoife, email: 'aoife@knight.test' });
    await settle();

    expect(page.querySelectorAll('dd')[2].textContent?.trim()).toBe('aoife@knight.test');
  });

  it('should show whether alert emails are on', async () => {
    await load({ ...aoife, email_alerts: false });
    expect(alertsSwitch().checked).toBe(false);
    expect(alertsSwitch().getAttribute('role')).toBe('switch');
  });

  it('should count alert emails as on for an account older than them', async () => {
    const older: UserRecord = { ...aoife };
    delete older.email_alerts;
    await load(older);

    expect(alertsSwitch().checked).toBe(true);
  });

  it('should turn alert emails off and say so', async () => {
    await load(aoife);

    flip();
    expect(alertsSwitch().disabled).toBe(true);
    const request = http.expectOne((req) => req.url === ME && req.method === 'PATCH');
    expect((request.request.body as HttpParams).get('email_alerts')).toBe('false');
    request.flush({ email_alerts: false });
    await settle();

    expect(alertsSwitch().checked).toBe(false);
    expect(alertsSwitch().disabled).toBe(false);
    expect(page.textContent).toContain('Alert emails are off.');
    expect(document.activeElement?.id).toBe('email-alerts');
  });

  it('should turn alert emails back on', async () => {
    await load({ ...aoife, email_alerts: false });

    flip();
    const request = http.expectOne((req) => req.url === ME && req.method === 'PATCH');
    expect((request.request.body as HttpParams).get('email_alerts')).toBe('true');
    request.flush({ email_alerts: true });
    await settle();

    expect(alertsSwitch().checked).toBe(true);
    expect(page.textContent).toContain('Alert emails are on.');
  });

  it('should put the switch back when saving fails', async () => {
    await load(aoife);

    flip();
    http
      .expectOne((req) => req.url === ME && req.method === 'PATCH')
      .flush({ error: 'too many requests' }, { status: 429, statusText: 'Too Many Requests' });
    await settle();

    expect(alertsSwitch().checked).toBe(true);
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('too many requests');
    expect(page.textContent).not.toContain('Alert emails are off.');
  });

  it('should offer to try again when the account does not load', async () => {
    TestBed.tick();
    http
      .expectOne((req) => req.url === ME && req.method === 'GET')
      .flush({ error: 'down' }, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();
    expect(page.textContent).toContain("Knight couldn't load your account.");

    [...page.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Try again')!
      .click();
    await load(aoife);

    expect(page.querySelectorAll('dd').length).toBe(5);
  });
});

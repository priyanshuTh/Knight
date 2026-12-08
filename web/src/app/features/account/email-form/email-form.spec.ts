import { HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EmailForm } from './email-form';

describe('EmailForm', () => {
  let fixture: ComponentFixture<EmailForm>;
  let http: HttpTestingController;
  let page: HTMLElement;
  const changed = vi.fn();
  const CHANGE = '/api/v1/auth/me/email';
  const CONFIRM = '/api/v1/auth/me/email/confirm';
  const NEW_EMAIL = 'aoife@knight.test';

  beforeEach(async () => {
    changed.mockClear();
    await TestBed.configureTestingModule({
      imports: [EmailForm],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EmailForm);
    fixture.componentInstance.changed.subscribe(changed);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  async function type(id: string, text: string): Promise<void> {
    const input = page.querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  }

  function button(id: string): HTMLButtonElement {
    return page.querySelector<HTMLButtonElement>(`#${id}`)!;
  }

  function press(id: string): void {
    button(id).click();
    // a browser draws the sending form before any reply can come
    fixture.detectChanges();
  }

  // the reply is handled a few steps after it lands, so let those run, then wait
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  function errorFor(id: string): string {
    return page.querySelector(`#${id}-error`)!.textContent!.trim();
  }

  async function askForCode(): Promise<void> {
    await type('new-email', NEW_EMAIL);
    await type('email-password', 'a-long-enough-password');
    press('send-code');
    http.expectOne(CHANGE).flush({ message: 'sent' }, { status: 202, statusText: 'Accepted' });
    await settle();
  }

  it('should say what each empty field needs and send nothing', async () => {
    press('send-code');
    await fixture.whenStable();

    expect(errorFor('new-email')).toBe('Enter your new email address');
    expect(errorFor('email-password')).toBe('Enter your password');
    http.expectNone(CHANGE);
  });

  it('should ask for a real email address', async () => {
    await type('new-email', 'aoife at knight');

    expect(errorFor('new-email')).toBe('Enter an email address like name@example.com');
  });

  it('should send the new address and password, then ask for the code', async () => {
    await type('new-email', NEW_EMAIL);
    await type('email-password', 'a-long-enough-password');
    press('send-code');
    expect(button('send-code').textContent?.trim()).toBe('Sending…');
    expect(button('send-code').classList).toContain('sending');

    const request = http.expectOne(CHANGE);
    expect(request.request.method).toBe('PUT');
    const body = request.request.body as HttpParams;
    expect(body.get('email')).toBe(NEW_EMAIL);
    expect(body.get('password')).toBe('a-long-enough-password');
    request.flush({ message: 'sent' }, { status: 202, statusText: 'Accepted' });
    await settle();

    expect(page.querySelector('form')?.textContent).toContain(
      `Knight sent a code to ${NEW_EMAIL}.`,
    );
    expect(page.querySelector('#email-password')).toBeNull();
    expect(document.activeElement?.id).toBe('email-code');
  });

  it('should show why the API refused the new address and keep it', async () => {
    await type('new-email', NEW_EMAIL);
    await type('email-password', 'a-long-enough-password');
    button('send-code').focus();
    press('send-code');
    // a browser takes focus off a button once it is disabled
    button('send-code').blur();
    http
      .expectOne(CHANGE)
      .flush(
        { error: 'that email is already registered' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'that email is already registered',
    );
    expect(page.querySelector<HTMLInputElement>('#new-email')!.value).toBe(NEW_EMAIL);
    expect(document.activeElement?.id).toBe('send-code');
  });

  it('should only send a 6 digit code', async () => {
    await askForCode();

    await type('email-code', '12345');
    press('confirm-code');
    await fixture.whenStable();

    expect(errorFor('email-code')).toBe('The code is the 6 digits in the email');
    http.expectNone(CONFIRM);
  });

  it('should confirm the code and say the address changed', async () => {
    await askForCode();

    await type('email-code', ' 042917 ');
    press('confirm-code');
    expect(button('confirm-code').textContent?.trim()).toBe('Confirming…');
    expect(button('confirm-code').classList).toContain('sending');
    const request = http.expectOne(CONFIRM);
    expect((request.request.body as HttpParams).get('code')).toBe('042917');
    request.flush({ message: 'changed', email: NEW_EMAIL });
    await settle();

    expect(changed).toHaveBeenCalledExactlyOnceWith(NEW_EMAIL);
    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      `Your email address is now ${NEW_EMAIL}.`,
    );
    expect(page.querySelector<HTMLInputElement>('#new-email')!.value).toBe('');
    expect(document.activeElement?.id).toBe('email-heading');
  });

  it('should show a wrong code and let the user try again', async () => {
    await askForCode();

    await type('email-code', '111111');
    press('confirm-code');
    const wrong = 'that code is wrong or has expired, so ask for a new one';
    http.expectOne(CONFIRM).flush({ error: wrong }, { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(wrong);
    expect(page.querySelector('#email-code')).not.toBeNull();
    expect(changed).not.toHaveBeenCalled();
  });

  it('should start again from the new address', async () => {
    await askForCode();
    await type('email-code', '111111');
    press('confirm-code');
    http.expectOne(CONFIRM).flush({ error: 'wrong' }, { status: 400, statusText: 'Bad Request' });
    await settle();

    const buttons = [...page.querySelectorAll('button')];
    buttons.find((each) => each.textContent?.trim() === 'Start again')!.click();
    await fixture.whenStable();

    expect(page.querySelector('#email-code')).toBeNull();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(document.activeElement?.id).toBe('new-email');
  });
});

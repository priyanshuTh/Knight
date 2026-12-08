import { httpResource, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { errorInterceptor } from '../../core/errors/error-interceptor';
import { ErrorMessage } from '../../core/errors/error-message';
import { ErrorState } from './error-state';

// a page with two resources, inside the layout's main
@Component({
  imports: [ErrorState],
  template: `
    <main id="main" tabindex="-1">
      <input id="search" />
      <app-error-state [resources]="[numbers, names]" what="the numbers" />
    </main>
  `,
})
class Page {
  numbers = httpResource<number[]>(() => '/api/v1/numbers');
  names = httpResource<string[]>(() => '/api/v1/names');
}

describe('ErrorState', () => {
  let fixture: ComponentFixture<Page>;
  let http: HttpTestingController;
  let page: HTMLElement;

  const FAULT = { status: 500, statusText: 'Server Error' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Page);
    page = fixture.nativeElement;
    // focus only moves inside the document
    document.body.appendChild(page);
  });

  afterEach(() => {
    http.verify();
    page.remove();
  });

  interface Fault {
    status: number;
    statusText: string;
  }

  function reply(url: string, body: number[] | string[], fault?: Fault): void {
    const request = http.expectOne(url);
    if (fault) {
      request.flush({ error: 'the database is not available' }, fault);
    } else {
      request.flush(body);
    }
  }

  // each request answered, or failed with the fault given for it
  async function answer(numbersFault?: Fault, namesFault?: Fault): Promise<void> {
    TestBed.tick();
    reply('/api/v1/numbers', [1, 2], numbersFault);
    reply('/api/v1/names', ['a'], namesFault);
    await fixture.whenStable();
  }

  const button = () => page.querySelector<HTMLButtonElement>('app-error-state button');

  // pressed from the keyboard; a browser takes focus off a button once it's disabled
  function pressTryAgain(): void {
    button()!.focus();
    button()!.click();
    button()!.blur();
  }

  it('should show nothing once the page has loaded', async () => {
    await answer();

    expect(page.querySelector('app-error-state')?.textContent?.trim()).toBe('');
  });

  it('should offer to try again when Knight fails', async () => {
    await answer(FAULT);

    expect(page.querySelector('app-error-state p')?.textContent).toBe(
      "Knight couldn't load the numbers.",
    );
    expect(button()?.textContent?.trim()).toBe('Try again');
    // the reason is in the banner
    expect(TestBed.inject(ErrorMessage).text()).toBe('the database is not available');
  });

  it('should offer to try again when there is no answer at all', async () => {
    TestBed.tick();
    http.expectOne('/api/v1/numbers').error(new ProgressEvent('error'));
    http.expectOne('/api/v1/names').flush(['a']);
    await fixture.whenStable();

    expect(button()?.textContent?.trim()).toBe('Try again');
  });

  it('should leave a refusal to the page, which says what was wrong', async () => {
    await answer({ status: 404, statusText: 'Not Found' });

    expect(button()).toBeNull();
  });

  it('should load again only what failed, and clear the banner', async () => {
    await answer(FAULT);

    pressTryAgain();
    TestBed.tick();
    expect(TestBed.inject(ErrorMessage).text()).toBe('');
    http.expectOne('/api/v1/numbers').flush([1, 2]);
    http.expectNone('/api/v1/names');
    await fixture.whenStable();

    expect(button()).toBeNull();
  });

  it('should stay while it tries again, with the button busy', async () => {
    await answer(FAULT);

    pressTryAgain();
    TestBed.tick();
    fixture.detectChanges();

    expect(button()?.textContent?.trim()).toBe('Trying again…');
    expect(button()?.disabled).toBe(true);
    expect(button()?.classList).toContain('sending');
    http.expectOne('/api/v1/numbers').flush([1, 2]);
    await fixture.whenStable();
  });

  it('should put focus on the page once it loads', async () => {
    await answer(FAULT);

    pressTryAgain();
    TestBed.tick();
    http.expectOne('/api/v1/numbers').flush([1, 2]);
    await fixture.whenStable();

    expect(document.activeElement).toBe(page.querySelector('main'));
  });

  it('should put focus back on Try again when it fails again', async () => {
    await answer(FAULT);

    pressTryAgain();
    TestBed.tick();
    http.expectOne('/api/v1/numbers').flush({ error: 'still down' }, FAULT);
    await fixture.whenStable();

    expect(button()?.textContent?.trim()).toBe('Try again');
    expect(button()?.disabled).toBe(false);
    expect(document.activeElement).toBe(button());
  });

  it('should leave focus where the user moved it while waiting', async () => {
    await answer(FAULT);

    pressTryAgain();
    page.querySelector<HTMLInputElement>('#search')!.focus();
    TestBed.tick();
    http.expectOne('/api/v1/numbers').flush([1, 2]);
    await fixture.whenStable();

    expect(document.activeElement?.id).toBe('search');
  });

  it('should show one panel for everything that failed, and load it all again', async () => {
    await answer(FAULT, FAULT);

    expect(page.querySelectorAll('app-error-state p').length).toBe(1);
    pressTryAgain();
    TestBed.tick();
    http.expectOne('/api/v1/numbers').flush([1, 2]);
    http.expectOne('/api/v1/names').flush(['a']);
    await fixture.whenStable();

    expect(button()).toBeNull();
  });
});

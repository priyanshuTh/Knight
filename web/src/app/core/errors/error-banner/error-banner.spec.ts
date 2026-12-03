import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ErrorMessage } from '../error-message';
import { ErrorBanner } from './error-banner';

describe('ErrorBanner', () => {
  let fixture: ComponentFixture<ErrorBanner>;
  let page: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ErrorBanner],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ErrorBanner);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('should show nothing until something fails', () => {
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it('should show the error until it is dismissed', async () => {
    TestBed.inject(ErrorMessage).show('the database is not available, try again later');
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'the database is not available',
    );

    page.querySelector<HTMLButtonElement>('.btn-close')!.click();
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });
});

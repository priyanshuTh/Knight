import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SiteLayout } from './site-layout';

describe('SiteLayout', () => {
  let component: SiteLayout;
  let fixture: ComponentFixture<SiteLayout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SiteLayout],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(SiteLayout);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should show KNIGHT in the header', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.navbar-brand')?.textContent).toContain('KNIGHT');
  });

  it('should let the first link skip the header', () => {
    const page = fixture.nativeElement as HTMLElement;
    const skip = page.querySelector('a')!;
    expect(skip.textContent?.trim()).toBe('Skip to main content');

    const click = new MouseEvent('click', { cancelable: true });
    skip.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(page.querySelector('main'));
  });
});

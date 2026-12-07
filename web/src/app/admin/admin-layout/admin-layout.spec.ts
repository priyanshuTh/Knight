import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminLayout } from './admin-layout';

describe('AdminLayout', () => {
  let component: AdminLayout;
  let fixture: ComponentFixture<AdminLayout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminLayout],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminLayout);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should let the first link skip the sidebar', () => {
    const page = fixture.nativeElement as HTMLElement;
    const skip = page.querySelector('a')!;
    expect(skip.textContent?.trim()).toBe('Skip to main content');

    const click = new MouseEvent('click', { cancelable: true });
    skip.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(page.querySelector('main'));
  });

  it('should link to each admin page', () => {
    const page = fixture.nativeElement as HTMLElement;
    const links = [...page.querySelectorAll('nav a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual([
      '/admin',
      '/admin/users',
      '/admin/vulnerabilities/new',
      '/admin/cpe-names',
    ]);
  });
});

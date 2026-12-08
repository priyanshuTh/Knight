import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EmptyState } from './empty-state';

describe('EmptyState', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  async function show(inputs: Record<string, string>): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(EmptyState);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('should say why the list is empty', async () => {
    const page = await show({ message: 'Nothing matches. Try other words or fewer filters.' });

    expect(page.querySelector('p')?.textContent).toBe(
      'Nothing matches. Try other words or fewer filters.',
    );
    expect(page.querySelector('a')).toBeNull();
  });

  it('should link to the next step when there is one', async () => {
    const page = await show({
      message: "You haven't added any software yet.",
      actionText: 'Find my software',
      actionLink: '/find-my-software',
    });

    const link = page.querySelector('a')!;
    expect(link.textContent?.trim()).toBe('Find my software');
    expect(link.getAttribute('href')).toBe('/find-my-software');
  });
});

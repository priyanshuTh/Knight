import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ListFilter, matchesEveryWord } from './list-filter';

// a page that shows 2 of its 5 rows whatever is typed
@Component({
  imports: [ListFilter],
  template: `
    <app-list-filter
      inputId="things-filter"
      label="Filter the things"
      [shown]="2"
      [total]="5"
      [text]="text()"
      (textChange)="text.set($event)"
    />
  `,
})
class Page {
  text = signal('');
}

describe('ListFilter', () => {
  let fixture: ComponentFixture<Page>;
  let page: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Page);
    page = fixture.nativeElement;
    // focus only moves inside the document
    document.body.appendChild(page);
    await fixture.whenStable();
  });

  afterEach(() => page.remove());

  const box = () => page.querySelector<HTMLInputElement>('#things-filter')!;
  const status = () => page.querySelector('[role="status"]')!.textContent!.trim();
  const clearButton = () =>
    page.querySelector<HTMLButtonElement>('button[aria-label="Clear the filter"]');

  async function type(text: string): Promise<void> {
    box().value = text;
    box().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  it('should label its box', () => {
    const label = page.querySelector('label')!;
    expect(label.getAttribute('for')).toBe('things-filter');
    expect(label.textContent).toBe('Filter the things');
  });

  it('should pass on what is typed and say how much of the list shows', async () => {
    expect(status()).toBe('');

    await type('chrome');

    expect(fixture.componentInstance.text()).toBe('chrome');
    expect(status()).toBe('Showing 2 of 5');
  });

  it('should say nothing for spaces alone', async () => {
    await type('   ');

    expect(status()).toBe('');
  });

  it('should clear with × and keep the focus in the box', async () => {
    expect(clearButton()).toBeNull();
    await type('chrome');

    clearButton()!.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.text()).toBe('');
    expect(box().value).toBe('');
    expect(clearButton()).toBeNull();
    expect(document.activeElement).toBe(box());
  });
});

describe('matchesEveryWord', () => {
  it('should find every word typed, in any order and case', () => {
    expect(matchesEveryWord('Google Chrome 131.0.6778.86', 'chrome GOOGLE')).toBe(true);
    expect(matchesEveryWord('Google Chrome 131.0.6778.86', '131.0')).toBe(true);
    expect(matchesEveryWord('Google Chrome 131.0.6778.86', 'chrome edge')).toBe(false);
  });

  it('should match everything while nothing is typed', () => {
    expect(matchesEveryWord('Google Chrome', '  ')).toBe(true);
  });
});

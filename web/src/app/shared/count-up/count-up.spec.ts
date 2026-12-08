import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CountUp } from './count-up';

@Component({
  imports: [CountUp],
  template: `
    <p id="plain" [appCountUp]="total()"></p>
    <p id="grouped" [appCountUp]="total()" grouped></p>
  `,
})
class Page {
  total = signal(1767);
}

describe('CountUp', () => {
  let fixture: ComponentFixture<Page>;
  const text = (id: string) => fixture.nativeElement.querySelector(`#${id}`).textContent;

  async function show(): Promise<void> {
    fixture = TestBed.createComponent(Page);
    await fixture.whenStable();
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should show the number at once when nothing says motion is fine', async () => {
    await show();

    expect(text('plain')).toBe('1767');
    expect(text('grouped')).toBe('1,767');
  });

  it('should show the number at once to someone who asks for less motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));

    await show();

    expect(text('plain')).toBe('1767');
  });

  describe('when motion is fine', () => {
    // the browser's frames, run by hand
    let frames: Map<number, FrameRequestCallback>;
    let lastId: number;
    const run = (now: number) => {
      const due = [...frames.values()];
      frames.clear();
      due.forEach((frame) => frame(now));
    };

    beforeEach(() => {
      frames = new Map();
      lastId = 0;
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(prefers-reduced-motion: no-preference)',
      }));
      vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
        frames.set(++lastId, frame);
        return lastId;
      });
      vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    });

    // a frame's time is when it began, which a browser counts from when the page opened
    it('should count up from 0, from its first frame, and stop at the number', async () => {
      await show();

      run(5000);
      expect(text('plain')).toBe('0');
      run(5300);
      const halfway = Number(text('plain'));
      expect(halfway).toBeGreaterThan(0);
      expect(halfway).toBeLessThan(1767);
      run(5600);
      expect(text('plain')).toBe('1767');
      expect(text('grouped')).toBe('1,767');
      expect(frames.size).toBe(0);
    });

    it('should count again to a new number', async () => {
      await show();
      run(1000);
      run(1600);

      fixture.componentInstance.total.set(42);
      await fixture.whenStable();
      run(2000);
      run(2600);

      expect(text('plain')).toBe('42');
    });

    it('should stop counting when the page goes', async () => {
      await show();
      run(1000);
      run(1300);
      const element: HTMLElement = fixture.nativeElement.querySelector('#plain');
      const shown = element.textContent;

      fixture.destroy();
      run(1600);

      expect(element.textContent).toBe(shown);
    });
  });
});

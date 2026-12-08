import {
  afterRenderEffect,
  booleanAttribute,
  Directive,
  ElementRef,
  inject,
  input,
} from '@angular/core';

const DURATION = 600;

// writes a number into its element, counting up to it from 0 unless the user asks for less
// motion
@Directive({ selector: '[appCountUp]' })
export class CountUp {
  readonly appCountUp = input.required<number>();
  // with commas, as the number pipe writes it: 1,767
  readonly grouped = input(false, { transform: booleanAttribute });
  private element: HTMLElement = inject(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const target = this.appCountUp();
      const grouped = this.grouped();
      const write = (n: number) =>
        (this.element.textContent = grouped ? n.toLocaleString('en-US') : String(n));
      if (!wantsMotion()) {
        write(target);
        return;
      }
      // timed from the first frame: a frame's time is when it began, which can be before
      // this line ran
      let start: number | undefined;
      let frame = 0;
      const step = (now: number) => {
        start ??= now;
        const done = Math.min((now - start) / DURATION, 1);
        // eases out, slowing as it nears the number
        write(Math.round(target * (1 - (1 - done) ** 3)));
        if (done < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }
}

// no matchMedia, as in the tests, means no counting
function wantsMotion(): boolean {
  return (
    typeof matchMedia === 'function' &&
    typeof requestAnimationFrame === 'function' &&
    matchMedia('(prefers-reduced-motion: no-preference)').matches
  );
}

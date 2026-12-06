import { TestBed } from '@angular/core/testing';
import { Loader } from './loader';

describe('Loader', () => {
  it('should say Loading… next to a shield that is still for less motion', () => {
    const fixture = TestBed.createComponent(Loader);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent?.trim()).toBe('Loading…');
    expect(el.querySelector('img')?.getAttribute('src')).toBe('media/knight-loader.gif');
    expect(el.querySelector('img')?.getAttribute('alt')).toBe('');
    const still = el.querySelector('source');
    expect(still?.getAttribute('srcset')).toBe('media/knight-loader.png');
    expect(still?.getAttribute('media')).toBe('(prefers-reduced-motion: reduce)');
  });
});

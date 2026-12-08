import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Home } from './home';

describe('Home', () => {
  let fixture: ComponentFixture<Home>;
  let page: HTMLElement;

  // jsdom can't play video, so stand in for it and fire the events a browser would
  function fakeVideo() {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      this.dispatchEvent(new Event('pause'));
    });
    return { play, pause };
  }

  async function open(lessMotion = false, apiDown = false) {
    vi.stubGlobal('matchMedia', (query: string) => ({
      media: query,
      matches: lessMotion && query === '(prefers-reduced-motion: reduce)',
    }));
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(Home);
    page = fixture.nativeElement;
    TestBed.tick();
    const summary = TestBed.inject(HttpTestingController).expectOne('/api/v1/stats/summary');
    if (apiDown) summary.flush({ error: 'down' }, { status: 503, statusText: 'Unavailable' });
    else summary.flush({ total: 1767, ransomware: 300, average_cvss: null });
    await fixture.whenStable();
  }

  const numbers = () => Array.from(page.querySelectorAll('.knight-title'), (p) => p.textContent);

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const button = () => page.querySelector<HTMLButtonElement>('.hero-toggle')!;
  // the button shows only an icon, so its name is what a screen reader says
  const name = () => button().getAttribute('aria-label');
  const icon = () => (button().querySelectorAll('svg rect').length === 2 ? 'pause' : 'play');

  it('should start the muted video when motion is fine', async () => {
    const { play } = fakeVideo();
    await open();

    expect(play).toHaveBeenCalledTimes(1);
    expect(page.querySelector('video')!.muted).toBe(true);
    expect(page.querySelector('video')!.getAttribute('aria-hidden')).toBe('true');
    expect(name()).toBe('Pause video');
    expect(icon()).toBe('pause');
  });

  it('should show an icon, not words, and hide the icon from screen readers', async () => {
    fakeVideo();
    await open();

    expect(button().textContent?.trim()).toBe('');
    expect(button().querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('should leave the video still for people who ask for less motion', async () => {
    const { play } = fakeVideo();
    await open(true);

    expect(play).not.toHaveBeenCalled();
    expect(name()).toBe('Play video');
    expect(icon()).toBe('play');
  });

  it('should pause and play again from the button', async () => {
    const { play, pause } = fakeVideo();
    await open();

    button().click();
    await fixture.whenStable();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(name()).toBe('Play video');
    expect(icon()).toBe('play');

    button().click();
    await fixture.whenStable();
    expect(play).toHaveBeenCalledTimes(2);
    expect(name()).toBe('Pause video');
    expect(icon()).toBe('pause');
  });

  it('should show what the catalogue holds', async () => {
    fakeVideo();
    await open();

    expect(numbers()).toEqual(['1767', '300', 'n/a']);
  });

  it('should end with your watch', async () => {
    fakeVideo();
    await open();

    expect(page.querySelector('app-watch-summary h2')?.textContent).toBe('Your watch');
  });

  it('should leave the numbers out when the API fails', async () => {
    fakeVideo();
    await open(false, true);

    expect(numbers()).toEqual([]);
  });

  it('should keep offering play when the browser blocks it', async () => {
    // a plain stub, not a spy: a spy handles the refusal itself and would hide a missing catch
    const play = HTMLMediaElement.prototype.play;
    let tries = 0;
    HTMLMediaElement.prototype.play = () => {
      tries++;
      return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    };
    try {
      await open();
    } finally {
      HTMLMediaElement.prototype.play = play;
    }

    expect(tries).toBe(1);
    expect(name()).toBe('Play video');
  });

  it('should offer to try again when the numbers do not load', async () => {
    fakeVideo();
    await open(false, true);
    expect(page.textContent).toContain("Knight couldn't load the catalogue's numbers.");

    [...page.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Try again')!
      .click();
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/stats/summary')
      .flush({ total: 1767, ransomware: 300, average_cvss: null });
    await fixture.whenStable();

    expect(numbers()).toEqual(['1767', '300', 'n/a']);
  });
});

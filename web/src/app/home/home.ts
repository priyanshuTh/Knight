import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, ElementRef, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CountUp } from '../shared/count-up/count-up';
import { ErrorState } from '../shared/error-state/error-state';
import { WatchSummary } from './watch-summary/watch-summary';

const API = '/api/v1';

interface Summary {
  total: number;
  ransomware: number;
  average_cvss: number | null;
}

@Component({
  imports: [CountUp, ErrorState, RouterLink, WatchSummary],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private video = viewChild.required<ElementRef<HTMLVideoElement>>('hero');
  protected summary = httpResource<Summary>(() => `${API}/stats/summary`);
  // follows the video's own play and pause events
  protected playing = signal(false);

  constructor() {
    // no autoplay for people who ask for less motion; the button still plays it
    afterNextRender(() => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.play();
    });
  }

  protected toggle() {
    if (this.playing()) this.video().nativeElement.pause();
    else this.play();
  }

  private play() {
    // the browser may still block it, and then the button keeps saying play
    this.video()
      .nativeElement.play()
      .catch(() => undefined);
  }
}

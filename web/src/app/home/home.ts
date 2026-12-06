import { HttpClient } from '@angular/common/http';
import { afterNextRender, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

const API = '/api/v1';

interface Summary {
  total: number;
  ransomware: number;
  average_cvss: number | null;
}

@Component({
  imports: [RouterLink],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private http = inject(HttpClient);
  private video = viewChild.required<ElementRef<HTMLVideoElement>>('hero');
  protected summary = signal<Summary | null>(null);
  // follows the video's own play and pause events
  protected playing = signal(false);

  constructor() {
    this.http.get<Summary>(`${API}/stats/summary`).subscribe((s) => this.summary.set(s));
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

import { inject, Service, signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';

@Service()
export class ErrorMessage {
  private message = signal('');
  readonly text = this.message.asReadonly();

  constructor() {
    // a new page starts without the last page's error
    inject(Router)
      .events.pipe(filter((event) => event instanceof NavigationStart))
      .subscribe(() => this.clear());
  }

  show(text: string): void {
    this.message.set(text);
  }

  clear(): void {
    this.message.set('');
  }
}

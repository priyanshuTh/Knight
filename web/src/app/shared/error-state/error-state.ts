import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  ResourceStatus,
  Signal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ErrorMessage } from '../../core/errors/error-message';

// the parts of a page's httpResource the panel uses
export interface Retryable {
  readonly error: Signal<Error | undefined>;
  readonly status: Signal<ResourceStatus>;
  reload(): boolean;
}

// a 4xx is the page's to explain, such as a CVE Knight doesn't have; trying again only
// helps when Knight didn't answer or failed on its side
function worthRetrying(err: Error | undefined): boolean {
  return !!err && !(err instanceof HttpErrorResponse && err.status >= 400 && err.status < 500);
}

@Component({
  selector: 'app-error-state',
  templateUrl: './error-state.html',
})
export class ErrorState {
  // every resource the page loads, so one panel covers them all
  readonly resources = input.required<Retryable[]>();
  // what didn't load, as in "Knight couldn't load your software."
  readonly what = input.required<string>();

  private errorMessage = inject(ErrorMessage);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);
  private button = viewChild<ElementRef<HTMLButtonElement>>('button');

  protected failed = computed(() => this.resources().filter((r) => worthRetrying(r.error())));
  // a resource keeps its error while it loads again, so the panel stays until the answer
  protected retrying = computed(() => this.failed().some((r) => r.status() === 'reloading'));
  private waiting = signal(false);

  constructor() {
    // the disabled button lost focus: once the answer comes, focus the page if it loaded,
    // or the button again if it didn't, unless the user has moved on
    effect(() => {
      if (!this.waiting() || this.retrying()) {
        return;
      }
      this.waiting.set(false);
      const loaded = untracked(this.failed).length === 0;
      afterNextRender(
        () => {
          if (this.document.activeElement === this.document.body) {
            const next = loaded
              ? this.document.getElementById('main')
              : this.button()?.nativeElement;
            next?.focus();
          }
        },
        { injector: this.injector },
      );
    });
  }

  protected tryAgain(): void {
    this.errorMessage.clear();
    for (const resource of this.failed()) {
      resource.reload();
    }
    this.waiting.set(true);
  }
}

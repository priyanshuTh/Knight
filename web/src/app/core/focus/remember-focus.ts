import { DOCUMENT } from '@angular/common';
import { afterNextRender, Injector } from '@angular/core';

// a button disabled while its request runs loses focus in a browser, so call this as the
// request starts and the function it returns if the request fails: focus goes back where
// it was, unless the user has moved it on
export function rememberFocus(injector: Injector): () => void {
  const document = injector.get(DOCUMENT);
  const had = document.activeElement;
  return () =>
    afterNextRender(
      () => {
        if (document.activeElement === document.body && had instanceof HTMLElement) {
          had.focus();
        }
      },
      { injector },
    );
}

import { Component, inject } from '@angular/core';
import { ErrorMessage } from '../error-message';

@Component({
  imports: [],
  selector: 'app-error-banner',
  templateUrl: './error-banner.html',
})
export class ErrorBanner {
  protected errorMessage = inject(ErrorMessage);
}

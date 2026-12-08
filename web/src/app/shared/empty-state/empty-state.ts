import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

// what a page shows in place of a list with nothing in it, with the next step if there is one
@Component({
  imports: [RouterLink],
  selector: 'app-empty-state',
  templateUrl: './empty-state.html',
})
export class EmptyState {
  readonly message = input.required<string>();
  readonly actionText = input('');
  readonly actionLink = input('');
}

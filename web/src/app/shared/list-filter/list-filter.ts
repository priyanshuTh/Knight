import { Component, ElementRef, input, output, viewChild } from '@angular/core';

// every word typed is somewhere in the text, in any order and any case
export function matchesEveryWord(text: string, typed: string): boolean {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const lower = text.toLowerCase();
  return words.every((word) => lower.includes(word));
}

// a box that narrows a list already on the page, and says how much of it shows
@Component({
  selector: 'app-list-filter',
  templateUrl: './list-filter.html',
})
export class ListFilter {
  readonly inputId = input.required<string>();
  readonly label = input.required<string>();
  readonly shown = input.required<number>();
  readonly total = input.required<number>();
  readonly text = input('');
  readonly textChange = output<string>();

  private box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  protected clear(): void {
    this.textChange.emit('');
    // the clear button has gone, so carry on in the box
    this.box().nativeElement.focus();
  }
}

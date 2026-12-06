import { Component } from '@angular/core';

// goes inside a page's role="status" line, so screen readers still hear "Loading…"
@Component({
  selector: 'app-loader',
  templateUrl: './loader.html',
  host: { class: 'loader' },
})
export class Loader {}

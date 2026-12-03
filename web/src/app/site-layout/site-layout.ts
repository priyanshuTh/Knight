import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ErrorBanner } from '../core/errors/error-banner/error-banner';
import { Footer } from '../footer/footer';
import { Header } from '../header/header';

@Component({
  imports: [RouterOutlet, Header, Footer, ErrorBanner],
  selector: 'app-site-layout',
  templateUrl: './site-layout.html',
})
export class SiteLayout {}

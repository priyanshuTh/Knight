import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Footer } from '../footer/footer';
import { Header } from '../header/header';

@Component({
  imports: [RouterOutlet, Header, Footer],
  selector: 'app-site-layout',
  templateUrl: './site-layout.html',
})
export class SiteLayout {}

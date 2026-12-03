import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ErrorBanner } from '../../core/errors/error-banner/error-banner';

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ErrorBanner],
  selector: 'app-admin-layout',
  templateUrl: './admin-layout.html',
})
export class AdminLayout {}

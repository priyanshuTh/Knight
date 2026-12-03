import { Routes } from '@angular/router';
import { Home } from './home/home';
import { Vulnerabilities } from './vulnerabilities/vulnerabilities';

export const routes: Routes = [
  { path: '', component: Home, title: 'Knight' },
  { path: 'vulnerabilities', component: Vulnerabilities, title: 'Vulnerabilities · Knight' },
];

import { Routes } from '@angular/router';
import { AdminLayout } from './admin/admin-layout/admin-layout';
import { Home } from './home/home';
import { SiteLayout } from './site-layout/site-layout';
import { Vulnerabilities } from './vulnerabilities/vulnerabilities';

export const routes: Routes = [
  {
    path: '',
    component: SiteLayout,
    children: [
      { path: '', component: Home, title: 'Knight' },
      { path: 'vulnerabilities', component: Vulnerabilities, title: 'Vulnerabilities · Knight' },
    ],
  },
  { path: 'admin', component: AdminLayout, title: 'Admin · Knight' },
];

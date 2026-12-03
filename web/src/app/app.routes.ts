import { Routes } from '@angular/router';
import { AdminLayout } from './admin/admin-layout/admin-layout';
import { adminGuard } from './core/auth/admin-guard';
import { Dashboard } from './admin/dashboard/dashboard';
import { Login } from './features/auth/login/login';
import { Register } from './features/auth/register/register';
import { AccessDenied } from './features/errors/access-denied/access-denied';
import { NotFound } from './features/errors/not-found/not-found';
import { Home } from './home/home';
import { SiteLayout } from './site-layout/site-layout';
import { Vulnerabilities } from './vulnerabilities/vulnerabilities';

export const routes: Routes = [
  // before the site routes, whose ** would otherwise catch /admin
  {
    path: 'admin',
    component: AdminLayout,
    canActivate: [adminGuard],
    children: [{ path: '', component: Dashboard, title: 'Dashboard · Admin · Knight' }],
  },
  {
    path: '',
    component: SiteLayout,
    children: [
      { path: '', component: Home, title: 'Knight' },
      { path: 'vulnerabilities', component: Vulnerabilities, title: 'Vulnerabilities · Knight' },
      { path: 'login', component: Login, title: 'Log in · Knight' },
      { path: 'register', component: Register, title: 'Create an account · Knight' },
      { path: 'denied', component: AccessDenied, title: 'Access denied · Knight' },
      { path: '**', component: NotFound, title: 'Page not found · Knight' },
    ],
  },
];

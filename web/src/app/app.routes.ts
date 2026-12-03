import { Routes } from '@angular/router';
import { AdminLayout } from './admin/admin-layout/admin-layout';
import { Dashboard } from './admin/dashboard/dashboard';
import { Login } from './features/auth/login/login';
import { Home } from './home/home';
import { SiteLayout } from './site-layout/site-layout';
import { Vulnerabilities } from './vulnerabilities/vulnerabilities';
import { Register } from './features/auth/register/register';

export const routes: Routes = [
  {
    path: '',
    component: SiteLayout,
    children: [
      { path: '', component: Home, title: 'Knight' },
      { path: 'vulnerabilities', component: Vulnerabilities, title: 'Vulnerabilities · Knight' },
      { path: 'login', component: Login, title: 'Log in · Knight' },
      { path: 'register', component: Register, title: 'Create an account · Knight' },
    ],
  },
  {
    path: 'admin',
    component: AdminLayout,
    children: [{ path: '', component: Dashboard, title: 'Dashboard · Admin · Knight' }],
  },
];

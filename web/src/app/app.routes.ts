import { Routes } from '@angular/router';
import { adminGuard } from './core/auth/admin-guard';
import { authGuard } from './core/auth/auth-guard';
import { SiteLayout } from './site-layout/site-layout';

export const routes: Routes = [
  // before the site routes, whose ** would otherwise catch /admin
  {
    path: 'admin',
    loadComponent: () => import('./admin/admin-layout/admin-layout').then((m) => m.AdminLayout),
    canActivate: [adminGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./admin/dashboard/dashboard').then((m) => m.Dashboard),
        title: 'Dashboard · Admin · Knight',
      },
      {
        path: 'users',
        loadComponent: () => import('./admin/users/user-list/user-list').then((m) => m.UserList),
        title: 'Users · Admin · Knight',
      },
      {
        path: 'users/:userId',
        loadComponent: () =>
          import('./admin/users/user-detail/user-detail').then((m) => m.UserDetail),
        title: 'User · Admin · Knight',
      },
      {
        path: 'vulnerabilities/new',
        loadComponent: () =>
          import('./admin/vulnerabilities/vulnerability-form/vulnerability-form').then(
            (m) => m.VulnerabilityForm,
          ),
        title: 'Add a vulnerability · Admin · Knight',
      },
      {
        path: 'vulnerabilities/:cveId/edit',
        loadComponent: () =>
          import('./admin/vulnerabilities/vulnerability-form/vulnerability-form').then(
            (m) => m.VulnerabilityForm,
          ),
        title: (route) => `Edit ${route.paramMap.get('cveId')?.toUpperCase()} · Admin · Knight`,
      },
      {
        path: 'cpe-names',
        loadComponent: () =>
          import('./admin/cpe-names/cpe-name-list/cpe-name-list').then((m) => m.CpeNameList),
        title: 'CPE names · Admin · Knight',
      },
    ],
  },
  {
    path: '',
    component: SiteLayout,
    children: [
      {
        path: '',
        loadComponent: () => import('./home/home').then((m) => m.Home),
        title: 'Knight',
      },
      {
        path: 'vulnerabilities',
        loadComponent: () =>
          import('./features/vulnerabilities/vulnerability-list/vulnerability-list').then(
            (m) => m.VulnerabilityList,
          ),
        title: 'Vulnerabilities · Knight',
      },
      {
        path: 'vulnerabilities/:cveId',
        loadComponent: () =>
          import('./features/vulnerabilities/vulnerability-detail/vulnerability-detail').then(
            (m) => m.VulnerabilityDetail,
          ),
        title: (route) => `${route.paramMap.get('cveId')?.toUpperCase()} · Knight`,
      },
      {
        path: 'stats',
        loadComponent: () =>
          import('./features/stats/stats-page/stats-page').then((m) => m.StatsPage),
        title: 'Statistics · Knight',
      },
      {
        path: 'find-my-software',
        loadComponent: () =>
          import('./features/software-discovery/find-my-software/find-my-software').then(
            (m) => m.FindMySoftware,
          ),
        title: 'Find my software · Knight',
      },
      {
        path: 'my/software',
        loadComponent: () =>
          import('./features/my-software/software-list/software-list').then((m) => m.SoftwareList),
        canActivate: [authGuard],
        title: 'My software · Knight',
      },
      {
        path: 'my/exposure',
        loadComponent: () =>
          import('./features/exposure/exposure-report/exposure-report').then(
            (m) => m.ExposureReport,
          ),
        canActivate: [authGuard],
        title: 'Am I affected? · Knight',
      },
      {
        path: 'my/fixed',
        loadComponent: () =>
          import('./features/exposure/fixed-list/fixed-list').then((m) => m.FixedList),
        canActivate: [authGuard],
        title: 'Fixed · Knight',
      },
      {
        path: 'my/alerts',
        loadComponent: () =>
          import('./features/alerts/alert-list/alert-list').then((m) => m.AlertList),
        canActivate: [authGuard],
        title: 'Alerts · Knight',
      },
      {
        path: 'account',
        loadComponent: () =>
          import('./features/account/account-page/account-page').then((m) => m.AccountPage),
        canActivate: [authGuard],
        title: 'Your account · Knight',
      },
      {
        path: 'login',
        loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
        title: 'Log in · Knight',
      },
      {
        path: 'register',
        loadComponent: () => import('./features/auth/register/register').then((m) => m.Register),
        title: 'Create an account · Knight',
      },
      {
        path: 'forgot-password',
        loadComponent: () =>
          import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPassword),
        title: 'Forgot your password? · Knight',
      },
      {
        path: 'reset-password',
        loadComponent: () =>
          import('./features/auth/reset-password/reset-password').then((m) => m.ResetPassword),
        title: 'Choose a new password · Knight',
      },
      // rarely shown, so loaded only when needed
      {
        path: 'denied',
        loadComponent: () =>
          import('./features/errors/access-denied/access-denied').then((m) => m.AccessDenied),
        title: 'Access denied · Knight',
      },
      {
        path: '**',
        loadComponent: () =>
          import('./features/errors/not-found/not-found').then((m) => m.NotFound),
        title: 'Page not found · Knight',
      },
    ],
  },
];

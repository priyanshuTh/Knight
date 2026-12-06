import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import {
  catchError,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
} from 'rxjs';

const API = '/api/v1';
const REFRESH_KEY = 'knight.refresh_token';

interface Tokens {
  token: string;
  refresh_token: string;
}

export interface User {
  username: string;
  name: string;
  email: string;
  admin: boolean;
}

export interface NewAccount {
  name: string;
  username: string;
  email: string;
  password: string;
}

// btoa only takes Latin-1, so encode as UTF-8 first (the API decodes UTF-8)
function basicAuth(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  return 'Basic ' + btoa(String.fromCharCode(...bytes));
}

@Injectable({ providedIn: 'root' })
export class Auth {
  private http = inject(HttpClient);
  private accessToken = signal<string | null>(null);
  private currentUser = signal<User | null>(null);
  private refreshing: Observable<string> | null = null;

  readonly token = this.accessToken.asReadonly();
  readonly user = this.currentUser.asReadonly();
  readonly isAdmin = computed(() => this.currentUser()?.admin === true);

  login(username: string, password: string): Observable<User> {
    const headers = new HttpHeaders({ Authorization: basicAuth(username, password) });
    return this.http.post<Tokens>(`${API}/auth/login`, null, { headers }).pipe(
      tap((tokens) => this.keep(tokens)),
      switchMap(() => this.loadUser()),
    );
  }

  // forgets the session here even if the API call fails
  logout(): void {
    this.http
      .post(`${API}/auth/logout`, null)
      .pipe(finalize(() => this.forget()))
      .subscribe({ error: () => undefined });
  }

  // the API returns no tokens here, so log the new user straight in
  register(account: NewAccount): Observable<User> {
    // only these four, since the API rejects any other field
    const { name, username, email, password } = account;
    const body = new HttpParams({ fromObject: { name, username, email, password } });
    return this.http
      .post(`${API}/auth/register`, body)
      .pipe(switchMap(() => this.login(username, password)));
  }

  // the API logs out every other session and sends a new pair for this one
  changePassword(current: string, next: string): Observable<void> {
    const body = new HttpParams({
      fromObject: { current_password: current, new_password: next },
    });
    return this.http.put<Tokens>(`${API}/auth/me/password`, body).pipe(
      tap((tokens) => this.keep(tokens)),
      map(() => undefined),
    );
  }

  // shared, since a refresh token works once: a second call at the same time would fail
  refresh(): Observable<string> {
    const refreshToken = sessionStorage.getItem(REFRESH_KEY);
    if (!refreshToken) {
      return throwError(() => new Error('no saved session'));
    }
    const body = new HttpParams().set('refresh_token', refreshToken);
    this.refreshing ??= this.http.post<Tokens>(`${API}/auth/refresh`, body).pipe(
      tap((tokens) => this.keep(tokens)),
      map((tokens) => tokens.token),
      catchError((err) => {
        this.forget();
        return throwError(() => err);
      }),
      finalize(() => (this.refreshing = null)),
      shareReplay(1),
    );
    return this.refreshing;
  }

  // the access token is lost on a reload, so swap the saved refresh token for a new pair
  restore(): Observable<User | null> {
    if (!sessionStorage.getItem(REFRESH_KEY)) {
      return of(null);
    }
    return this.refresh().pipe(
      switchMap(() => this.loadUser()),
      catchError(() => {
        this.forget();
        return of(null);
      }),
    );
  }

  private loadUser(): Observable<User> {
    return this.http.get<User>(`${API}/auth/me`).pipe(tap((user) => this.currentUser.set(user)));
  }

  private keep(tokens: Tokens): void {
    this.accessToken.set(tokens.token);
    sessionStorage.setItem(REFRESH_KEY, tokens.refresh_token);
  }

  private forget(): void {
    this.accessToken.set(null);
    this.currentUser.set(null);
    sessionStorage.removeItem(REFRESH_KEY);
  }
}

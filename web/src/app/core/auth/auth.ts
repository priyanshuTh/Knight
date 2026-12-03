import { HttpClient, HttpHeaders } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { finalize, Observable, switchMap, tap } from 'rxjs';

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

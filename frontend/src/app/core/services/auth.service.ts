import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, Observable, of, switchMap, tap } from 'rxjs';

import { User } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly user = signal<User | null>(null);

  readonly currentUser = this.user.asReadonly();
  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');

  loadCurrentUser(): Observable<User | null> {
    return this.http.get<User>('api/auth/me').pipe(
      tap(user => this.user.set(user)),
      catchError(() => {
        this.user.set(null);
        return of(null);
      })
    );
  }

  primeCsrfToken(): Observable<void> {
    return this.http.get<void>('api/auth/csrf');
  }

  login(username: string, password: string): Observable<User> {
    return this.primeCsrfToken().pipe(
      switchMap(() => this.http.post<User>('api/auth/login', { username, password })),
      tap(user => this.user.set(user))
    );
  }

  logout(): Observable<void> {
    return this.http.post<void>('api/auth/logout', {}).pipe(
      tap({
        next: () => this.user.set(null),
        error: () => this.user.set(null)
      })
    );
  }

  setCurrentUser(user: User): void {
    this.user.set(user);
  }

  clearCurrentUser(): void {
    this.user.set(null);
  }
}

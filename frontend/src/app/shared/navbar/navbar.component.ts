import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="navbar navbar-expand navbar-dark bg-dark">
      <div class="container">
        <a class="navbar-brand" routerLink="/">User Management</a>
        @if (auth.currentUser(); as user) {
          <ul class="navbar-nav me-auto">
            @if (auth.isAdmin()) {
              <li class="nav-item">
                <a class="nav-link" routerLink="/users" routerLinkActive="active">Users</a>
              </li>
            }
            <li class="nav-item">
              <a class="nav-link" routerLink="/profile" routerLinkActive="active"
                 [routerLinkActiveOptions]="{ exact: true }">My Profile</a>
            </li>
            <li class="nav-item">
              <a class="nav-link" routerLink="/profile/password" routerLinkActive="active">Change Password</a>
            </li>
          </ul>
          <span class="navbar-text me-3">
            {{ user.firstName }} {{ user.lastName }} ({{ user.username }})
            <span class="badge ms-1" [class.bg-warning]="user.role === 'ADMIN'" [class.text-dark]="user.role === 'ADMIN'"
                  [class.bg-secondary]="user.role === 'USER'">{{ user.role }}</span>
          </span>
          <button type="button" class="btn btn-outline-light btn-sm" (click)="logout()">Logout</button>
        }
      </div>
    </nav>
  `
})
export class NavbarComponent {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  logout(): void {
    this.auth.logout().subscribe({
      next: () => this.afterLogout(),
      error: () => this.afterLogout()
    });
  }

  private afterLogout(): void {
    this.toast.success('You have been signed out.');
    this.router.navigate(['/login']);
  }
}

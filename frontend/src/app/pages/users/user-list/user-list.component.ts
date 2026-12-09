import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { PageResponse, User, UserQuery } from '../../../core/models/user.model';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../core/services/toast.service';
import { UserService } from '../../../core/services/user.service';

@Component({
  selector: 'app-user-list',
  imports: [RouterLink, ReactiveFormsModule, DatePipe],
  templateUrl: './user-list.component.html'
})
export class UserListComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);

  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly pageSizes = [5, 10, 20, 50];
  readonly query = signal<UserQuery>({ search: '', page: 0, size: 10, sort: 'username', direction: 'asc' });
  readonly result = signal<PageResponse<User> | null>(null);
  readonly loading = signal(false);

  ngOnInit(): void {
    this.searchControl.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(search => this.changeQuery({ search, page: 0 }));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.userService.getUsers(this.query()).subscribe({
      next: page => {
        this.result.set(page);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  sortBy(column: string): void {
    const current = this.query();
    const direction = current.sort === column && current.direction === 'asc' ? 'desc' : 'asc';
    this.changeQuery({ sort: column, direction, page: 0 });
  }

  sortIcon(column: string): string {
    const current = this.query();
    if (current.sort !== column) {
      return '';
    }
    return current.direction === 'asc' ? '▲' : '▼';
  }

  goToPage(page: number): void {
    this.changeQuery({ page });
  }

  changePageSize(size: string): void {
    this.changeQuery({ size: Number(size), page: 0 });
  }

  pageNumbers(): number[] {
    const page = this.result();
    if (!page) {
      return [];
    }
    const start = Math.max(0, page.page - 2);
    const end = Math.min(page.totalPages - 1, page.page + 2);
    const numbers: number[] = [];
    for (let i = start; i <= end; i++) {
      numbers.push(i);
    }
    return numbers;
  }

  isSelf(user: User): boolean {
    return this.auth.currentUser()?.username === user.username;
  }

  toggleStatus(user: User): void {
    this.userService.updateStatus(user.id, !user.active).subscribe({
      next: updated => {
        this.toast.success(`${updated.username} is now ${updated.active ? 'active' : 'inactive'}.`);
        this.load();
      },
      error: (error: HttpErrorResponse) => this.showBusinessError(error)
    });
  }

  async deleteUser(user: User): Promise<void> {
    const confirmed = await this.confirmDialog.confirm(
      'Delete user',
      `Delete ${user.username} (${user.email})? This cannot be undone.`,
      'Delete'
    );
    if (!confirmed) {
      return;
    }
    this.userService.deleteUser(user.id).subscribe({
      next: () => {
        this.toast.success(`${user.username} was deleted.`);
        this.load();
      },
      error: (error: HttpErrorResponse) => this.showBusinessError(error)
    });
  }

  private changeQuery(change: Partial<UserQuery>): void {
    this.query.update(current => ({ ...current, ...change }));
    this.load();
  }

  private showBusinessError(error: HttpErrorResponse): void {
    if (error.status === 409 || error.status === 404 || error.status === 400) {
      this.toast.error(error.error?.message ?? 'Operation failed');
    }
  }
}

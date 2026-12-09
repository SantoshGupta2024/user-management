import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { ProfileService } from '../../core/services/profile.service';
import { ToastService } from '../../core/services/toast.service';
import { FieldErrorsComponent } from '../../shared/field-errors/field-errors.component';
import { applyServerErrors, matchFields, passwordValidators } from '../../shared/validation';

@Component({
  selector: 'app-change-password',
  imports: [ReactiveFormsModule, FieldErrorsComponent],
  templateUrl: './change-password.component.html'
})
export class ChangePasswordComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly profileService = inject(ProfileService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly errorMessage = signal<string | null>(null);
  readonly saving = signal(false);

  readonly form = this.fb.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, ...passwordValidators]],
      confirmPassword: ['', Validators.required]
    },
    { validators: matchFields('newPassword', 'confirmPassword') }
  );

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.profileService.changePassword({ currentPassword, newPassword }).subscribe({
      next: () => {
        this.toast.success('Password changed.');
        this.router.navigate(['/profile']);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        if (error.status === 400) {
          this.errorMessage.set(applyServerErrors(this.form, error));
        }
      }
    });
  }
}

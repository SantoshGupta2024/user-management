import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { User } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { ProfileService } from '../../core/services/profile.service';
import { ToastService } from '../../core/services/toast.service';
import { FieldErrorsComponent } from '../../shared/field-errors/field-errors.component';
import { applyServerErrors, emailValidators, nameValidators } from '../../shared/validation';

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, RouterLink, DatePipe, FieldErrorsComponent],
  templateUrl: './profile.component.html'
})
export class ProfileComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly profileService = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly profile = signal<User | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly saving = signal(false);

  readonly form = this.fb.group({
    email: ['', emailValidators],
    firstName: ['', nameValidators],
    lastName: ['', nameValidators]
  });

  ngOnInit(): void {
    this.profileService.getProfile().subscribe(user => this.showProfile(user));
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    this.profileService.updateProfile(this.form.getRawValue()).subscribe({
      next: user => {
        this.saving.set(false);
        this.showProfile(user);
        this.auth.setCurrentUser(user);
        this.toast.success('Profile updated.');
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        if (error.status === 400 || error.status === 409) {
          this.errorMessage.set(applyServerErrors(this.form, error));
        }
      }
    });
  }

  private showProfile(user: User): void {
    this.profile.set(user);
    this.form.reset({ email: user.email, firstName: user.firstName, lastName: user.lastName });
  }
}

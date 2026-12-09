import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Role, User } from '../../../core/models/user.model';
import { ToastService } from '../../../core/services/toast.service';
import { UserService } from '../../../core/services/user.service';
import { FieldErrorsComponent } from '../../../shared/field-errors/field-errors.component';
import {
  applyServerErrors,
  emailValidators,
  nameValidators,
  passwordValidators,
  usernameValidators
} from '../../../shared/validation';

@Component({
  selector: 'app-user-form',
  imports: [ReactiveFormsModule, RouterLink, FieldErrorsComponent],
  templateUrl: './user-form.component.html'
})
export class UserFormComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly userService = inject(UserService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly id = input<string>();
  readonly loadedUser = signal<User | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly saving = signal(false);

  readonly form = this.fb.group({
    username: ['', usernameValidators],
    email: ['', emailValidators],
    firstName: ['', nameValidators],
    lastName: ['', nameValidators],
    password: ['', [Validators.required, ...passwordValidators]],
    role: ['USER' as Role, Validators.required],
    active: [true]
  });

  get isEdit(): boolean {
    return !!this.id();
  }

  ngOnInit(): void {
    if (!this.isEdit) {
      return;
    }
    this.form.controls.username.disable();
    this.form.controls.password.setValidators(passwordValidators);
    this.form.controls.password.updateValueAndValidity();
    this.userService.getUser(Number(this.id())).subscribe({
      next: user => {
        this.loadedUser.set(user);
        this.form.patchValue({
          username: user.username,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          active: user.active
        });
      },
      error: (error: HttpErrorResponse) => this.errorMessage.set(error.error?.message ?? 'Could not load user')
    });
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    const request$ = this.isEdit ? this.update() : this.create();
    request$.subscribe({
      next: user => {
        this.toast.success(`User ${user.username} ${this.isEdit ? 'updated' : 'created'}.`);
        this.router.navigate(['/users']);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        if (error.status === 400 || error.status === 409 || error.status === 404) {
          this.errorMessage.set(applyServerErrors(this.form, error));
        }
      }
    });
  }

  private create() {
    const value = this.form.getRawValue();
    return this.userService.createUser({
      username: value.username,
      email: value.email,
      firstName: value.firstName,
      lastName: value.lastName,
      password: value.password,
      role: value.role,
      active: value.active
    });
  }

  private update() {
    const value = this.form.getRawValue();
    return this.userService.updateUser(Number(this.id()), {
      email: value.email,
      firstName: value.firstName,
      lastName: value.lastName,
      role: value.role,
      active: value.active,
      newPassword: value.password ? value.password : null
    });
  }
}

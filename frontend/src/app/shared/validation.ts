import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';

import { ApiError } from '../core/models/user.model';

export const USERNAME_PATTERN = /^[a-zA-Z0-9._-]+$/;
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).+$/;

export const usernameValidators = [
  Validators.required,
  Validators.minLength(3),
  Validators.maxLength(50),
  Validators.pattern(USERNAME_PATTERN)
];
export const emailValidators = [Validators.required, Validators.email, Validators.maxLength(100)];
export const nameValidators = [Validators.required, Validators.maxLength(50)];
export const passwordValidators = [Validators.minLength(8), Validators.maxLength(64), Validators.pattern(PASSWORD_PATTERN)];

export function matchFields(field: string, confirmField: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const value = group.get(field)?.value;
    const confirm = group.get(confirmField)?.value;
    return value && confirm && value !== confirm ? { mismatch: true } : null;
  };
}

export function applyServerErrors(form: FormGroup, error: HttpErrorResponse): string {
  const body = error.error as ApiError | null;
  const fieldErrors = body?.fieldErrors ?? {};
  for (const field of Object.keys(fieldErrors)) {
    const control = form.get(field);
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), server: fieldErrors[field] });
      control.markAsTouched();
    }
  }
  return body?.message ?? 'Request failed';
}

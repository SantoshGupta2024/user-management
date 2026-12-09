import { Component, input } from '@angular/core';
import { AbstractControl } from '@angular/forms';

@Component({
  selector: 'app-field-errors',
  template: `
    @if (control().invalid && (control().touched || control().dirty)) {
      <div class="invalid-feedback d-block">
        @for (message of messages(); track message) {
          <div>{{ message }}</div>
        }
      </div>
    }
  `
})
export class FieldErrorsComponent {
  readonly control = input.required<AbstractControl>();
  readonly label = input('This field');

  messages(): string[] {
    const errors = this.control().errors ?? {};
    const label = this.label();
    const result: string[] = [];
    if (errors['required']) result.push(`${label} is required.`);
    if (errors['email']) result.push('Enter a valid email address.');
    if (errors['minlength']) result.push(`${label} must be at least ${errors['minlength'].requiredLength} characters.`);
    if (errors['maxlength']) result.push(`${label} must be at most ${errors['maxlength'].requiredLength} characters.`);
    if (errors['pattern']) result.push(this.patternMessage(label));
    if (errors['server']) result.push(`Server: ${errors['server']}`);
    return result;
  }

  private patternMessage(label: string): string {
    return label.toLowerCase().includes('password')
      ? `${label} must contain at least one letter and one digit.`
      : `${label} may contain only letters, digits, dot, underscore and hyphen.`;
  }
}

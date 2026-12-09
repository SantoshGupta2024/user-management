import { Component, inject } from '@angular/core';

import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  template: `
    <div class="toast-stack">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="alert alert-{{ toast.type }} alert-dismissible shadow-sm" role="alert">
          {{ toast.text }}
          <button type="button" class="btn-close" aria-label="Close" (click)="toastService.dismiss(toast.id)"></button>
        </div>
      }
    </div>
  `
})
export class ToastContainerComponent {
  protected readonly toastService = inject(ToastService);
}

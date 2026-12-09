import { Component, inject } from '@angular/core';

import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';

@Component({
  selector: 'app-confirm-dialog',
  template: `
    @if (dialog.request(); as req) {
      <div class="modal-backdrop-custom"></div>
      <div class="modal d-block" tabindex="-1" role="dialog" aria-modal="true">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">{{ req.title }}</h5>
              <button type="button" class="btn-close" aria-label="Close" (click)="dialog.close(false)"></button>
            </div>
            <div class="modal-body">{{ req.message }}</div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" (click)="dialog.close(false)">Cancel</button>
              <button type="button" class="btn btn-danger" (click)="dialog.close(true)">{{ req.confirmText }}</button>
            </div>
          </div>
        </div>
      </div>
    }
  `
})
export class ConfirmDialogComponent {
  protected readonly dialog = inject(ConfirmDialogService);
}

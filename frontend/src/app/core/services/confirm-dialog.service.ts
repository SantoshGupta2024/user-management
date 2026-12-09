import { Injectable, signal } from '@angular/core';

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmText: string;
  resolve: (confirmed: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly request = signal<ConfirmRequest | null>(null);

  confirm(title: string, message: string, confirmText = 'Confirm'): Promise<boolean> {
    return new Promise(resolve => this.request.set({ title, message, confirmText, resolve }));
  }

  close(confirmed: boolean): void {
    const current = this.request();
    this.request.set(null);
    current?.resolve(confirmed);
  }
}

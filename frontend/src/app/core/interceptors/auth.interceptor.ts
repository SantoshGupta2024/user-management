import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const toast = inject(ToastService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const isAuthCall = req.url.startsWith('api/auth/');
      if (error.status === 401 && !isAuthCall) {
        auth.clearCurrentUser();
        toast.warning('Your session has expired. Please sign in again.');
        router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
      } else if (error.status === 403) {
        toast.error(error.error?.message ?? 'You are not allowed to do that.');
      } else if (error.status === 0) {
        toast.error('Cannot reach the server. Is the backend running?');
      } else if (error.status >= 500) {
        toast.error('Server error. Check the backend log.');
      }
      return throwError(() => error);
    })
  );
};

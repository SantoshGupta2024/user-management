import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ChangePasswordRequest, UpdateProfileRequest, User } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);

  getProfile(): Observable<User> {
    return this.http.get<User>('api/profile');
  }

  updateProfile(request: UpdateProfileRequest): Observable<User> {
    return this.http.put<User>('api/profile', request);
  }

  changePassword(request: ChangePasswordRequest): Observable<void> {
    return this.http.put<void>('api/profile/password', request);
  }
}

import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <div class="text-center py-5">
      <h1 class="display-4">404</h1>
      <p class="lead">The page you are looking for does not exist.</p>
      <a class="btn btn-primary" routerLink="/">Go home</a>
    </div>
  `
})
export class NotFoundComponent {}

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LoginForm } from '@pray45/auth';
import { BrandMark } from '@pray45/ui';

/** `/autentificare?returnUrl=/cos` returns to the cart after sign-in (D-019). */
@Component({
  selector: 'app-login',
  imports: [BrandMark, LoginForm, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="bar">
      <a routerLink="/"><lib-brand-mark kind="logo" shape="rectangle" /></a>
    </header>
    <main>
      <lib-login-form [returnPath]="returnUrl()" />
    </main>
  `,
  styles: `
    :host {
      display: block;
      max-width: 960px;
      margin: 0 auto;
      padding: 0 16px 96px;
    }
    .bar {
      --brand-mark-size: 2.5rem;
      padding: 20px 0;
      border-bottom: 1px solid var(--line);
    }
    .bar a {
      color: inherit;
      text-decoration: none;
    }
    main {
      padding: 48px 0;
    }
  `,
})
export class Login {
  /** Bound from the query string (withComponentInputBinding). */
  readonly returnUrl = input<string>();
}

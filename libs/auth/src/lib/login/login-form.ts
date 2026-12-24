import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  AuthErrorCode,
  AuthService,
  safeReturnPath,
} from '../supabase/auth.service';

/** Visible texts, so each site can use its client's language (D-015). */
export interface LoginTexts {
  readonly title: string;
  readonly intro: string;
  readonly emailLabel: string;
  readonly send: string;
  readonly sentTitle: string;
  /** `{email}` is replaced with the address. */
  readonly sentIntro: string;
  readonly codeLabel: string;
  readonly verify: string;
  /** `{seconds}` is replaced with the remaining wait. */
  readonly resendIn: string;
  readonly resend: string;
  readonly changeEmail: string;
  readonly errors: Readonly<Record<AuthErrorCode, string>>;
}

export const LOGIN_TEXTS_RO: LoginTexts = {
  title: 'Intră în cont',
  intro:
    'Scrie adresa de email. Îți trimitem un link și un cod. Dacă nu ai cont, îl creăm acum.',
  emailLabel: 'Adresa de email',
  send: 'Trimite linkul',
  sentTitle: 'Verifică emailul',
  sentIntro:
    'Ți-am trimis un link și un cod la {email}. Deschide linkul sau scrie codul aici.',
  codeLabel: 'Codul de 6 cifre',
  verify: 'Intră',
  resendIn: 'Poți cere alt email în {seconds} s.',
  resend: 'Trimite din nou',
  changeEmail: 'Altă adresă',
  errors: {
    invalid_email: 'Adresa de email nu pare corectă.',
    invalid_code: 'Codul nu e corect sau a expirat.',
    rate_limited: 'Au fost trimise prea multe emailuri. Încearcă din nou peste câteva minute.',
    network: 'Nu ne-am putut conecta. Verifică internetul și încearcă din nou.',
    unknown: 'Ceva n-a mers. Încearcă din nou.',
  },
};

export const CODE_LENGTH = 6;
/** Supabase accepts one email per address per minute. */
export const RESEND_DELAY_SECONDS = 60;

/**
 * Sign-in by email (D-018): step one asks for the address, step two for the
 * code. Opening the link signs the user in without the code. Once signed in,
 * by either path, it navigates to `returnPath`.
 */
@Component({
  selector: 'lib-login-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sentTo(); as address) {
      <h1>{{ texts().sentTitle }}</h1>
      <p>{{ sentIntro(address) }}</p>
      <form (submit)="verify($event)">
        <label for="login-code">{{ texts().codeLabel }}</label>
        <input
          id="login-code"
          name="code"
          inputmode="numeric"
          autocomplete="one-time-code"
          pattern="[0-9]*"
          [attr.maxlength]="codeLength"
          [value]="code()"
          (input)="onCode($event)"
          [disabled]="busy()"
        />
        <button type="submit" class="primary" [disabled]="!codeComplete() || busy()">
          {{ texts().verify }}
        </button>
      </form>
      <p class="aside">
        @if (wait() > 0) {
          <span>{{ resendIn() }}</span>
        } @else {
          <button type="button" class="link" (click)="send()" [disabled]="busy()">
            {{ texts().resend }}
          </button>
        }
        <button type="button" class="link" (click)="changeEmail()">
          {{ texts().changeEmail }}
        </button>
      </p>
    } @else {
      <h1>{{ texts().title }}</h1>
      <p>{{ texts().intro }}</p>
      <form (submit)="send($event)">
        <label for="login-email">{{ texts().emailLabel }}</label>
        <input
          id="login-email"
          name="email"
          type="email"
          autocomplete="email"
          required
          [value]="email()"
          (input)="email.set(value($event))"
          [disabled]="busy()"
        />
        <button type="submit" class="primary" [disabled]="busy()">
          {{ texts().send }}
        </button>
      </form>
    }
    @if (error(); as code) {
      <p class="error" role="alert">{{ texts().errors[code] }}</p>
    }
  `,
  styles: `
    :host {
      --login-line: color-mix(in srgb, currentColor 22%, transparent);
      --login-muted: color-mix(in srgb, currentColor 72%, transparent);
      display: block;
      max-width: 28rem;
    }
    h1 {
      margin: 0 0 8px;
    }
    form {
      display: grid;
      gap: 8px;
      margin: 24px 0 16px;
    }
    label {
      font-family: var(--font-accent, inherit);
      font-size: 0.875rem;
    }
    input {
      font: inherit;
      color: inherit;
      background: transparent;
      border: 1px solid var(--login-line);
      border-radius: 8px;
      padding: 12px 14px;
    }
    #login-code {
      font-family: var(--font-accent, inherit);
      font-size: 1.5rem;
      letter-spacing: 0.3em;
    }
    button {
      font: inherit;
      cursor: pointer;
    }
    button:disabled {
      cursor: default;
      opacity: 0.6;
    }
    .primary {
      margin-top: 8px;
      border: 0;
      border-radius: 8px;
      padding: 12px 20px;
      font-weight: 600;
      background: var(--color-primary, currentColor);
      color: var(--color-on-primary, white);
    }
    .aside {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      color: var(--login-muted);
    }
    .link {
      border: 0;
      padding: 0;
      background: none;
      color: inherit;
      text-decoration: underline;
    }
    .error {
      font-weight: 600;
    }
  `,
})
export class LoginForm {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly returnPath = input<string | null | undefined>('/');
  readonly texts = input<LoginTexts>(LOGIN_TEXTS_RO);

  protected readonly codeLength = CODE_LENGTH;
  protected readonly email = signal('');
  protected readonly code = signal('');
  protected readonly sentTo = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly wait = signal(0);
  private readonly failure = signal<AuthErrorCode | null>(null);

  protected readonly error = computed(
    () => this.failure() ?? this.auth.linkError(),
  );
  protected readonly codeComplete = computed(
    () => this.code().length === CODE_LENGTH,
  );
  protected readonly resendIn = computed(() =>
    this.texts().resendIn.replace('{seconds}', String(this.wait())),
  );

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    // Covers the code, the link opened in this browser and an existing session.
    effect(() => {
      if (this.auth.status() === 'signed-in') {
        this.router.navigateByUrl(safeReturnPath(this.returnPath()));
      }
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  protected sentIntro(address: string): string {
    return this.texts().sentIntro.replace('{email}', address);
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected onCode(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    input.value = digits;
    this.code.set(digits);
    if (digits.length === CODE_LENGTH) {
      this.verify();
    }
  }

  protected async send(event?: Event): Promise<void> {
    event?.preventDefault();
    const address = this.sentTo() ?? this.email().trim();
    if (address === '' || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.failure.set(null);
    const error = await this.auth.sendLink(
      address,
      safeReturnPath(this.returnPath()),
    );
    this.busy.set(false);
    this.failure.set(error);
    if (error === null) {
      this.sentTo.set(address);
      this.code.set('');
      this.startWait();
    }
  }

  protected async verify(event?: Event): Promise<void> {
    event?.preventDefault();
    const address = this.sentTo();
    if (address === null || !this.codeComplete() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.failure.set(null);
    const error = await this.auth.verifyCode(address, this.code());
    this.busy.set(false);
    this.failure.set(error);
    // On success, the effect above navigates once the session arrives.
  }

  protected changeEmail(): void {
    this.sentTo.set(null);
    this.code.set('');
    this.failure.set(null);
  }

  private startWait(): void {
    clearInterval(this.timer);
    this.wait.set(RESEND_DELAY_SECONDS);
    this.timer = setInterval(() => {
      this.wait.update((seconds) => Math.max(0, seconds - 1));
      if (this.wait() === 0) {
        clearInterval(this.timer);
      }
    }, 1000);
  }
}

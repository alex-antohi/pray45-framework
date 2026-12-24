import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthError, Session } from '@supabase/supabase-js';
import { AccessService } from '../access/access.service';
import { SUPABASE_CLIENT } from './supabase-client';

/** `unknown` until the browser has read the stored session; always on the server. */
export type AuthStatus = 'unknown' | 'signed-in' | 'signed-out';

/** Errors the interface can explain, independent of Supabase's wording. */
export type AuthErrorCode =
  | 'invalid_email'
  | 'invalid_code'
  | 'rate_limited'
  | 'network'
  | 'unknown';

/**
 * Email sign-in without passwords (D-018): one email carries both a link and
 * a 6-digit code, and the same request creates the account on first use.
 * The session lives in the browser only.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly client = inject(SUPABASE_CLIENT);
  private readonly access = inject(AccessService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly session = signal<Session | null | undefined>(undefined);
  private lastUserId: string | null | undefined = undefined;

  readonly status = computed<AuthStatus>(() => {
    const session = this.session();
    if (session === undefined) {
      return 'unknown';
    }
    return session === null ? 'signed-out' : 'signed-in';
  });
  readonly email = computed(() => this.session()?.user.email ?? null);
  /** Set when the page was opened from a link that failed, e.g. an expired one. */
  readonly linkError = signal<AuthErrorCode | null>(null);

  constructor() {
    if (!this.browser) {
      return;
    }
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      this.session.set(session);
      const userId = session?.user.id ?? null;
      if (userId !== this.lastUserId) {
        this.lastUserId = userId;
        // Supabase calls this inside its own lock; another Supabase call made
        // here would wait for that lock forever, so it runs afterwards.
        setTimeout(() => this.access.reload());
      }
    });
    inject(DestroyRef).onDestroy(() => data.subscription.unsubscribe());

    // A link that fails (expired, already used) returns its error in the URL.
    this.client.auth.initialize().then(({ error }) => {
      if (error) {
        this.linkError.set(authErrorCode(error));
      }
    });
  }

  /** Sends the email with the link and the code. Returns null on success. */
  async sendLink(email: string, returnPath = '/'): Promise<AuthErrorCode | null> {
    const { error } = await this.client.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: true,
        emailRedirectTo: this.redirectUrl(returnPath),
      },
    });
    return error ? authErrorCode(error) : null;
  }

  /** Signs in with the 6-digit code from the email. Returns null on success. */
  async verifyCode(email: string, code: string): Promise<AuthErrorCode | null> {
    const { error } = await this.client.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'email',
    });
    return error ? authErrorCode(error) : null;
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut();
  }

  private redirectUrl(returnPath: string): string | undefined {
    return this.browser
      ? new URL(safeReturnPath(returnPath), window.location.origin).href
      : undefined;
  }
}

/**
 * Keeps sign-in redirects on this site. Anything that is not a plain path
 * (an absolute URL, `//host` or `/\host`) falls back to the home page.
 */
export function safeReturnPath(path: string | null | undefined): string {
  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.startsWith('/\\')
  ) {
    return '/';
  }
  return path;
}

export function authErrorCode(error: AuthError): AuthErrorCode {
  switch (error.code) {
    case 'email_address_invalid':
    case 'validation_failed':
      return 'invalid_email';
    // Supabase reports a wrong code and an expired one the same way.
    case 'otp_expired':
    case 'invalid_credentials':
      return 'invalid_code';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'rate_limited';
  }
  if (error.status === 429) {
    return 'rate_limited';
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) {
    return 'network';
  }
  return 'unknown';
}

import { TestBed } from '@angular/core/testing';
import { AuthError, Session } from '@supabase/supabase-js';
import { AccessService, provideAccess } from '../access/access.service';
import { NO_ACCESS } from '../access/access.model';
import { authErrorCode, AuthService, safeReturnPath } from './auth.service';
import { SUPABASE_CLIENT } from './supabase-client';

type Listener = (event: string, session: Session | null) => void;

function fakeClient(initializeError: AuthError | null = null) {
  let listener: Listener = () => undefined;
  const auth = {
    onAuthStateChange: vi.fn((callback: Listener) => {
      listener = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    }),
    initialize: vi.fn(async () => ({ error: initializeError })),
    signInWithOtp: vi.fn(async () => ({ data: {}, error: null as AuthError | null })),
    verifyOtp: vi.fn(async () => ({ data: {}, error: null as AuthError | null })),
    signOut: vi.fn(async () => ({ error: null })),
  };
  return { auth, emit: (event: string, session: Session | null) => listener(event, session) };
}

function session(id: string, email = `${id}@example.com`): Session {
  return { user: { id, email } } as Session;
}

function setup(client = fakeClient()) {
  const load = vi.fn(async () => NO_ACCESS);
  TestBed.configureTestingModule({
    providers: [
      { provide: SUPABASE_CLIENT, useValue: client },
      provideAccess(() => load),
    ],
  });
  return { client, load, auth: TestBed.inject(AuthService) };
}

describe('AuthService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is unknown until Supabase reports the stored session', () => {
    const { client, auth } = setup();
    expect(auth.status()).toBe('unknown');
    client.emit('INITIAL_SESSION', null);
    expect(auth.status()).toBe('signed-out');
    client.emit('SIGNED_IN', session('a'));
    expect(auth.status()).toBe('signed-in');
    expect(auth.email()).toBe('a@example.com');
  });

  it('reloads access only when the user changes, outside the Supabase callback', () => {
    const { client, auth } = setup();
    const reload = vi.spyOn(TestBed.inject(AccessService), 'reload');
    expect(auth.status()).toBe('unknown');

    client.emit('INITIAL_SESSION', session('a'));
    expect(reload).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(reload).toHaveBeenCalledTimes(1);

    client.emit('TOKEN_REFRESHED', session('a'));
    vi.runAllTimers();
    expect(reload).toHaveBeenCalledTimes(1);

    client.emit('SIGNED_OUT', null);
    vi.runAllTimers();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('sends the link back to the requested page on this site', async () => {
    const { client, auth } = setup();
    await expect(auth.sendLink(' ana@example.com ', '/cos?x=1')).resolves.toBeNull();
    expect(client.auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/cos?x=1`,
      },
    });
  });

  it('never sends the link to another site', async () => {
    const { client, auth } = setup();
    await auth.sendLink('ana@example.com', '//evil.example');
    expect(client.auth.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo: `${window.location.origin}/`,
        }),
      }),
    );
  });

  it('verifies the code as an email OTP and explains failures', async () => {
    const { client, auth } = setup();
    client.auth.verifyOtp.mockResolvedValueOnce({
      data: {},
      error: new AuthError('Token has expired or is invalid', 403, 'otp_expired'),
    });
    await expect(auth.verifyCode('ana@example.com', '123456')).resolves.toBe(
      'invalid_code',
    );
    expect(client.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      token: '123456',
      type: 'email',
    });
  });

  it('reports a failed link from the URL', async () => {
    const { auth } = setup(
      fakeClient(new AuthError('Email link is invalid or has expired', 403, 'otp_expired')),
    );
    await vi.runAllTimersAsync();
    expect(auth.linkError()).toBe('invalid_code');
  });
});

describe('safeReturnPath', () => {
  it.each([
    ['/cos', '/cos'],
    ['/a?b=1#c', '/a?b=1#c'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['https://evil.example', '/'],
    ['cos', '/'],
    [null, '/'],
    [undefined, '/'],
  ])('%s → %s', (path, expected) => {
    expect(safeReturnPath(path)).toBe(expected);
  });
});

describe('authErrorCode', () => {
  it.each([
    [new AuthError('x', 400, 'email_address_invalid'), 'invalid_email'],
    [new AuthError('x', 429, 'over_email_send_rate_limit'), 'rate_limited'],
    [new AuthError('x', 429, undefined), 'rate_limited'],
    [new AuthError('x', 500, 'unexpected_failure'), 'unknown'],
  ])('%s', (error, expected) => {
    expect(authErrorCode(error)).toBe(expected);
  });
});

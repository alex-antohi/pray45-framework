import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthErrorCode, AuthService, AuthStatus } from '../supabase/auth.service';
import { LOGIN_TEXTS_RO, LoginForm, RESEND_DELAY_SECONDS } from './login-form';

function fakeAuth() {
  return {
    status: signal<AuthStatus>('signed-out'),
    linkError: signal<AuthErrorCode | null>(null),
    sendLink: vi.fn(async (): Promise<AuthErrorCode | null> => null),
    verifyCode: vi.fn(async (): Promise<AuthErrorCode | null> => null),
  };
}

async function setup(returnPath = '/cos') {
  const auth = fakeAuth();
  TestBed.configureTestingModule({
    imports: [LoginForm],
    providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
  });
  const navigate = vi
    .spyOn(TestBed.inject(Router), 'navigateByUrl')
    .mockResolvedValue(true);
  const fixture = TestBed.createComponent(LoginForm);
  fixture.componentRef.setInput('returnPath', returnPath);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { auth, navigate, fixture, el };
}

function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

async function sendEmail(ctx: Awaited<ReturnType<typeof setup>>, email = 'ana@example.com') {
  type(ctx.el.querySelector('#login-email') as HTMLInputElement, email);
  ctx.el.querySelector('form')?.dispatchEvent(new Event('submit'));
  await ctx.fixture.whenStable();
}

describe('LoginForm', () => {
  afterEach(() => vi.useRealTimers());

  it('sends the link, then asks for the code', async () => {
    const ctx = await setup();
    await sendEmail(ctx);
    expect(ctx.auth.sendLink).toHaveBeenCalledWith('ana@example.com', '/cos');
    expect(ctx.el.textContent).toContain('ana@example.com');
    expect(ctx.el.querySelector('#login-code')).not.toBeNull();
  });

  it('submits the code once all six digits are typed, ignoring other characters', async () => {
    const ctx = await setup();
    await sendEmail(ctx);
    const code = ctx.el.querySelector('#login-code') as HTMLInputElement;
    type(code, '12 3');
    expect(ctx.auth.verifyCode).not.toHaveBeenCalled();
    type(code, '12 34-56');
    await ctx.fixture.whenStable();
    expect(code.value).toBe('123456');
    expect(ctx.auth.verifyCode).toHaveBeenCalledWith('ana@example.com', '123456');
  });

  it('shows the error in the site language', async () => {
    const ctx = await setup();
    await sendEmail(ctx);
    ctx.auth.verifyCode.mockResolvedValueOnce('invalid_code');
    type(ctx.el.querySelector('#login-code') as HTMLInputElement, '000000');
    await ctx.fixture.whenStable();
    expect(ctx.el.querySelector('[role=alert]')?.textContent).toContain(
      LOGIN_TEXTS_RO.errors.invalid_code,
    );
  });

  it('stays on the first step when sending fails', async () => {
    const ctx = await setup();
    ctx.auth.sendLink.mockResolvedValueOnce('rate_limited');
    await sendEmail(ctx);
    expect(ctx.el.querySelector('#login-email')).not.toBeNull();
    expect(ctx.el.querySelector('[role=alert]')?.textContent).toContain(
      LOGIN_TEXTS_RO.errors.rate_limited,
    );
  });

  it('offers to resend only after the wait', async () => {
    // Only the countdown; Angular's own scheduling keeps real timers.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const ctx = await setup();
    await sendEmail(ctx);
    expect(ctx.el.textContent).not.toContain(LOGIN_TEXTS_RO.resend);
    vi.advanceTimersByTime((RESEND_DELAY_SECONDS - 1) * 1000);
    await ctx.fixture.whenStable();
    expect(ctx.el.textContent).toContain('1 s');
    vi.advanceTimersByTime(1000);
    await ctx.fixture.whenStable();
    expect(ctx.el.textContent).toContain(LOGIN_TEXTS_RO.resend);
  });

  it('returns to the requested page once signed in, by code or by link', async () => {
    const ctx = await setup('/cos');
    ctx.auth.status.set('signed-in');
    await ctx.fixture.whenStable();
    expect(ctx.navigate).toHaveBeenCalledWith('/cos');
  });

  it('never navigates to another site', async () => {
    const ctx = await setup('https://evil.example');
    ctx.auth.status.set('signed-in');
    await ctx.fixture.whenStable();
    expect(ctx.navigate).toHaveBeenCalledWith('/');
  });
});

import { signal } from '@angular/core';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  AccessService,
  AccessSnapshot,
  AuthService,
  AuthStatus,
  provideAccess,
} from '@pray45/auth';
import { provideBrand } from '@pray45/ui';
import { App, BRAND_PERMISSION } from './app';
import { appRoutes } from './app.routes';
import { sandboxBrand } from './brand.config';
import { Home } from './pages/home';

const SUPER_ADMIN = { key: 'super_admin', rank: 1000 };

function fakeAuth(status: AuthStatus, email: string | null = null) {
  return {
    status: signal(status),
    email: signal(email),
    signOut: vi.fn(async () => undefined),
  };
}

async function setup(
  permissions: string[],
  auth = fakeAuth('signed-out'),
  role: AccessSnapshot['role'] = SUPER_ADMIN,
) {
  await TestBed.configureTestingModule({
    imports: [App, Home],
    providers: [
      provideRouter([]),
      provideBrand(sandboxBrand),
      provideAccess(() => async () => ({ role, permissions })),
      { provide: AuthService, useValue: auth },
    ],
  }).compileComponents();
  return auth;
}

async function renderApp() {
  const fixture = TestBed.createComponent(App);
  await TestBed.inject(AccessService).ready();
  await fixture.whenStable();
  return fixture;
}

async function renderHome() {
  const fixture = TestBed.createComponent(Home);
  await TestBed.inject(AccessService).ready();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('App', () => {
  it('shows the style picker on every page to users with the permission', async () => {
    await setup([BRAND_PERMISSION]);
    const fixture = await renderApp();
    const [picker] = await fixture.getDeferBlocks();
    await picker.render(DeferBlockState.Complete);
    expect(
      fixture.nativeElement.querySelector('lib-brand-picker'),
    ).not.toBeNull();
  });

  it('hides the style picker from everyone else', async () => {
    await setup([]);
    const fixture = await renderApp();
    expect(await fixture.getDeferBlocks()).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('lib-brand-picker')).toBeNull();
  });

  it('has a sign-in page', () => {
    expect(appRoutes.map((route) => route.path)).toContain('autentificare');
  });
});

describe('Home', () => {
  it('renders the brand name', async () => {
    await setup([]);
    const el = await renderHome();
    expect(el.querySelector('h1')?.textContent).toContain('Pray45 Sandbox');
    expect(el.querySelectorAll('lib-brand-mark').length).toBe(7);
  });

  it('shows nothing about the account until the session is known', async () => {
    await setup([], fakeAuth('unknown'));
    const el = await renderHome();
    expect(el.querySelector('.account')?.textContent?.trim()).toBe('');
  });

  it('links to the sign-in page when signed out', async () => {
    await setup([]);
    const el = await renderHome();
    const link = el.querySelector<HTMLAnchorElement>('.account a');
    expect(link?.textContent?.trim()).toBe('Intră');
    expect(link?.getAttribute('href')).toBe('/autentificare?returnUrl=%2F');
  });

  it('shows who is signed in, their role, and signs out', async () => {
    const auth = await setup([], fakeAuth('signed-in', 'ana@example.com'));
    const el = await renderHome();
    expect(el.querySelector('.who')?.textContent).toContain('ana@example.com');
    expect(el.querySelector('.role')?.textContent).toBe('super_admin');
    el.querySelector<HTMLButtonElement>('.account button')?.click();
    expect(auth.signOut).toHaveBeenCalled();
  });

  it('says when the account has no role yet (D-044)', async () => {
    await setup([], fakeAuth('signed-in', 'nou@example.com'), null);
    const el = await renderHome();
    expect(el.querySelector('.role')?.textContent).toBe('fără rol');
  });
});

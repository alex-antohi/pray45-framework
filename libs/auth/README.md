# auth

Acces pe bază de permisiuni, refolosibil de orice aplicație (D-034, D-036, D-037, D-038). Framework-ul definește doar rolul `super_admin`. Celelalte roluri și permisiuni sunt date pe care le adaugă fiecare aplicație.

Partea din baza de date e în `supabase/migrations/`.

## Reguli

- Codul verifică permisiuni, nu roluri.
- Permisiunea unui utilizator este excepția lui, dacă are una; altfel, valoarea implicită a rolului.
- O schimbare a valorilor implicite ajunge imediat la toți utilizatorii rolului, mai puțin la cei cu o excepție.
- Toate verificările depind doar de permisiuni. Pentru a citi conturile unui rol e nevoie de `<rol>.manage`.
- Rangul contează doar la schimbarea accesului. Activarea, dezactivarea și resetarea unei permisiuni cer: `<rol>.manage` pentru rolul contului vizat, rang mai mare decât acel cont, un rol care poate primi permisiunea și deținerea permisiunii de către cel care acționează.
- Interfața doar afișează sau ascunde. Accesul real e impus de RLS.

## Ce adaugă fiecare aplicație

Roluri și permisiuni, într-o migrare proprie sau din aplicație (vezi mai jos). Rangul mai mare gestionează rangul mai mic, iar rangul cel mai mic, sub `super_admin`, e rolul conturilor noi. Până există un astfel de rol, contul nou nu are acces.

```sql
insert into public.roles (key, rank) values
  ('<rol_de_jos>', 10),
  ('<rol_de_sus>', 20);

-- is_default = true: activă implicit
-- is_default = false: dezactivată, dar se poate acorda
-- fără rând: rolul nu o poate avea niciodată
insert into public.role_permissions (role, permission, is_default) values
  ('<rol_de_jos>', '<modul>.<actiune>', true),
  ('<rol_de_sus>', '<modul>.<actiune>', true),
  ('<rol_de_sus>', '<rol_de_jos>.manage', true);
```

Rangul cel mai mare nu se poate atribui din aplicație. Se setează cu cheia `service_role`:

```sql
insert into public.profiles (id, role) values ('<id_utilizator>', 'super_admin')
on conflict (id) do update set role = excluded.role;
```

## În Angular

```ts
// app.config.ts
provideSupabase({ url: '<url>', publishableKey: '<cheie_publica>' });

// rute: doar cu RenderMode.Client (D-010)
{ path: 'rapoarte', canMatch: [requires({ anyOf: ['<a>', '<b>'] })], loadComponent: ... }

// meniu
readonly menu = computed(() =>
  filterByAccess(MENU, (rule) => this.access.can(rule)),
);
```

```html
@if (access.can('<modul>.<actiune>')) {
  <button>...</button>
}
```

Accesul se reîncarcă singur când se schimbă utilizatorul autentificat. După o schimbare a permisiunilor, apelează `access.reload()`.

## Autentificare

Doar pe email, fără parole (D-018, D-054). Emailul conține un link și un cod de 6 cifre. Linkul autentifică dispozitivul pe care se deschide, iar codul pe cel pe care e scris. Prima autentificare creează contul.

```ts
// rute
{ path: 'autentificare', loadComponent: () => import('./pages/login') }

// app.routes.server.ts: sesiunea e doar în browser
{ path: 'autentificare', renderMode: RenderMode.Client }
```

```html
<!-- returnPath: unde se întoarce după autentificare, doar căi din același site -->
<lib-login-form [returnPath]="returnUrl()" [texts]="textele_site-ului" />
```

`AuthService` are `status()` (`unknown` până când browserul citește sesiunea, mereu pe server; apoi `signed-in` sau `signed-out`), `email()`, `sendLink()`, `verifyCode()` și `signOut()`.

### Configurarea proiectului Supabase

Pentru fiecare proiect (D-013), în dashboard. Nu folosi `supabase config push`, pentru că suprascrie toată configurarea Auth.

1. **Authentication → URL Configuration**
   - Site URL: domeniul de producție al site-ului.
   - Redirect URLs: `<domeniu>/**` pentru fiecare domeniu, plus `http://localhost:4200/**` și, pentru sandbox, `https://*-pray-45.vercel.app/**` (preview-urile Vercel).
2. **Authentication → Emails**: șabloanele **Magic link** și **Confirm signup**, copiate din `supabase/templates/magic_link.html` și `supabase/templates/confirmation.html`, cu subiectele din `supabase/config.toml`. Ambele trebuie să conțină `{{ .ConfirmationURL }}` și `{{ .Token }}`.
3. **Authentication → Providers → Email**: lungimea codului (Email OTP Length) 6.

Până la Resend (D-014), Supabase trimite doar câteva emailuri pe oră. Pentru teste: `node tools/dev-login.mjs <email>` (D-046).

## În baza de date

```sql
create policy "..." on public.tabel for select to authenticated
  using ((select access.has_permission('<modul>.<actiune>')));
```

Rolurile și permisiunile unui cont se schimbă doar prin `set_user_role` și `set_user_permission`. Pentru `set_user_permission`, `is_granted = null` șterge excepția.

Cine are `roles.manage` poate crea roluri sub rangul lui cu `create_role(cheie, rang)` și le poate schimba valorile implicite cu `set_role_permission(rol, permisiune, activa)`. `activa = null` scoate permisiunea din rol.

## Teste

Codul Angular:

```bash
npx nx test auth
```

Regulile din baza de date (`supabase/tests/`):

```bash
npx nx test supabase
```

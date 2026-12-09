# Architecture

This page describes how the framework works today. The source of truth for decisions is `docs/decizii.md` (in Romanian). The code is the source of truth for behaviour.

## 1. System overview

The browser loads the Angular app from Vercel. The app server renders public pages (SSR). Sign-in and access checks go from the browser to Supabase.

```mermaid
flowchart LR
    Browser["Browser"]
    subgraph Vercel["Vercel (Ireland, dub1)"]
        SSR["Angular 21 SSR<br/>apps/sandbox"]
    end
    subgraph Supabase["Supabase (eu-west-1)"]
        Auth["Supabase Auth"]
        API["Data API<br/>(RPC my_access)"]
        PG[("Postgres<br/>public + access schema")]
        RLS{{"RLS policies"}}
    end
    Mail["Email sender<br/>(SMTP, Resend planned)"]

    Browser -- "HTML, JS (SSR)" --> SSR
    Browser -- "sign-in, session" --> Auth
    Browser -- "publishable key, rpc" --> API
    Auth -- "writes auth.users" --> PG
    Auth -- "link and code" --> Mail
    API --> RLS
    RLS --> PG
```

Notes:

- The browser holds only the Supabase URL and the publishable key. The `service_role` key never reaches the browser (see `AGENTS.md`).
- Pages that need an account render only in the browser (D-010, D-054). The server sends no account data.
- Access rules live in Postgres. The Angular guards only decide what the interface shows.
- Supabase Edge Functions and Stripe are planned (D-003, D-005). They are not in the repository yet, so they are not drawn.

## 2. Passwordless sign-in

> In progress: the sign-in flow is being built on the `feat/magic-link-login` branch.

The user enters an email address. Supabase sends one email with a link and a 6-digit code (D-018). Either one signs the user in. A new address creates an account on first use.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Form as LoginForm / AuthService
    participant Auth as Supabase Auth
    participant DB as Postgres
    participant Mail as Email

    User->>Form: Enters email
    Form->>Auth: signInWithOtp (shouldCreateUser, emailRedirectTo)
    Auth->>DB: Creates auth.users row if new
    DB-->>DB: handle_new_user gives the lowest role
    Auth->>Mail: Sends link and 6-digit code
    alt Opens the link
        Mail-->>User: Link to /autentificare or return path
        User->>Form: App loads with session in the URL
        Form->>Auth: initialize() stores the session
    else Types the code
        User->>Form: Enters the 6 digits
        Form->>Auth: verifyOtp (type email)
        Auth-->>Form: Session
    end
    Auth-->>Form: onAuthStateChange (signed in)
    Form->>DB: rpc my_access
    DB-->>Form: role, rank, permissions
```

Notes:

- The email template is `supabase/templates/magic_link.html`. It uses `{{ .ConfirmationURL }}` and `{{ .Token }}`.
- The return path is checked. Anything other than a plain path on the same site goes to `/` (`safeReturnPath`).
- Redirect addresses and email templates are set by hand in the hosted Supabase dashboard (D-054). This step is still proposed.
- The session stays in the browser only.

## 3. Roles and permissions

The framework does not define business roles. Each app adds roles and permissions as data (D-038). The only role the migrations create is `super_admin`. The table below shows the rules in code and the role names planned in D-008.

Legend: **Yes** = granted by the migrations. **No** = not granted. **App** = each app decides (rows in `role_permissions`). **Planned** = named in the decision log, not in code yet.

| Permission or action | client | staff | admin | super_admin | Source |
|---|---|---|---|---|---|
| Sign in with email | Yes | Yes | Yes | Yes | `signInWithOtp`, D-018 |
| Read own profile and own permissions | Yes | Yes | Yes | Yes | RLS on `profiles`, `role_permissions`, `user_permission_overrides` |
| Read the list of roles | Yes | Yes | Yes | Yes | RLS on `roles` (`using (true)`) |
| Read or change accounts of a lower role | No | Planned | Planned | Yes | `<role>.manage` and higher rank (`can_manage_user`) |
| Change a user's role | No | No | Planned | Yes | `set_user_role` |
| Grant or reset a permission on a user | No | No | Planned | Yes | `set_user_permission`; only permissions the actor holds |
| Create a role | No | No | No | Yes | `roles.manage` (`create_role`) |
| Change which permissions a role can hold | No | No | No | Yes | `roles.manage`, higher rank (`set_role_permission`) |
| See the style picker (`libs/ui`) | No | No | No | Yes | `brand.manage` (seed in `20261113120000_brand_permission.sql`) |
| Give the top rank (super_admin) to an account | No | No | No | Service key only | D-035, script with `service_role` |
| Orders, reports, products | App | App | App | App | Not in the framework. Test fixtures only (see below). |

Rank rules:

- New accounts get the lowest rank that is not the top rank (`handle_new_user`). The top rank is never given from the app.
- A user manages only a lower rank, and only with `<role>.manage` (`can_manage_role`).
- Changing a role clears that user's permission exceptions.

The test fixtures in `supabase/tests/access_control.test.mjs` use other role names (`member`, `staff`, `manager`, `super_admin`). They show how an app would fill the data. They are not framework defaults.

## 4. Top 5 decisions

Summaries of entries in `docs/decizii.md`. The Romanian text there is the full record.

| ID | Decision | Why |
|---|---|---|
| D-004 | Supabase for Postgres, Auth and Storage. | One managed service gives the database, sign-in and file storage. Access rules can live in the database (RLS). |
| D-018 | Sign-in by email only, with no passwords. The email has a link and a 6-digit code. | Small clients do not need passwords. The code works when the link opens on another device. |
| D-038 | Roles and permissions are data supplied by each app. The framework defines no roles, except the top one. | Client sites need different roles. One generic model avoids a new access model for each site. |
| D-035 | `super_admin` is the only role that creates admins. It is set by a script with the service key, not from the app. | Stops an admin from naming other admins or giving rights they do not have. |
| D-040 | Database and server functions run in Ireland (`eu-west-1`, `dub1`). | Keeps personal data in the EU and puts the server next to the data. This replaces D-020 and D-033. |

## Related files

- `docs/decizii.md`: full decision log.
- `libs/auth/README.md`: how an app uses roles and permissions.
- `supabase/migrations/`: the only way to change the database schema.
- `supabase/tests/`: tests that run every migration on PGlite and check the rules.

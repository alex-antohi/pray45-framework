# Configurare email: Resend ca SMTP în Supabase Auth

## Scop

Emailul inclus în Supabase trimite doar 2 emailuri pe oră, deci nu ajunge pentru autentificarea prin link (D-014, D-018). Resend trimite emailurile de autentificare în locul lui.

Toți pașii de aici se fac manual, din browser și din dashboard-ul Supabase (D-054). Nimic din această configurare nu intră în repo.

## Ce e blocat

Trimiterea emailurilor cere un domeniu verificat în Resend. Domeniul depinde de două decizii:

- Q-13: numele și domeniul marketplace-ului de servicii.
- Q-10: `pray45.io` e provizoriu.

**Pașii 2–7 așteaptă aceste răspunsuri.** Pasul 1 se poate face acum.

## Pașii utilizatorului

1. Creează un cont Resend la https://resend.com. Planul gratuit are 100 de emailuri pe zi, 3 000 pe lună și 3 domenii.
2. **[Așteaptă Q-13 / Q-10]** În Resend, mergi la Domains și apeși Add Domain. Folosește un subdomeniu pentru emailurile de autentificare, de exemplu `auth.<domeniu>`, cum recomandă Resend și Supabase. Alege regiunea EU (Irlanda), dacă e disponibilă.
3. **[Așteaptă Q-13 / Q-10]** Adaugă înregistrările DNS pe care le arată Resend, exact cum apar: DKIM (TXT), SPF (TXT și MX pe subdomeniul `send`). Nu activa proxy-ul pentru ele (în Cloudflare, nor gri). Așteaptă statusul „Verified”, care poate dura de la 15 minute până la 72 de ore. Apoi adaugă o înregistrare DMARC (TXT). Este recomandată, dar nu obligatorie.
4. **[Așteaptă Q-13 / Q-10]** În Resend, mergi la API Keys și creezi o cheie cu **Sending access**, limitată la acest domeniu. Copiezi cheia o singură dată și o salvezi într-un manager de parole. Nu o lipești niciodată în repo, în chat sau pe un card Trello.
5. **[Așteaptă Q-13 / Q-10]** În dashboard-ul Supabase, mergi la Authentication → Email → SMTP Settings (`https://supabase.com/dashboard/project/_/auth/smtp`). Activezi SMTP personalizat și completezi:
   - Sender email: `no-reply@auth.<domeniu>`
   - Sender name: numele site-ului
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: cheia API de la pasul 4

   Salvezi.
6. **[Așteaptă Q-13 / Q-10]** În dashboard-ul Supabase, mergi la Authentication → Rate Limits. După pasul 5, limita de emailuri devine 30 pe oră. Ridic-o doar atât cât permite planul Resend (planul gratuit: 100 pe zi).
7. **[Așteaptă Q-13 / Q-10]** Testează. Deschizi `/autentificare`, ceri un link cu o adresă reală și verifici că emailul ajunge, că linkul și codul de 6 cifre funcționează și că mesajul nu e în spam. Verifici starea livrării în Resend, la Emails.

## De repetat pentru fiecare proiect Supabase

Fiecare client are propriul proiect Supabase (D-013). Pentru fiecare proiect repeți pașii 2–7 de mai sus. Pe lângă aceștia, configurezi și Site URL, Redirect URLs și șabloanele din `supabase/templates/` (D-054).

Proiectul Supabase al marketplace-ului este nou (D-056), deci are nevoie de toată configurarea.

## Ce nu se face

- Nu rulezi `supabase config push`.
- Nu pui cheia API în `supabase/config.toml`, în Angular sau în git.
- Nu pui setările SMTP în repo.

## După

Când pasul 7 trece, spune agentului: D-014 devine Implementată (partea SMTP) și se actualizează rândul din README cu stack-ul.

Emailurile tranzacționale din Edge Functions vin în etapa 4 (D-058).

## Surse

- https://resend.com/docs/send-with-supabase-smtp
- https://supabase.com/docs/guides/auth/auth-smtp
- https://resend.com/docs/dashboard/domains/introduction

# Plan: marketplace de servicii („OLX pentru servicii”)

- **Status:** Direcția e acceptată (D-055, D-061). Restul e Propus (D-056 … D-060).
- **Data:** 2026-12-09

## 1. Ideea

Un site unde oamenii găsesc prestatori de servicii locale: instalatori, electricieni, „omul cu duba”, saloane de coafură, saloane de unghii, frizerii etc. Fiecare prestator își face o pagină proprie, în stilul site-ului. Vizitatorul caută după categorie și oraș, vede pagini și recenzii, apoi îl contactează pe prestator.

Există două tipuri de prestatori, cu nevoi diferite:

| Tip | Exemple | Ce contează pentru client |
|---|---|---|
| **Mobil** (merge la client) | instalator, electrician, mutări cu duba | zona deservită, disponibilitatea, prețul orientativ, cererea de ofertă |
| **Cu sediu** (clientul vine) | coafor, unghii, frizerie | adresa, programul, lista de servicii cu prețuri, programarea |

MVP-ul acoperă ambele tipuri prin **cerere de contact sau de ofertă**. Programările cu calendar vin în etapa a doua.

## 2. Unde suntem acum

Proiectul e în **faza 1** (README):

- Există: workspace-ul Nx, Angular 21 cu SSR pe Vercel, `libs/auth` (roluri, permisiuni, RLS testat), `libs/ui` (stilul: fonturi, culori, logo, picker), Supabase în Irlanda.
- În lucru, necomis pe `feat/magic-link-login`: autentificarea cu link și cod de 6 cifre (D-018, D-054).
- Lipsesc: Tailwind și PrimeNG (D-012, amânate), Resend (D-014), Stripe, Edge Functions, orice model de date în afara accesului.

Ce se refolosește direct pentru marketplace: autentificarea fără parolă, rolurile și permisiunile, stilul, SSR-ul (important pentru SEO), deploy-ul pe Vercel și testele RLS.

## 3. Ce contrazice deciziile existente

| Decizie | Conflict | Propunere |
|---|---|---|
| D-001 (scopul) | Framework-ul e pentru site-uri de clienți, nu pentru o platformă proprie. | **Acceptat:** marketplace-ul devine `apps/servicii`, „un client” al framework-ului (D-055). Sandbox-ul se șterge, iar `libs/` rămân generice, ca să poată fi refolosite (D-061). |
| D-013 (un proiect Supabase per client) | Fără conflict real, dacă marketplace-ul are propriul proiect Supabase. | Un proiect Supabase nou pentru marketplace. Prestatorii sunt separați prin RLS, nu prin proiecte (D-056). |
| D-050 (stilul stă în cod) | Prestatorii nu își aleg culorile și fonturile. | Paginile prestatorilor folosesc stilul site-ului. Prestatorul alege doar conținutul: poze, logo, texte, servicii (D-057). |
| `libs/auth` (un rol per utilizator, schimbat doar de un rang mai mare) | Un rol global nu spune *care* pagină îi aparține cuiva. Un rol `prestator` nu s-ar putea lua singur la înscriere. | Toți utilizatorii au același rol de bază. Proprietatea paginii stă doar în `provider_members`, creată de o funcție RPC `security definer` (D-056). |

## 4. Deciziile de produs propuse

1. **D-055 · Aplicație nouă în monorepo (Acceptată).** `apps/servicii` înlocuiește sandbox-ul. Codul marketplace-ului stă în aplicație și în `libs/servicii/*`; `libs/auth` și `libs/ui` rămân generice (D-061).
2. **D-056 · Un singur proiect Supabase, multi-prestator prin RLS.** Tabele cu `provider_id`; doar membrii prestatorului îl modifică. Fără rol global `prestator`: proprietatea stă în `provider_members`.
3. **D-057 · Pagina prestatorului e un șablon fix al site-ului.** Adresa `/p/<slug>`. Secțiuni: copertă, logo, descriere, servicii cu prețuri, galerie, program sau zonă deservită, recenzii, buton de contact.
4. **D-058 · Contact prin cerere, nu prin chat, în MVP.** Clientul trimite o cerere (descriere, poze, dată dorită). Prestatorul primește email prin Resend și o vede în panoul lui. Telefonul stă într-un tabel separat și se arată printr-o funcție RPC cu limită de apeluri, doar utilizatorilor autentificați. Nu apare în pagina randată pe server și nici în datele structurate.
5. **D-059 · Recenzii doar după o cerere.** Un client poate lăsa o singură recenzie pentru o cerere la care prestatorul a răspuns. Răspunsul public al prestatorului vine după MVP. Raportările ajung într-o coadă de moderare.
6. **D-060 · Bani: pagina de bază e gratuită.** Venitul vine din promovare (apariție sus în căutare, ca la OLX) și dintr-un abonament „Pro” (mai multe poze, statistici, insignă). Plata prin Stripe Checkout, confirmată doar din webhook (D-005). Fără comision pe lucrări. Banii vin **după** lansare: întâi trebuie rezolvate facturile fiscale și e-Factura (D-045).

## 5. Modelul de date (schiță)

```
categories        (id, slug, name, parent_id, kind: mobil | sediu)
locations         (id, slug, name, county)            -- din SIRUTA; slug unic per județ
providers         (id, slug, name, kind, description, address, location_id,
                   cover_path, logo_path, legal_name, cui, is_trader, claimed)
                                                       -- scris de membrii prestatorului
provider_contacts (provider_id, phone, email)          -- citit doar prin RPC cu limită
provider_moderation (provider_id, status: draft | publicat | suspendat, reason)
                                                       -- scris doar de moderatori
provider_billing  (provider_id, plan, promoted_until)  -- scris doar de webhook-ul Stripe (după MVP)
provider_members  (provider_id, user_id)               -- creat doar de o RPC security definer
provider_categories (provider_id, category_id)
service_areas     (provider_id, location_id)           -- pentru prestatorii mobili
services          (id, provider_id, name, price_from, price_to)
opening_hours     (provider_id, weekday, opens, closes)
photos            (id, provider_id, path, position)
requests          (id, provider_id, client_id, category_id, location_id,
                   message, client_phone, wanted_date, status)
reviews           (id, provider_id, client_id, request_id unique, rating, text, status)
```

- Fiecare tabel are RLS și politici pentru vizitator, client, prestator și moderator, în aceeași migrare (AGENTS.md).
- Câmpurile care aduc bani sau putere (`status`, `plan`, `promoted_until`) nu stau în tabelul pe care îl scrie prestatorul. Altfel, un prestator s-ar putea promova singur.
- Pozele publice stau în Supabase Storage, în dosarul `providers/<provider_id>/`. Pozele din cereri stau într-un bucket privat. Pozele se micșorează în browser înainte de încărcare, pentru că transformarea imaginilor e plătită în Supabase.
- Căutarea în MVP: filtru după categorie și oraș. Full-text cu `unaccent`, PostGIS și „lângă mine” vin mai târziu.
- Raportările în MVP: un formular fără cont (DSA cere asta), cu email, trimis adminului prin email.

## 6. Etapele

Fiecare etapă se termină cu ceva ce se poate folosi și verifica.

| # | Etapă | Rezultat |
|---|---|---|
| 0 | **Terminăm fundația** | Autentificarea comisă, Resend configurat, Tailwind instalat (D-012). PrimeNG rămâne amânat. |
| 1 | **Schelet** | `apps/servicii` pe Vercel, proiect Supabase nou, migrările de mai sus cu teste RLS, categoriile și orașele încărcate. Pagina de autentificare și testele ei trec din sandbox în noua aplicație, proiectul Vercel trece pe `apps/servicii`, apoi `apps/sandbox` se șterge (D-061). |
| 2 | **Pagina prestatorului** | Înregistrare ca prestator, editor de pagină (texte, servicii, poze, program, zonă), pagina publică `/p/<slug>` randată pe server și pusă în cache (`s-maxage`). |
| 3 | **Căutare și SEO** | Pagina principală, pagini categorie × oraș (de ex. `/instalatori/iasi`), sitemap, date structurate `LocalBusiness`. Paginile cu mai puțin de 3 prestatori primesc `noindex`. |
| 4 | **Cereri, recenzii, revendicare** | Formularul de cerere, emailuri prin Resend, panoul prestatorului, recenzii după cerere, formularul de raportare. Paginile adăugate de noi sunt „nerevendicate” până când prestatorul le preia printr-un link de invitație. |
| 5 | **Lansare într-un singur oraș** | Pagini legale, acordul pentru cookie-uri, 30–50 de prestatori adăugați cu acordul lor, în 3–4 categorii. |
| 6 | **Bani** (după lansare) | Facturarea stabilită (D-045), apoi promovare și abonament Pro prin Stripe Checkout, cu webhook verificat. |

După lansare: programări cu calendar pentru saloane, chat, răspunsuri publice la recenzii, mai mulți membri per prestator, insignă „verificat”, PWA, „lângă mine”.

### Riscuri de reținut

- **Problema oului și a găinii.** Un marketplace gol nu atrage pe nimeni. De aceea lansarea e într-un singur oraș, cu prestatori aduși manual.
- **Obligații legale.** Platforma găzduiește conținutul altora: GDPR, termeni și condiții, ANPC și Regulamentul UE privind serviciile digitale (DSA): un mecanism de raportare, motivarea suspendărilor și identificarea prestatorilor care sunt firme. Trebuie verificate cu un jurist înainte de lansare.
- **Spam și conturi false.** Limite la cereri, verificarea telefonului mai târziu, moderare.
- **Google Fonts și GDPR** (D-051): de rezolvat înainte de lansare.

## 7. Cum lucrează agenții: consilieri Fable, executanți ieftini

Regula: modelul scump gândește puțin și des verifică; modelele ieftine scriu codul.

| Rol | Model | Ce face | Cât de des |
|---|---|---|---|
| **Consilier** | Fable 5.2 (`claude-fable-5-2`) | Scrie specificația fiecărei etape: schema, politicile RLS, criteriile de acceptare. Face review la tot ce atinge RLS, plăți, webhook-uri și date personale. Dă sfaturi de produs și UX. | La începutul fiecărei etape și la review-urile riscante |
| **Constructor** | Sonnet 5.5 (`claude-sonnet-5-5`) | Implementează task-uri după specificație: componente, migrări, Edge Functions, teste. | Majoritatea task-urilor |
| **Ajutor** | Haiku 5.5 (`claude-haiku-5-5`) | Task-uri mecanice: lista de orașe și categorii, texte, documentație, carduri Trello, corecturi de lint, capturi de ecran. | Task-uri mici |

Fluxul pentru fiecare task:

1. Consilierul scrie specificația o dată pe etapă. Regulile de acces le scrie ca **teste RLS care pică**, în `supabase/tests`.
2. Specificația se împarte în carduri Trello, câte un branch pe card (D-041).
3. Constructorul sau ajutorul implementează pe branch, până când testele trec.
4. Review-ul consilierului pornește după **cale**, nu după părerea constructorului: orice diff în `supabase/**`, în Edge Functions sau în `libs/auth` primește review.
5. Utilizatorul verifică; commit și push doar după acordul lui (D-023).

Planul a trecut deja printr-un review al consilierului (2026-12-09). Au intrat în plan: câmpurile de plată și de moderare în tabele separate, fără rol `prestator`, telefonul în spatele unei RPC, paginile nerevendicate, câmpurile legale, banii după lansare și tăierile din MVP.

Limite de cost:

- Fiecare agent primește un brief scurt, cu lista fișierelor și criteriul de „gata”.
- Consilierul nu scrie cod de rutină.
- Agenții se definesc o singură dată, în `.claude/agents/` (`consilier.md`, `constructor.md`, `ajutor.md`), cu modelul în antet.

## 8. Întrebări pentru utilizator

| # | Întrebare |
|---|---|
| Q-13 | Numele și domeniul marketplace-ului. |
| Q-14 | Doar România la început? Ce oraș pentru lansare? |
| Q-15 | Modelul de bani din D-060 (gratuit + promovare + Pro) e cel dorit? |
| Q-16 | Programările pentru saloane intră în MVP sau după lansare? |
| Q-17 | Prestatorii au voie cu o culoare proprie (de ex. accentul) sau stilul rămâne complet al site-ului? |

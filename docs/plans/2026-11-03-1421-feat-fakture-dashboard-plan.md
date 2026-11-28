---
title: Fakture Dashboard - Plan
type: feat
date: 2026-11-03
topic: fakture-dashboard
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Fakture Dashboard - Plan

## Goal Capsule

- **Objective:** Svaka faktura NewFin Technology d.o.o. dobija ispravan, jedinstven broj bez ručnog upisa, a cijela evidencija faktura (od 2024. naovamo) je tačna i pregledna na jednom mjestu.
- **Means:** Privatna Next.js aplikacija na Vercelu koja kreira PDF fakturu, dodjeljuje broj i vodi evidenciju u korisnikovom Google Driveu (KTD1, KTD3, KTD4).
- **Product authority:** Faruk (jedini korisnik i vlasnik zahtjeva). Product Contract wins on behavior; KTDs win on mechanism. Ugovori i ostali dokumenti firme nisu dio ovog obima.
- **Open blockers:** Nema.
- **Execution profile:** Greenfield repo, one PR to `main` on `github.com/faaruksmajic/Company-Fakture`. All verification runs without real Google credentials (in-memory store + mocked HTTP); live Google wiring is verified by the user after Vercel setup.
- **Stop conditions:** Stop if any unit would write to, rename, or delete anything in the user's real Drive folder during development, or if the single-account allowlist (R18) cannot be enforced.
- **Finisher:** `ce-work` implements all units; the user connects Vercel and Google Cloud OAuth using the README setup section.
- **Product Contract preservation:** changed: AE4 — the brainstorm copied 23.840,48 BAM from the existing Horvath invoice, but that figure does not follow from the invoice's own stated rate (54.000 × 0,466841 = 25.209,41; 51.300 × 0,466841 = 23.948,94); AE4 now uses computed values and the BAM base is recorded as an assumption (see Assumptions A-1).

---

## Product Contract

### Summary

Privatna web aplikacija, dostupna samo uz prijavu korisnikovim Google nalogom, u kojoj se kreira domaća ili inostrana faktura.
Aplikacija dodjeljuje sljedeći broj, generiše A4 PDF po izgledu postojećih faktura i sprema ga u Drive folder za tu godinu.
Evidencija je Google Sheet na korisnikovom Driveu i sadrži sve fakture od 2024., status plaćanja i broj fiskalnog računa (BF).

### Problem Frame

Fakture se danas prave iz Word šablona, izvoze u PDF i ručno spremaju u `02_Fakture/<godina>/Izlazne`, a broj i iznos se zatim ručno upisuju u Excel `Brojevi faktura.xlsx` (jedan list po godini).
Ručni upis već je proizveo greške: isti broj upisan dva puta (`007-07/24`, `011`, `016`), izgubljene vodeće nule (`40-12/25`, `41-12/25`), i isti klijent pod više imena (Lupon Tech / LuponTech / Lupon tech).
Status naplate se vodi odvojeno, na listu "Uplate", samo za jednog klijenta.
Firma je mala i tek počinje, pa svaka greška u numeraciji ili propuštena naplata ima stvaran trošak, a broj faktura raste.

### Key Decisions

- **Aplikacija generiše PDF fakture, ne samo broj.** Word šablon prestaje biti potreban. Governs R5, R6, R7. (session-settled: user-directed — chosen over "samo broj i evidencija" i "broj, evidencija i prilog PDF-a": korisnik želi kompletno kreiranje na jednom mjestu)
- **Obje vrste faktura od prve verzije.** Inostrana (Horvath) je najnovija i najveća faktura, a ostavljanje u Wordu vraća ručnu numeraciju. Governs R6, R7. (session-settled: user-approved — chosen over "samo domaće za sada" i "automatski kurs": jedan izvor numeracije, kurs se unosi ručno)
- **Podaci žive u Postgres bazi na Vercelu (Neon integracija): evidencija, klijenti i PDF bajtovi.** Aplikacija je jedini prozor prema njima; nema Google naloga ni dozvola za postaviti. Governs R8, R12, R13, R14. (session-settled: user-directed — chosen over Google Drive/Sheets storage and Google sign-in: owner wants no Google setup; data on Vercel Postgres, password login)
- **Prijava jednom lozinkom iz Vercel env varijable, bez Google naloga.** Sesija je potpisani kolačić (HMAC, 30 dana). Governs R18. (session-settled: user-directed — chosen over Google Drive/Sheets storage and Google sign-in: owner wants no Google setup; data on Vercel Postgres, password login)
- **Uređivanje dozvoljeno samo dok faktura nije označena kao poslana; nakon toga samo storno.** Governs R9, R10, R11. (session-settled: user-directed — chosen over "storno odmah, broj potrošen" i "slobodno uređivanje")
- **Plaćanje je ručni status, bez evidencije uplata.** Korisnik eksplicitno ne želi da aplikacija prati iznose uplata, kurseve ili WHT pri naplati. Governs R16. (session-settled: user-directed — chosen over status s djelimičnim uplatama: "samo ću zamijeniti status fakture na plaćeno")
- **BF je samo podatak u evidenciji.** Unosi se naknadno i ne mijenja PDF. Governs R17. (session-settled: user-directed — chosen over novu verziju PDF-a s BF brojem)
- **Historija se uvozi i čisti.** Pregled po klijentu i godini radi od prvog dana. Governs R19, R20. (session-settled: user-approved — chosen over "krenuti od 059" i "uvoz bez čišćenja")

### Actors

- A1. Korisnik (Faruk): jedini korisnik; kreira, uređuje, šalje, stornira fakture i mijenja status.
- A2. Google Drive: čuva PDF-ove i evidenciju; korisnik ih može otvoriti i bez aplikacije.

### Requirements

**Numeracija**

- R1. Aplikacija dodjeljuje broj automatski pri kreiranju fakture; korisnik ga ne upisuje.
- R2. Broj ima oblik `NNN-MM/GG`: `NNN` je trocifreni redni broj s vodećim nulama, `MM` i `GG` su mjesec i godina datuma fakture.
- R3. Redni broj je jedan brojač kroz sve godine i ne resetuje se 1. januara; nakon uvoza historije sljedeća faktura je `059`.
- R4. Nijedan redni broj se ne dodjeljuje dvaput, uključujući stornirane fakture.

**Kreiranje fakture i PDF**

- R5. Korisnik kreira fakturu biranjem klijenta, datuma i stavki (opis, količina, jedinična cijena); aplikacija računa iznose i ukupno.
- R6. Domaća faktura generiše se na bosanskom u BAM, po izgledu postojeće domaće fakture (logo, podaci klijenta s ID i PDV brojem, tabela stavki, napomena o oslobođenju od PDV-a po čl. 57, rok plaćanja, žiro račun, odgovorna osoba, podnožje firme).
- R7. Inostrana faktura generiše se na engleskom u valuti klijenta, po izgledu postojeće Horvath fakture: WHT po odbitku (procenat po fakturi), iznos za plaćanje nakon WHT-a, ručno unesen kurs s opisom izvora kursa, preračun u BAM, i bankovni podaci s IBAN/SWIFT.
- R8. PDF se sprema u bazu uz fakturu i otvara iz aplikacije (`/api/pdf/<id>`), s imenom datoteke koje sadrži klijenta i broj fakture.

**Životni ciklus fakture**

- R9. Faktura ima stanje Nacrt/Izdata, Poslana ili Stornirana; korisnik je ručno označava kao poslanu.
- R10. Dok faktura nije poslana, korisnik je može mijenjati; PDF se ponovo generiše pod istim brojem i zamjenjuje prethodni fajl na Driveu.
- R11. Poslana faktura se ne može mijenjati sadržajem ni brisati, samo stornirati; BF i status plaćanja ostaju izmjenjivi (R16, R17); stornirana ostaje u evidenciji s oznakom STORNO, ne ulazi u zbirove i njen broj ostaje potrošen (per R4).

**Klijenti**

- R12. Klijenti se spremaju jednom (naziv, adresa, ID broj, PDV broj, jezik/vrsta fakture, valuta, rok plaćanja) i biraju pri kreiranju fakture.
- R13. Podaci klijenta na fakturi se mogu izmijeniti pri kreiranju bez izmjene sačuvanog klijenta.

**Evidencija i pregled**

- R14. Evidencija je tabela u Postgres bazi (Vercel → Neon), s jednim redom po fakturi: klijent, broj, datum, iznos u BAM, originalna valuta i iznos (za inostrane), stanje, status plaćanja, BF, link na PDF.
- R15. Dashboard prikazuje listu faktura s filterima po godini, klijentu i statusu plaćanja, ukupno fakturisano po godini i ukupan iznos nenaplaćenih faktura.
- R16. Korisnik ručno mijenja status plaćanja između Nije plaćena i Plaćena; aplikacija ne bilježi iznose ni datume uplata.
- R17. Korisnik može naknadno upisati ili izmijeniti BF za bilo koju fakturu, uključujući poslane; BF se ne prikazuje na PDF-u.

**Pristup**

- R18. Aplikacija je dostupna online i otvara se samo nakon prijave lozinkom koju vlasnik postavi kao Vercel env varijablu (`APP_PASSWORD`); bez lozinke nema pristupa.

**Uvoz historije**

- R19. Svi redovi iz listova "2024 godina", "2025 godina" i "2026 godina" iz `Brojevi faktura.xlsx` uvoze se u novu evidenciju, uključujući STORNO red; imena klijenata se ujednačavaju na jednog klijenta po firmi.
- R20. Uvezeni duplikati brojeva i brojevi bez vodećih nula se označavaju za korisnikovu provjeru, a ne brišu niti tiho ispravljaju; stari `.xlsx` ostaje netaknut kao arhiva.

### Key Flows

- F1. Nova faktura
  - **Trigger:** Korisnik treba izdati fakturu klijentu.
  - **Actors:** A1, A2
  - **Steps:** Bira klijenta; unosi datum i stavke (za inostranu i kurs i WHT); pregleda PDF; potvrđuje; aplikacija dodjeljuje broj, sprema PDF na Drive i dodaje red u evidenciju.
  - **Outcome:** Faktura postoji na Driveu i u evidenciji sa statusom Nije plaćena.
  - **Covered by:** R1-R8, R12, R14
- F2. Od izdavanja do naplate
  - **Trigger:** Faktura je izdata.
  - **Actors:** A1
  - **Steps:** Ispravlja eventualne greške dok je nacrt; označava kao poslanu; nakon izdavanja fiskalnog upisuje BF; kad stigne novac mijenja status u Plaćena.
  - **Outcome:** Evidencija pokazuje stanje i naplatu bez ručnog vođenja Excela.
  - **Covered by:** R9, R10, R16, R17
- F3. Storno
  - **Trigger:** Na poslanoj fakturi je greška.
  - **Actors:** A1
  - **Steps:** Stornira fakturu; kreira ispravnu kao novu fakturu (F1).
  - **Outcome:** Stara ostaje kao STORNO, nova dobija sljedeći broj.
  - **Covered by:** R4, R11

```mermaid
flowchart TB
  N[Nacrt / Izdata] -->|uredi: novi PDF, isti broj| N
  N -->|označi poslanom| P[Poslana]
  P -->|storniraj| S[Stornirana]
  N -->|storniraj| S
```

### Acceptance Examples

- AE1. **Covers R2, R3.** **Given** zadnja faktura je `058-11/26`, **when** korisnik kreira fakturu s datumom 05.01.2027, **then** broj je `059-01/27`.
- AE2. **Covers R10.** **Given** faktura `059-11/26` nije označena kao poslana, **when** korisnik promijeni iznos, **then** PDF na Driveu se zamijeni novim s istim brojem i evidencija pokazuje novi iznos.
- AE3. **Covers R11, R4.** **Given** faktura `060-11/26` je poslana, **when** korisnik pokuša izmjenu, **then** jedina ponuđena izmjena sadržaja je storno; nakon storna, sljedeća faktura je `061`, a `060` ostaje u evidenciji kao STORNO i ne ulazi u ukupno.
- AE4. **Covers R7.** **Given** inostrana faktura na 54.000,00 SAR, WHT 5% i kurs 1 SAR = 0,466841 BAM, **then** PDF pokazuje WHT -2700,00, za plaćanje 51300,00 SAR i ukupno 23948,94 BAM, a evidencija bilježi 23948,94 BAM (osnovica za BAM je iznos za plaćanje nakon WHT-a, per Assumptions A-1).
- AE5. **Covers R17.** **Given** poslana faktura bez BF, **when** korisnik upiše BF, **then** evidencija ga prikazuje, a PDF ostaje nepromijenjen.
- AE6. **Covers R20.** **Given** historija sadrži `007-07/24` dvaput, **when** se uveze, **then** oba reda postoje i označena su za provjeru.

### Scope Boundaries

- Ugovori i njihovo generisanje iz šablona: kasnije, kao poseban rad.
- Evidencija uplata (iznosi, datumi, djelimične uplate, kursne razlike): korisnik to ne želi; status je ručni (per R16).
- Izdavanje fiskalnih računa ili veza s fiskalnim uređajem: BF se samo upisuje (per R17).
- Slanje fakture mailom iz aplikacije: kasnije.
- Automatsko povlačenje kursa Centralne banke: kasnije; kurs se unosi ručno.
- Pristup za više osoba ili uloge: kasnije.
- Ulazne fakture (folder `Ulazne`): van obima.

### Dependencies / Assumptions

- Korisnikov Google nalog (`faruk.smajic@lupon.com`) ima pristup folderu `NewFin Technology/02_Fakture` i može dati aplikaciji dozvolu za Drive i Sheets.
- Firma ostaje van PDV sistema; tekst napomene o oslobođenju je fiksan dok se to ne promijeni.
- Izgled PDF-a prati postojeće fakture; tačni tekstovi (napomene, bankovni podaci, odgovorna osoba) preuzimaju se iz njih.

### Outstanding Questions

All four brainstorm-deferred questions are resolved in the Planning Contract: double-assignment guard (KTD5), new Sheet vs converting the `.xlsx` (KTD4: new Sheet, `.xlsx` untouched), hosting (KTD1), draft persistence (KTD10).

**For the user after delivery (not blocking)**

- Is "Total BAM" on a foreign invoice the conversion of the amount for payment after WHT, or of the gross invoice amount? The plan uses the net amount for payment (A-1), because the user's own register entry for Horvath (23.840,48 BAM) is close to net × rate (23.948,94) and far from gross × rate (25.209,41); switching is a one-line rule change in `src/domain/money.ts`.
- Imported historical invoices are marked Plaćena by default (A-3); the user flips any that are still unpaid.

### Sources / Research

- `~/Library/CloudStorage/GoogleDrive-faruk.smajic@lupon.com/My Drive/NewFin Technology/02_Fakture/Brojevi faktura.xlsx`: listovi "2024 godina", "2025 godina", "2026 godina" (kolone Naziv klijenta, Broj fakture, Iznos fakture) i "Uplate".
- `.../02_Fakture/2026/Izlazne/Lupon Vent 057-10-26.docx.pdf`: referentni izgled domaće fakture.
- `.../02_Fakture/2026/Izlazne/Horvath KSA SAR - 058-11:26.pdf`: referentni izgled inostrane fakture (SAR, WHT 5%, preračun u BAM).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Next.js (App Router, TypeScript, Node runtime) deployed on Vercel.** The user-directed hosting target; Next.js is Vercel's first-class runtime and serves UI, server actions and PDF route handlers from one app with no separate backend. Challenge outcome: confirmed — nothing in the requirements needs a long-running server or local disk. Governs R18.
- KTD2. **Auth.js (next-auth v5) with the Google provider, JWT session, single-email allowlist.** Scopes: `openid email profile`, `https://www.googleapis.com/auth/drive`, `https://www.googleapis.com/auth/spreadsheets`, requested with `access_type=offline` and `prompt=consent`. The `signIn` callback rejects any verified email other than `ALLOWED_EMAIL`; middleware protects every route except the auth endpoints; the `jwt` callback refreshes the access token from the refresh token before expiry. Full `drive` scope is required because the app must write into pre-existing user folders (`02_Fakture/<godina>/Izlazne`) that `drive.file` cannot see. Governs R18.
- KTD3. **Google Drive v3 and Sheets v4 called through thin `fetch` clients behind a `Store` interface.** No `googleapis` package (large bundle, hard to mock). The `Store` interface has a Google implementation and an in-memory implementation used by every test and by local dev mode. Governs R8, R14.
- KTD4. **Register is a new Google Sheet the app creates inside the `02_Fakture` folder; the old `.xlsx` is never touched.** The folder is identified by env `DRIVE_FAKTURE_FOLDER_ID`. The app finds its spreadsheet by exact name `Evidencija faktura (aplikacija)` directly inside that folder (optional env `FAKTURE_SPREADSHEET_ID` overrides the lookup) and creates it on first use; lookup by name rather than `appProperties` keeps working if the OAuth project is ever recreated, since `appProperties` are visible only to the project that wrote them. Tabs: `Fakture` (one row per invoice, R14 columns plus `Seq`, `Stavke JSON`, `Idempotency`, `PDF file id`, `Napomena uvoza`, `Provjereno`), `Klijenti`. Year subfolders `<godina>/Izlazne` are found or created by name under the root folder. Governs R8, R12, R14, R19, R20.
- KTD5. **Number assignment = max(Seq over all rows, incl. storno and imported) + 1, reserved by appending the row before the PDF exists, with an idempotency key and a post-append collision check.** The create form carries a client-generated UUID. Sequence: idempotency lookup (existing key → return that invoice) → append the row with the computed Seq and empty PDF id → re-read rows → if an earlier row holds the same Seq: when its key equals ours, delete our row and return the earlier invoice; otherwise delete our row and retry once with a fresh max → render and upload the PDF → write the PDF file id into the row. Because the PDF is uploaded only after the number is secured, a collision never leaves an orphan PDF. A row without a PDF id (upload failed) is shown with a "Ponovo generiši PDF" action that re-renders under the same number. The submit button is disabled while pending. Creation is refused while the register is empty, so the history import (KTD8) always runs first and numbering continues from it. Governs R1, R3, R4, R19.
- KTD6. **PDF via `@react-pdf/renderer` with two templates and embedded fonts.** Pure-JS rendering works inside Vercel Node functions. Embed an open-licensed Arial-metric font (Arimo, regular + bold) so č ć š ž đ render. Logo is a PNG extracted once from the reference PDF and committed under `src/pdf/assets/` (not `public/`, which is not on the serverless filesystem). Fonts and logo are read through paths listed in `outputFileTracingIncludes` in `next.config.ts` for every route and server action that renders PDFs, and `@react-pdf/renderer` is listed in `serverExternalPackages`, so the files ship inside the Vercel function. Company constants (address, ID, žiro račun, IBAN, SWIFT, odgovorna osoba, legal notes) live in `src/config/company.ts`. Governs R6, R7.
- KTD7. **Money as integer minor units; exchange rate as a decimal string with up to 6 decimals.** All totals, WHT and BAM conversion use integer arithmetic with half-up rounding to 2 decimals. Display format matches the reference PDFs: comma decimal separator, no thousands separator (`9779,00`). Governs R5, R6, R7.
- KTD8. **History import is an in-app upload of `Brojevi faktura.xlsx`, parsed server-side with SheetJS, previewed, then committed.** SheetJS is installed from the pinned official tarball (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`), not the stale npm `xlsx` 0.18.5 with known CVEs; uploads over 5 MB are rejected before parsing. A pure normalizer maps rows to invoices; the commit is allowed only while the register is completely empty, which makes the import one-shot and prevents a second commit from doubling history. Imported rows get state Poslana, year from the sheet name, `Seq` parsed from the number prefix, and BAM amount from `Iznos fakture`; the `STORNO` row becomes Stornirana with amount 0. The "Uplate" sheet is ignored. Governs R19, R20.
- KTD9. **Invoice lifecycle as a pure state module.** States `Izdata → Poslana`, `Izdata → Stornirana`, `Poslana → Stornirana`; edits only in Izdata; BF is editable in every state including Stornirana (R17); payment status is editable in Izdata and Poslana and read-only on Stornirana. An edit keeps the Seq and may change the date only within the same month and year; a date in another month or year is rejected with a field error telling the user to storno and recreate, so the number, filename and year folder never disagree with the date. Governs R9, R10, R11, R16, R17.
- KTD10. **No persisted drafts before confirm.** The preview renders a PDF on the fly with the predicted next number marked "PREGLED"; nothing is written until the user confirms. Governs F1.
- KTD11. **Dev/test mode: `FAKTURE_STORE=memory` plus `AUTH_DEV_BYPASS=1`, both refused unless `NODE_ENV !== "production"` and `VERCEL` is unset.** This lets browser tests and local runs exercise the app without Google credentials while making the bypass unreachable on Vercel. Governs R18.

### High-Level Technical Design

```mermaid
flowchart TB
  B[Browser: dashboard, forms] -->|server actions| S[Invoice service]
  S --> D[Domain: numbering, money, lifecycle]
  S --> P[PDF renderer]
  S --> ST[Store interface]
  ST -->|prod| G[Google client: Drive v3 + Sheets v4]
  ST -->|dev/test| M[In-memory store]
  G --> R[(Register Sheet in 02_Fakture)]
  G --> F[(PDF in 02_Fakture/godina/Izlazne)]
  A[Auth.js Google + allowlist] -->|access token| G
```

Create flow (directional): validate input → compute totals (KTD7) → idempotency lookup → read max Seq → append row → collision check → render PDF → upload PDF to year folder → write PDF id into row → return invoice (KTD5).

### Output Structure

```text
src/
  app/                    # routes: / (dashboard), /fakture/nova, /fakture/[id], /klijenti, /uvoz, /api/auth, /api/pdf/[id]
  auth.ts                 # Auth.js config (KTD2)
  middleware.ts
  config/company.ts       # company constants (KTD6)
  domain/                 # money, numbering, lifecycle, types, validation
  store/                  # Store interface, memory store, google/ clients
  pdf/                    # templates, fonts, render
  services/               # invoice + client + import services
  import/                 # xlsx normalizer
tests/                    # vitest unit + integration; e2e/ for Playwright smoke
```

### Assumptions

- A-1. Foreign invoice BAM amount = amount for payment after WHT × rate, following the user's own register entry for the Horvath invoice. Reported to the user as a post-delivery question.
- A-2. Exchange rate is entered as "1 <valuta> = X BAM" plus a free-text source note printed on the PDF (default text mirrors the Horvath invoice's CBBH note).
- A-3. Imported historical invoices default to payment status Plaćena; the user flips unpaid ones.
- A-4. Client name normalization for import is case- and whitespace-insensitive plus an explicit alias list (`LuponTech`/`Lupon tech` → `Lupon Tech`, `Horvat` → `Horvath Saudi Arabia LLC`); distinct names such as `Lupon Sarajevo` and `Lupon Ventures` stay separate.
- A-5. The Google OAuth app stays in "Testing" publishing status with the user as the only test user; Google expires refresh tokens after 7 days in that status, so the user re-signs in about weekly. Acceptable for a single-user tool.
- A-6. Invoice date defaults to today; domestic payment term defaults to 7 days, foreign to the client's saved term.

### Risks

- Google restricted scope (`drive`) on an unverified app shows a warning screen at consent; documented in README setup.
- Sheets has no transactions; KTD5 bounds the double-number risk for a single user but is not a distributed lock.
- `@react-pdf/renderer` and Next.js version compatibility; pin versions at install and keep PDF rendering in a Node-runtime route.

### Scope Boundaries (planning)

Considered and not built: retry/backoff wrappers around Google API calls (single user sees the error and retries; add if real failures appear); an audit log of edits (Drive file revision history already keeps PDF versions); multi-tab real-time sync.

---

## Implementation Units

### U1. Project scaffold, config and docs

- **Goal:** A running Next.js + TypeScript app with lint, Vitest, Playwright, env handling and setup docs.
- **Requirements:** R18 (env contract), KTD1, KTD11.
- **Dependencies:** none.
- **Files:** `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `src/app/layout.tsx`, `src/app/globals.css`, `src/env.ts`, `.env.example`, `README.md` (append "Postavljanje" section), `tests/env.test.ts`.
- **Approach:**
  1. Scaffold Next.js App Router with TypeScript and ESLint; Tailwind for styling.
  2. `src/env.ts` validates env with zod: `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAIL`, `DRIVE_FAKTURE_FOLDER_ID`, optional `FAKTURE_STORE`, `AUTH_DEV_BYPASS`; exposes `isDevBypassAllowed()` per KTD11.
  3. README setup: create Google Cloud project, enable Drive + Sheets APIs, OAuth consent (Testing, add user), Web client with redirect `https://<vercel-domain>/api/auth/callback/google` and `http://localhost:3000/...`, find the `02_Fakture` folder ID from its Drive URL, set Vercel env vars, generate `AUTH_SECRET` (treat it as a high-value secret: with a session cookie it grants the app's full Drive access; keep it only in Vercel env and rotate if exposed), and a post-deploy check that a preview PDF renders with the logo and č ć š ž đ.
- **Test scenarios:**
  - `isDevBypassAllowed()` returns false when `VERCEL=1` even with `AUTH_DEV_BYPASS=1`.
  - `isDevBypassAllowed()` returns false when `NODE_ENV=production`.
  - Missing `ALLOWED_EMAIL` in non-bypass mode fails env validation with a named error.
- **Verification:** `npm run build`, `npm run lint` and `npm test` pass on the empty app.

### U2. Domain core: money, numbering, lifecycle, types

- **Goal:** Pure, fully tested business rules.
- **Requirements:** R1–R4, R5–R7 (math), R9–R11, R16, R17; KTD5 (number calc), KTD7, KTD9; AE1, AE3, AE4.
- **Dependencies:** U1.
- **Files:** `src/domain/types.ts`, `src/domain/money.ts`, `src/domain/numbering.ts`, `src/domain/lifecycle.ts`, `src/domain/validation.ts`, `tests/domain/money.test.ts`, `tests/domain/numbering.test.ts`, `tests/domain/lifecycle.test.ts`.
- **Approach:** Invoice kinds `domaca` / `inostrana`; line items with quantity and unit price in minor units; totals, WHT and BAM per KTD7; `formatNumber(seq, date)` → `NNN-MM/GG`; `parseNumber("40-12/25")` → `{seq: 40, month: 12, year: 25}`; `nextSeq(rows)`; lifecycle transition guard returning typed errors.
- **Execution note:** Implement test-first; these rules are the core of the product.
- **Test scenarios:**
  - Covers AE1. `nextSeq` over rows with max Seq 58 and date 2027-01-05 yields `059-01/27`.
  - `nextSeq` counts stornirane and imported rows (max 61 storno → 62).
  - `formatNumber` pads 7 → `007`, and seq 1000 renders `1000` without truncation.
  - `parseNumber` accepts `007-07/24` and `40-12/25`; malformed input such as `058-11:26` is rejected with a parse error.
  - Covers AE4. 54000,00 SAR, WHT 5%, rate 0,466841 → WHT 2700,00, za plaćanje 51300,00, BAM 23948,94.
  - Domestic 1 × 9779,00 → total 9779,00, PDV 0,00.
  - Rounding: 3 × 0,333 BAM unit price handled in minor units without float drift.
  - `formatMoney(977900)` → `9779,00`.
  - Covers AE3. Editing a Poslana invoice is rejected; storno from Poslana and Izdata is allowed; any transition from Stornirana is rejected.
  - BF can be set on a Stornirana invoice; payment status cannot.
  - Editing an Izdata invoice's date from 2026-11-05 to 2026-11-20 is allowed; to 2026-12-01 is rejected with a storno-and-recreate error.
  - `parseDecimalInput` accepts `0,466841` and `0.466841` as the same value and rejects `1.000,50` and `abc` with a field error.
  - Setting payment status on Stornirana is rejected; setting BF on Poslana is allowed.
- **Verification:** All domain tests pass; no dependency on Next.js or Google.

### U3. Store layer: interface, memory store, Google Drive/Sheets clients

- **Goal:** Persist invoices/clients and PDFs behind one interface (KTD3, KTD4).
- **Requirements:** R8, R12, R14; KTD3, KTD4.
- **Dependencies:** U2.
- **Files:** `src/store/types.ts`, `src/store/memory.ts`, `src/store/google/http.ts`, `src/store/google/drive.ts`, `src/store/google/sheets.ts`, `src/store/google/store.ts`, `src/store/index.ts`, `tests/store/memory.test.ts`, `tests/store/google-store.test.ts`.
- **Approach:**
  1. `Store`: `listInvoices`, `getInvoice`, `appendInvoice`, `updateInvoice`, `deleteInvoiceRow`, `listClients`, `upsertClient`, `uploadPdf(year, name, bytes, existingFileId?)`, `bulkAppendInvoices`.
  2. Google store: find-or-create register by `appProperties`; ensure header rows; map rows ↔ domain objects; find-or-create `<godina>/Izlazne`; upload PDF via multipart; replace content in place on edit (`files.update` with same file id) so the Drive link stays stable.
  3. `getStore(session)` picks memory or Google by env (KTD11).
- **Test scenarios:**
  - Memory store round-trips an invoice with Stavke JSON intact.
  - Google store, with mocked `fetch`: when no register exists, it issues a create with the `appProperties` marker inside `DRIVE_FAKTURE_FOLDER_ID` and writes headers.
  - Google store maps a Sheets row array to an invoice and back without losing BF or payment status.
  - `uploadPdf` with an `existingFileId` calls update, not create.
  - Year folder lookup creates `2027/Izlazne` when missing and reuses it when present.
  - A non-2xx Google response surfaces as a typed error with the API message.
- **Verification:** Tests pass; no real network calls in the suite.

### U4. Authentication and access control

- **Goal:** Only `ALLOWED_EMAIL` can use the app; Google tokens stay fresh (KTD2).
- **Requirements:** R18; KTD2, KTD11.
- **Dependencies:** U1.
- **Files:** `src/auth.ts`, `src/app/api/auth/[...nextauth]/route.ts`, `src/middleware.ts`, `src/app/prijava/page.tsx`, `src/auth/allowlist.ts`, `src/auth/refresh.ts`, `tests/auth/allowlist.test.ts`, `tests/auth/refresh.test.ts`.
- **Approach:** Allowlist compares lowercased verified email; refresh helper posts to Google's token endpoint and returns updated token fields or an error flag that forces re-login; middleware redirects unauthenticated requests to `/prijava`; dev bypass injects a fake session only when `isDevBypassAllowed()`.
- **Test scenarios:**
  - Allowlist accepts `Faruk.Smajic@lupon.com` when env is lowercase.
  - Allowlist rejects any other email and rejects unverified email.
  - Refresh: expired token with refresh token → new access token and expiry (mocked fetch).
  - Refresh failure → session carries an error and the UI forces sign-in.
  - Integration: middleware redirects `/` to `/prijava` without a session.
- **Verification:** Tests pass; with bypass off and no session, every app route redirects.

### U5. PDF templates

- **Goal:** Generate A4 PDFs matching the reference domestic and foreign invoices (KTD6).
- **Requirements:** R6, R7, R8 (file naming); AE4 (printed values).
- **Dependencies:** U2.
- **Files:** `src/pdf/DomesticInvoice.tsx`, `src/pdf/ForeignInvoice.tsx`, `src/pdf/render.ts`, `src/pdf/fonts/Arimo-Regular.ttf`, `src/pdf/fonts/Arimo-Bold.ttf`, `src/config/company.ts`, `src/pdf/assets/logo.png`, `next.config.ts`, `src/pdf/filename.ts`, `tests/pdf/render.test.ts`, `tests/pdf/filename.test.ts`.
- **Approach:**
  1. Extract the logo from `Lupon Vent 057-10-26.docx.pdf` at high resolution, read-only; never write into the Drive folder.
  2. Domestic layout per R6 (Bosnian labels from the reference). Foreign layout per R7 (English labels, WHT, total for payment, Total BAM, conversion note, bank block).
  3. `PREGLED` watermark variant for preview (KTD10).
  4. Filename: `<Klijent> <NNN-MM-GG>.pdf` with `/` replaced and filesystem-unsafe characters stripped.
- **Test scenarios:**
  - Rendering a domestic invoice returns bytes starting with `%PDF` and the extracted text contains `057-10/26`, `9779,00` and `Smajić` (diacritics intact).
  - Covers AE4. Rendering the Horvath-style foreign invoice: text contains `-2700,00`, `51300,00`, `23948,94`, `INVOICE-No`.
  - Preview render contains `PREGLED`.
  - Filename for `Lupon Ventures d.o.o.` and `057-10/26` is `Lupon Ventures d.o.o. 057-10-26.pdf`.
- **Verification:** Tests pass; generated sample PDFs visually compared to references during implementation.

### U6. Invoice and client services with UI

- **Goal:** Create, preview, edit, send, storno, payment status and BF, plus client management.
- **Requirements:** R1–R13, R16, R17; F1–F3; AE2, AE3, AE5; KTD5, KTD9, KTD10.
- **Dependencies:** U2, U3, U4, U5.
- **Files:** `src/services/invoices.ts`, `src/services/clients.ts`, `src/app/fakture/nova/page.tsx`, `src/app/fakture/[id]/page.tsx`, `src/app/fakture/actions.ts`, `src/app/klijenti/page.tsx`, `src/app/klijenti/actions.ts`, `src/app/api/pdf/[id]/route.ts`, `src/app/api/preview/route.ts`, `src/components/InvoiceForm.tsx`, `tests/services/invoices.test.ts`, `tests/services/clients.test.ts`.
- **Approach:** Services take a `Store` and are pure of Next.js; server actions wrap them with the session store. Invoice form: client picker prefilling kind, language, currency and term from the client (R12) with per-invoice overrides (R13); line items editor; foreign fields (rate, rate note, WHT %); preview button; submit with idempotency key and pending-disabled button (KTD5). Detail page: PDF link, state actions per KTD9, payment toggle, BF field. "Označi poslanom" and "Storniraj" each open a confirmation dialog naming the consequence ("Nakon slanja faktura se ne može mijenjati" / "Broj NNN ostaje potrošen, storno se ne može poništiti"). Numeric inputs accept `,` or `.` as decimal separator via `parseDecimalInput` (U2). A failed Google call shows an inline error with the API message and keeps every form value; a session-expiry error shows a sign-in link that opens in a new tab so the half-filled form is not lost. Every server action and route handler calls `auth()` and rejects a missing or non-allowlisted session itself, not only via middleware; `getStore` throws without a valid access token. Imported rows with an import flag get a "Provjereno" action that clears the badge and keeps the `Napomena uvoza` text.
- **Test scenarios:**
  - Creating the first invoice after 58 imported rows assigns `059-<MM>/<GG>`, uploads one PDF and appends one row.
  - Same idempotency key submitted twice → one row, same number returned.
  - Collision with a different key: another row with the same Seq was appended first → service deletes its row, retries with the next number, and exactly one PDF is uploaded.
  - Collision with the same key (two racing submits): exactly one row and one Drive file remain and both calls return the same invoice.
  - PDF upload fails after the row is appended → the row keeps its number with an empty PDF id, and regenerating uploads the PDF under the same number.
  - Creating an invoice while the register is empty is rejected with an "Prvo uvezi historiju" error.
  - A server action called with no session is rejected before the store is touched.
  - Covers AE2. Editing an Izdata invoice changes the amount, re-renders the PDF with the same number and updates the same Drive file id.
  - Covers AE3. Storno of a Poslana invoice sets Stornirana, excludes it from totals, and the next invoice skips its number.
  - Covers AE5. Setting BF on a Poslana invoice updates the row and does not re-render the PDF.
  - Payment toggle Nije plaćena ↔ Plaćena persists.
  - Client override on the invoice does not modify the saved client.
  - Validation: invoice with no line items or a foreign invoice without a rate is rejected with field errors.
- **Verification:** Tests pass against the memory store; in dev bypass mode the full F1–F3 flow works in the browser.

### U7. Dashboard list, filters and totals

- **Goal:** The home page shows the register with filters and totals.
- **Requirements:** R15.
- **Dependencies:** U3, U6.
- **Files:** `src/app/page.tsx`, `src/services/dashboard.ts`, `src/components/InvoiceTable.tsx`, `tests/services/dashboard.test.ts`.
- **Approach:** Filters by year, client and payment status in URL search params; totals per year exclude Stornirana; nenaplaćeno sums BAM of non-storno invoices with status Nije plaćena; rows flagged by import (R20) and not yet marked Provjereno show a badge, and a "Za provjeru" filter lists them.
- **Test scenarios:**
  - Totals for 2026 exclude a Stornirana invoice.
  - Nenaplaćeno sums only Nije plaćena, non-storno rows.
  - Filter by client "Lupon Tech" returns only that client's rows across years.
  - Empty register renders an empty state linking only to Uvoz.
  - The "Za provjeru" filter returns only flagged rows not marked Provjereno.
- **Verification:** Tests pass; page renders with seeded memory data.

### U8. History import

- **Goal:** Upload `Brojevi faktura.xlsx`, preview normalized rows and flags, commit to the register.
- **Requirements:** R19, R20; AE6; KTD8.
- **Dependencies:** U3, U2.
- **Files:** `src/import/normalize.ts`, `src/import/parseXlsx.ts`, `src/services/import.ts`, `src/app/uvoz/page.tsx`, `src/app/uvoz/actions.ts`, `tests/import/normalize.test.ts`, `tests/import/fixtures/brojevi-sample.xlsx`.
- **Approach:** Parse sheets named `<YYYY> godina`; skip header, blank and total rows (`Ukupno`, formula sums); normalize client names (A-4); parse numbers; flag duplicates of the same `NNN-MM/YY`, duplicate Seq with different number, and unpadded numbers; preview table; commit via `bulkAppendInvoices` only when the register is empty (KTD8). The fixture is synthetic but mirrors the real shape; tests never read the real file.
- **Test scenarios:**
  - Covers AE6. Two `007-07/24` rows both import and both carry a duplicate flag.
  - `40-12/25` imports as Seq 40 with an "unpadded" flag and is not rewritten.
  - The `STORNO` row imports as Stornirana with amount 0.
  - `Lupon tech`, `LuponTech`, `Lupon Tech` normalize to one client; `Lupon Sarajevo` stays separate.
  - Total rows (`Ukupno`, SUM cells) and the `Uplate` sheet are ignored.
  - Commit is refused when the register already holds any row, including a second commit after a successful import.
  - An upload over 5 MB is rejected before parsing.
  - After import of the real-shaped fixture, `nextSeq` yields the expected next number.
- **Verification:** Tests pass; preview in dev mode shows flagged rows.

---

## Verification Contract

| Gate | Command | Applies to |
|---|---|---|
| Unit + integration tests | `npm test` (Vitest) | U1–U8 |
| Type check | `npx tsc --noEmit` | all |
| Lint | `npm run lint` | all |
| Production build | `npm run build` | all |
| Browser smoke | `npx playwright test` with `FAKTURE_STORE=memory AUTH_DEV_BYPASS=1` against `npm run dev` | U6, U7, U8 |

No gate may call real Google APIs or touch the user's Drive.

## Definition of Done

- Every unit's test scenarios exist and pass; all gates above pass.
- AE1–AE6 are each covered by at least one passing test.
- Dev bypass is provably unreachable on Vercel (U1 tests).
- README describes features and the Google Cloud + Vercel setup; `.env.example` lists every variable. README stays brand-neutral (title "Company Fakture", no company name, per the owner's edit); company details live only in `src/config/company.ts`.
- No experimental or abandoned code left in the diff; no real invoice data committed beyond what the PDFs' company footer already shows in `src/config/company.ts`.
- Nothing in `~/Library/CloudStorage/.../02_Fakture` was modified.

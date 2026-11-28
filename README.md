# Company Fakture

Privatni dashboard za izdavanje i evidenciju faktura firme 

## Šta aplikacija radi

- **Kreira fakturu** za sačuvanog klijenta: biraš klijenta i datum, a stavke (opis, količina, jedinična cijena, iznos bez PDV, PDV, ukupno) i ukupne iznose unosiš sam; aplikacija ništa ne preračunava.
- **Automatski dodjeljuje broj** u formatu `NNN-MM/GG` (npr. `059-11/26`). Brojač ide kroz sve godine, ne resetuje se i nikad ne daje isti broj dvaput.
- **Generiše A4 PDF** po izgledu postojećih faktura:
  - domaća: bosanski, BAM, napomena o oslobođenju od PDV-a (čl. 57), žiro račun;
  - inostrana: engleski, strana valuta (npr. SAR), WHT po odbitku, iznos za plaćanje i iznos u BAM kako su uneseni, napomena o kursu, IBAN/SWIFT.
- **Sprema PDF** uz fakturu, pa se otvara iz aplikacije kad god zatreba.
- **Vodi evidenciju** u bazi podataka: klijent, broj, datum, iznos u BAM, valuta, stanje, status plaćanja, BF (broj fiskalnog računa), PDF.
- **Životni ciklus fakture:** nacrt/izdata (može se mijenjati, PDF se ponovo pravi pod istim brojem) → poslana (zaključana) → storno (broj ostaje potrošen).
- **Status plaćanja** se mijenja ručno (Plaćena / Nije plaćena), a **BF** se upisuje naknadno.
- **Dashboard:** lista faktura s filterima po godini, klijentu i statusu, ukupno po godini i ukupno nenaplaćeno.
- **Uvoz historije** iz `Brojevi faktura.xlsx` (2024–2026), s ujednačenim imenima klijenata i označenim duplikatima.
- **Pristup** je moguć samo uz lozinku koju postaviš u Vercelu.

Podaci (evidencija i PDF-ovi) žive u Postgres bazi (Neon) povezanoj s Vercel projektom; nikakav drugi nalog ni servis nije potreban.

## Van obima (za sada)

Ugovori, evidencija iznosa uplata, izdavanje fiskalnih računa, slanje mailom, automatski kurs, više korisnika, ulazne fakture.

## Plan

Kompletan plan sa zahtjevima (R1–R20), tokovima i primjerima prihvatanja nalazi se u [`docs/plans/2026-11-03-1421-feat-fakture-dashboard-plan.md`](docs/plans/2026-11-03-1421-feat-fakture-dashboard-plan.md).

Ukratko:

1. **Numeracija:** automatski, `NNN-MM/GG`, globalni brojač; sljedeća faktura nakon uvoza je `059`.
2. **Kreiranje i PDF:** domaći i inostrani šablon, PDF spremljen uz fakturu.
3. **Životni ciklus:** nacrt → poslana → storno.
4. **Klijenti:** sačuvani podaci, jezik, valuta i rok plaćanja.
5. **Evidencija i dashboard:** baza podataka, filteri, zbirovi, ručni status plaćanja, BF.
6. **Pristup:** prijava lozinkom, jedan korisnik.
7. **Uvoz historije** iz postojećeg Excela.

## Postavljanje

### 1. Vercel projekat

Na [vercel.com](https://vercel.com) importuj ovaj GitHub repo (framework: Next.js, ostale postavke ostaju podrazumijevane). Prvi deploy može pasti dok baza i varijable iz sljedećih koraka ne postoje; to je u redu.

### 2. Baza podataka (Neon)

1. U Vercel projektu otvori **Storage → Create Database → Neon** (Postgres) i prihvati podrazumijevane postavke.
2. Poveži bazu s projektom (**Connect Project**). Integracija sama dodaje varijablu `DATABASE_URL` u projekat; ništa ne treba kopirati.

Tabele (`invoices`, `clients`, `pdfs`) aplikacija sama napravi pri prvom pokretanju.

### 3. Lozinka i tajna sesije

U **Settings → Environment Variables** dodaj:

| Varijabla | Vrijednost |
|---|---|
| `APP_PASSWORD` | koristi se samo za prvu prijavu: dok nema korisnika, ko se prijavi bilo kojim e-mailom i ovom lozinkom postaje admin. Poslije toga svako ima svoju lozinku (Korisnici). |
| `AUTH_SECRET` | nasumičan string od najmanje 32 znaka, npr. iz `openssl rand -base64 32` |

`AUTH_SECRET` potpisuje kolačić sesije: ko ga zna može napraviti važeću sesiju bez lozinke. Drži ga samo u Vercelu i promijeni ga ako ikad procuri (promjena odjavljuje sve sesije).

Nakon dodavanja varijabli pokreni **Redeploy** (Deployments → ⋯ → Redeploy), jer se varijable primjenjuju tek na novi deploy.

### 4. Prvo korištenje

1. Otvori domen projekta, unesi lozinku i klikni **Prijavi se**. Sesija traje 30 dana; **Odjava** je u navigaciji.
2. Otvori **Uvoz** i učitaj `Brojevi faktura.xlsx`. Pregledaj redove i potvrdi uvoz. Nova faktura se ne može napraviti dok historija nije uvezena, jer numeracija nastavlja od nje.
3. Napravi probnu fakturu: klikni **Pregled** i provjeri da se logo i slova č, ć, š, ž, đ vide ispravno.
4. Stari PDF-ovi uvezenih faktura (jednokratno): `npm run attach-pdfs -- <folder sa fakturama>`. Skripti treba produkcijski `DATABASE_URL`: ako nije postavljen, povlači ga preko Vercel CLI-ja u privremeni fajl i briše ga na kraju. Kad je varijabla na Vercelu označena kao Sensitive, ne može se povući; tada kopiraj connection string iz Vercel → Storage → Neon i pokreni `DATABASE_URL="$(pbpaste)" npm run attach-pdfs -- <folder>`. Broj fakture čita iz teksta PDF-a, ne iz naziva fajla, i prilaže PDF samo kad mu odgovara tačno jedna uvezena faktura. Skenove, ulazne fakture i fakture koje već imaju PDF preskače. `--dry-run` samo prikaže šta bi uradila, a `--rehearse=<xlsx>` proba upoređivanje bez baze.

### Lokalni razvoj

Najjednostavnije, bez baze i bez lozinke, s podacima samo u memoriji (brišu se pri svakom pokretanju):

```bash
npm install
AUTH_DEV_BYPASS=1 FAKTURE_STORE=memory npm run dev
```

Ovaj način ne radi na Vercelu. Za probu korisnika i pristupa bez baze: `FAKTURE_STORE=memory AUTH_SECRET=… APP_PASSWORD=… npm run dev` (prava prijava, podaci u memoriji). Za rad s pravom bazom lokalno, kopiraj `.env.example` u `.env.local`, upiši `DATABASE_URL` (Neon → Connection string), `APP_PASSWORD` i `AUTH_SECRET`, pa `npm run dev`.

Provjere: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:e2e`.

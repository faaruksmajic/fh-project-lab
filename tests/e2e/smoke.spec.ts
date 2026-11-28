/**
 * Browser smoke test over the whole flow against the in-memory store: the
 * dev server starts empty, the history is imported once, then invoices are
 * created, sent, paid and stornirane. The steps build on each other, so they
 * run in order in one worker.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

// Dev-mode compiles the PDF renderer on first use, so single steps may take a while.
test.describe.configure({ mode: "serial", timeout: 90_000 });

const FIXTURE = path.resolve(process.cwd(), "tests/import/fixtures/brojevi-sample.xlsx");

/** Rows in the fixture workbook, the storno row included. */
const IMPORTED_ROWS = 15;
/** Fixture sums in BAM cents, storno excluded: 2024, 2025, 2026. */
const IMPORTED_BAM = 4171955 + 1370109 + 2920941;

/** "1234567" cents -> "12345,67" as the UI prints it. */
const bam = (cents: number): string => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;

/** Today as the dev server sees it (UTC), formatted as the `MM/YY` suffix of an invoice number. */
function todaySuffix(): string {
  const iso = new Date().toISOString();
  return `${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
}

async function fillDomesticInvoice(page: Page, clientName: string, description: string, unitPrice: string) {
  await page.goto("/fakture/nova");
  await page.selectOption("#clientId", { label: clientName });
  await expect(page.locator("#clientName")).toHaveValue(clientName);
  await page.fill("#items-0-description", description);
  await page.fill("#items-0-quantity", "1");
  // Every amount is typed in by hand; the app computes none of them.
  await page.fill("#items-0-unitPrice", unitPrice);
  await page.fill("#items-0-net", unitPrice);
  await page.fill("#items-0-vat", "0,00");
  await page.fill("#items-0-total", unitPrice);
  await page.fill("#totals-net", unitPrice);
  await page.fill("#totals-vat", "0,00");
  await page.fill("#totals-gross", unitPrice);
}

async function createDomesticInvoice(page: Page, clientName: string, description: string, unitPrice: string, preview = false) {
  await fillDomesticInvoice(page, clientName, description, unitPrice);
  if (preview) {
    // The preview opens over the form, in the same page.
    await page.getByRole("button", { name: "Pregled PDF-a" }).click();
    const dialog = page.getByRole("dialog", { name: "Pregled fakture" });
    await expect(dialog.locator("iframe")).toBeVisible();
    expect(page.url()).toMatch(/\/fakture\/nova$/);
    await dialog.getByRole("button", { name: "Zatvori" }).click();
    await expect(dialog).toBeHidden();
  }
  await page.getByRole("button", { name: "Kreiraj fakturu" }).click();
  await page.waitForURL(/\/fakture\/(?!nova$)[^/?]+$/);
  return page.url();
}

async function confirmDialog(page: Page, trigger: string, consequence: RegExp, confirmLabel: string) {
  await page.getByRole("button", { name: trigger, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(consequence);
  await dialog.getByRole("button", { name: confirmLabel, exact: true }).click();
  await expect(dialog).toBeHidden();
}

const CLIENT = "Test Klijent d.o.o.";
let firstInvoiceUrl = "";

test("the sign-in page asks for the password only", async ({ page }) => {
  await page.goto("/prijava");
  await expect(page.getByLabel("Lozinka")).toHaveAttribute("type", "password");
  await expect(page.getByRole("button", { name: "Prijavi se" })).toBeVisible();
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("Google");
});

test("an empty register shows the empty state that leads only to the import", async ({ page }) => {
  await page.goto("/");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Evidencija je prazna" })).toBeVisible();
  const links = main.getByRole("link");
  await expect(links).toHaveCount(1);
  await expect(links.first()).toHaveAttribute("href", "/uvoz");
  await expect(main.getByRole("link", { name: "Nova faktura" })).toHaveCount(0);
});

test("the history workbook is previewed with its review flags and imported", async ({ page }) => {
  await page.goto("/uvoz");
  await page.setInputFiles('input[name="file"]', FIXTURE);
  await page.getByRole("button", { name: "Učitaj i pregledaj" }).click();

  await expect(page.getByRole("heading", { name: /Pregled: brojevi-sample\.xlsx \(15 faktura\)/ })).toBeVisible();
  const preview = page.locator("main table tbody tr");
  await expect(preview).toHaveCount(IMPORTED_ROWS);
  await expect(page.getByText("Duplikat broja 007-07/24")).toHaveCount(2);
  await expect(page.getByText("Broj bez vodećih nula")).toBeVisible();
  await expect(page.getByText("Isti redni broj kao 011-10/24")).toBeVisible();
  await expect(preview.filter({ hasText: "021-12/24" })).toContainText("Stornirana");

  await page.getByRole("button", { name: "Potvrdi uvoz" }).click();
  await expect(page.getByRole("status")).toContainText(`Uvezeno je ${IMPORTED_ROWS} faktura`);
  await page.getByRole("link", { name: "Idi na evidenciju" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("main").getByRole("heading", { name: "Evidencija je prazna" })).toHaveCount(0);
});

test("the dashboard lists the imported invoices and filters them by client", async ({ page }) => {
  await page.goto("/");
  // Filters apply as soon as they change; there is no submit button.
  await page.getByRole("radio", { name: "Sve" }).check({ force: true });
  await expect(page).toHaveURL(/godina=sve/);

  const rows = page.locator('main section[aria-label="Lista faktura"] li');
  await expect(rows).toHaveCount(IMPORTED_ROWS);
  await expect(rows.nth(0)).toContainText("058-11/26");
  await expect(rows.nth(1)).toContainText("050-03/26");
  await expect(rows.last()).toContainText("001-05/24");
  await expect(rows.nth(0)).toContainText("01.11.2026.");
  await expect(rows.filter({ hasText: "021-12/24" })).toContainText("STORNO");
  await expect(page.locator("main [data-invoice-list]")).not.toContainText("Za provjeru");
  await expect(rows.first().getByRole("link", { name: "Finrelay" })).toHaveAttribute("href", /\/fakture\//);

  await page.goto(`/?godina=sve&klijent=${encodeURIComponent("lupontechnologiesd.o.o.")}`);
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "Lupon Technologies d.o.o." })).toHaveCount(4);
  await expect(page.locator("main [data-invoice-list]")).not.toContainText("Lupon Ventures");

  // Back from an invoice returns to the list as it was left, filters included.
  await page.goto("/?godina=sve&klijent=lupontechnologiesd.o.o.");
  await rows.first().getByRole("link").first().click();
  await page.waitForURL(/\/fakture\/[^/?]+$/);
  await page.getByRole("navigation", { name: "Putanja" }).getByRole("link", { name: "Fakture" }).click();
  await expect(page).toHaveURL(/godina=sve&klijent=lupontechnologiesd\.o\.o\./);
  await expect(rows).toHaveCount(4);


  await page.goto("/?godina=2019");
  await expect(page.locator("main")).toContainText("Nema faktura za odabrane filtere.");
});

test("a saved client and a new domestic invoice get the next number and a PDF", async ({ page }) => {
  await page.goto("/klijenti");
  await page.getByRole("button", { name: "Novi klijent" }).click();
  await expect(page.getByRole("dialog", { name: "Novi klijent" })).toBeVisible();
  await page.fill("#name", CLIENT);
  await page.fill("#address", "Ulica 1\n71000 Sarajevo");
  await page.fill("#idNumber", "4200000000001");
  await page.getByRole("button", { name: "Dodaj klijenta" }).click();
  await expect(page.locator("main table")).toContainText(CLIENT);
  await expect(page.getByRole("dialog")).toBeHidden();

  firstInvoiceUrl = await createDomesticInvoice(page, CLIENT, "Konsalting", "1000,00", true);
  const number = `059-${todaySuffix()}`;
  await expect(page.getByRole("heading", { name: `Faktura ${number}` })).toBeVisible();
  await expect(page.locator("main")).toContainText(CLIENT);
  await expect(page.locator("main")).toContainText("1000,00 BAM");

  await page.getByRole("button", { name: "Pregled PDF-a" }).click();
  const pdfDialog = page.getByRole("dialog", { name: `Faktura ${number}` });
  const frame = pdfDialog.locator("iframe");
  await expect(frame).toBeVisible();
  const response = await page.request.get((await frame.getAttribute("src")) ?? "");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/pdf");
  expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await pdfDialog.getByRole("button", { name: "Zatvori" }).click();

  await page.goto("/?godina=sve");
  await expect(page.locator('main section[aria-label="Lista faktura"] li').first()).toContainText(number);
  // Evidencija counts only fiscalised invoices: 059 has no BF yet, so it is listed as left out.
  await page.goto("/evidencija?godina=sve");
  await expect(page.getByRole("region", { name: "Pokazatelji" })).toContainText(`Nenaplaćeno${bam(0)} BAM`);
  await expect(page.locator("main")).toContainText(`Bez BF-a, nije uračunato: ${IMPORTED_ROWS} faktura, ${bam(IMPORTED_BAM + 100000)} BAM`);
});

test("Evidencija shows the totals per year and the split by client, without a chart", async ({ page }) => {
  await page.goto("/evidencija?godina=sve");
  const kpis = page.getByRole("region", { name: "Pokazatelji" });
  // Nothing has a BF yet (imported history and 059), so nothing is counted and all of it is listed as left out.
  await expect(kpis).toContainText(`Fakturisano${bam(0)} BAM`);
  await expect(kpis).toContainText("Broj faktura0");
  await expect(page.locator("main")).toContainText(`Bez BF-a, nije uračunato: ${IMPORTED_ROWS} faktura, ${bam(IMPORTED_BAM + 100000)} BAM`);
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Po godinama" })).toBeVisible();
  for (const year of ["2024", "2025", "2026"]) {
    await expect(page.getByRole("link", { name: `${year}.` })).toBeVisible();
  }

  await page.getByRole("link", { name: "2025", exact: true }).click();
  await expect(page).toHaveURL(/godina=2025/);
  await expect(page.locator("main")).toContainText(`${bam(1370109)} BAM`);
  await expect(page.getByRole("heading", { name: "Po klijentu, 2025." })).toBeVisible();
});

test("marking sent removes editing; BF and payment status stay editable", async ({ page }) => {
  await page.goto(firstInvoiceUrl);
  await expect(page.getByRole("link", { name: "Uredi" })).toBeVisible();

  await confirmDialog(page, "Označi poslanom", /ne može mijenjati/, "Označi poslanom");
  await expect(page.getByRole("link", { name: "Uredi" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Označi poslanom" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("link", { name: "Uredi" })).toHaveCount(0);
  await expect(page.locator("main")).toContainText("Poslana");

  await page.fill("#bf", "BF-2026-01");
  await page.getByRole("button", { name: "Sačuvaj BF" }).click();
  await expect(page.getByText("BF sačuvan.")).toBeVisible();
  await page.reload();
  await expect(page.locator("#bf")).toHaveValue("BF-2026-01");
  await expect(page.locator("main dl").first()).toContainText("BF-2026-01");

  const paid = page.getByRole("radio", { name: "Plaćena", exact: true });
  await paid.click();
  await expect(paid).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Plaćena", exact: true })).toHaveAttribute("aria-checked", "true");

  await page.goto("/");
  await expect(page.locator('main section[aria-label="Lista faktura"] li').first()).toContainText("BF-2026-01");
  await page.goto("/evidencija?godina=sve");
  await expect(page.getByRole("region", { name: "Pokazatelji" })).toContainText(`Nenaplaćeno${bam(0)} BAM`);
});

test("a stornirana invoice keeps its number and the next invoice skips it", async ({ page }) => {
  const suffix = todaySuffix();
  await createDomesticInvoice(page, CLIENT, "Greška", "500,00");
  await expect(page.getByRole("heading", { name: `Faktura 060-${suffix}` })).toBeVisible();

  await page.getByRole("button", { name: "Više radnji" }).click();
  await confirmDialog(page, "Storniraj", /ostaje potrošen/, "Storniraj");
  await expect(page.locator("main")).toContainText("STORNO");
  await expect(page.getByRole("button", { name: "Storniraj" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Označi poslanom" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Uredi" })).toHaveCount(0);
  await expect(page.locator("main")).toContainText("0,00 BAM");

  await createDomesticInvoice(page, CLIENT, "Nastavak", "250,00");
  await expect(page.getByRole("heading", { name: `Faktura 061-${suffix}` })).toBeVisible();

  await page.goto("/?godina=sve");
  const rows = page.locator('main section[aria-label="Lista faktura"] li');
  await expect(rows).toHaveCount(IMPORTED_ROWS + 3);
  await expect(rows.nth(0)).toContainText(`061-${suffix}`);
  await expect(rows.nth(1)).toContainText(`060-${suffix}`);
  await expect(rows.nth(1)).toContainText("STORNO");
  await expect(rows.nth(2)).toContainText(`059-${suffix}`);
  await page.goto("/evidencija?godina=sve");
  const kpis = page.getByRole("region", { name: "Pokazatelji" });
  // Fakturisano: only 059 has a BF; 061 and the history are left out, the stornirana 060 too.
  await expect(kpis).toContainText(`Fakturisano${bam(100000)} BAM`);
  await expect(kpis).toContainText(`Nenaplaćeno${bam(0)} BAM`);
  await expect(page.locator("main")).toContainText(`${bam(IMPORTED_BAM + 25000)} BAM`);
  await expect(kpis).toContainText("stornirano: 2");
});

test("a typed number: a taken one is refused, one out of order asks first, and deleting frees it", async ({ page }) => {
  const suffix = todaySuffix();
  await fillDomesticInvoice(page, CLIENT, "Ručni broj", "300,00");
  await expect(page.locator("#seq")).toHaveValue("62");

  await page.fill("#seq", "61");
  await expect(page.locator("main")).toContainText(`Zauzet: već postoji faktura 061-${suffix}`);

  await page.fill("#seq", "65");
  await page.getByRole("button", { name: "Kreiraj fakturu" }).click();
  const dialog = page.getByRole("dialog", { name: `Broj 065-${suffix} nije po redu` });
  await expect(dialog).toContainText(`062-${suffix}`);
  await dialog.getByRole("button", { name: "Ispravi broj" }).click();
  await expect(dialog).toBeHidden();
  expect(page.url()).toMatch(/\/fakture\/nova$/);

  await page.getByRole("button", { name: "Kreiraj fakturu" }).click();
  await dialog.getByRole("button", { name: `Ipak kreiraj 065-${suffix}` }).click();
  await page.waitForURL(/\/fakture\/(?!nova$)[^/?]+$/);
  await expect(page.getByRole("heading", { name: `Faktura 065-${suffix}` })).toBeVisible();

  await page.getByRole("button", { name: "Više radnji" }).click();
  await confirmDialog(page, "Obriši fakturu", /postaje slobodan/, "Obriši");
  await page.waitForURL(/\/$/);
  await page.goto("/?godina=sve");
  await expect(page.locator("main [data-invoice-list]")).not.toContainText(`065-${suffix}`);

  await page.goto("/fakture/nova");
  await expect(page.locator("#seq")).toHaveValue("62");
});

test.describe("mobile viewport", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  const pageOverflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  test("the main pages do not overflow horizontally", async ({ page }) => {
    for (const url of ["/", "/?godina=sve", firstInvoiceUrl, "/fakture/nova", "/klijenti", "/uvoz", "/obracun"]) {
      await page.goto(url);
      await expect(page.locator("main")).toBeVisible();
      expect(await pageOverflow(page), `horizontal overflow on ${url}`).toBeLessThanOrEqual(0);
    }

    await page.goto("/uvoz");
    await page.setInputFiles('input[name="file"]', FIXTURE);
    await page.getByRole("button", { name: "Učitaj i pregledaj" }).click();
    await expect(page.locator("main table tbody tr")).toHaveCount(IMPORTED_ROWS);
    expect(await pageOverflow(page), "horizontal overflow on the import preview").toBeLessThanOrEqual(0);
  });
});

test("Obračun sa partnerima: add a partner, record uplata and isplata, edit, delete", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Obračun" }).first().click();
  await expect(page.getByRole("heading", { name: "Obračun sa partnerima" })).toBeVisible();

  await page.getByRole("button", { name: "Novi partner" }).first().click();
  await page.fill("#partner-name", "Berina");
  await page.getByRole("button", { name: "Dodaj partnera" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: "Berina" }).click();
  await page.waitForURL(/\/obracun\/[^/]+$/);
  await expect(page.getByRole("heading", { name: "Berina" })).toBeVisible();

  await page.getByRole("button", { name: "Nova uplata" }).click();
  await page.fill("#entry-amount", "1500,50");
  await page.fill("#entry-note", "Faktura 058");
  await page.getByRole("button", { name: "Proknjiži" }).click();
  await expect(page.locator("main table tbody tr")).toHaveCount(1);

  await page.getByRole("button", { name: "Nova isplata" }).click();
  await page.fill("#entry-amount", "0");
  await page.getByRole("button", { name: "Proknjiži" }).click();
  await expect(page.getByRole("dialog")).toContainText("Iznos mora biti veći od nule.");
  await page.fill("#entry-amount", "500");
  await page.getByRole("button", { name: "Proknjiži" }).click();

  const rows = page.locator("main table tbody tr");
  await expect(rows).toHaveCount(2);
  // Uplate and isplate are two separate lists, each with its own total.
  const uplate = page.getByRole("region", { name: "Uplate" });
  const isplate = page.getByRole("region", { name: "Isplate" });
  await expect(uplate.locator("tbody tr")).toHaveCount(1);
  await expect(uplate).toContainText("Faktura 058");
  await expect(isplate.locator("tbody tr")).toHaveCount(1);
  await expect(isplate.locator("tfoot")).toContainText("500,00");
  const tiles = page.getByRole("region", { name: "Zbir" });
  await expect(tiles).toContainText("1500,50 BAM");
  await expect(tiles).toContainText("500,00 BAM");
  await expect(tiles).toContainText("1000,50 BAM");

  // Clicking the amount itself opens the form with the amount selected, so typing replaces it.
  await isplate.getByRole("button", { name: /Promijeni iznos 500,00/ }).click();
  await expect(page.locator("#entry-amount")).toBeFocused();
  await page.keyboard.type("600");
  await expect(page.locator("#entry-amount")).toHaveValue("600");
  await page.getByRole("button", { name: "Sačuvaj izmjene" }).click();
  await expect(tiles).toContainText("900,50 BAM");

  await isplate.getByRole("button", { name: "Obriši" }).click();
  await page.getByRole("button", { name: "Obriši stavku" }).click();
  await expect(rows).toHaveCount(1);
  await expect(isplate).toContainText("Još nema isplata");
  await expect(tiles).toContainText("1500,50 BAM");

  // Poravnanje: settle the whole saldo by hand, e.g. a forgiven debt.
  await page.getByRole("button", { name: "Poravnaj saldo" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("−1500,50 BAM");
  await page.getByRole("button", { name: "Proknjiži poravnanje" }).click();
  await expect(page.getByRole("dialog")).toContainText("Upišite razlog poravnanja");
  await page.fill("#entry-note", "Odrekla se");
  await page.getByRole("button", { name: "Proknjiži poravnanje" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Poravnanja" })).toContainText("Odrekla se");
  await expect(tiles.getByText("Izmireno")).toBeVisible();

  await page.getByRole("navigation", { name: "Putanja" }).getByRole("link", { name: "Obračun" }).click();
  await expect(page.locator("main table tbody tr").filter({ hasText: "Berina" })).toContainText("1500,50");

  // Every change is in the Dnevnik izmjena under Postavke, in the Obračun tab only.
  await page.goto("/postavke?dnevnik=obracun");
  const log = page.getByRole("list", { name: "Izmjene: Obračun" });
  await expect(log).toContainText("Partner dodan · Berina");
  await expect(log).toContainText("Uplata dodana");
  await expect(log).toContainText("Isplata izmijenjena");
  await expect(log).toContainText("Saldo poravnan");
  await page.getByRole("navigation", { name: "Oblasti dnevnika" }).getByRole("link", { name: "Klijenti" }).click();
  await expect(page.getByRole("list", { name: "Izmjene: Klijenti" })).not.toContainText("Berina");
  await page.goto("/obracun");

  // Both pages with data fit a phone screen.
  const partnerUrl = (await page.getByRole("link", { name: "Berina" }).getAttribute("href")) ?? "";
  await page.setViewportSize({ width: 375, height: 800 });
  for (const url of ["/obracun", partnerUrl]) {
    await page.goto(url);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${url}`).toBeLessThanOrEqual(0);
  }
});

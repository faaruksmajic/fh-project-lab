/**
 * One-off: attaches the company's earlier invoice PDFs to the imported rows
 * of the register. The number is read from each PDF's text; scans, incoming
 * invoices and files that fit no single row are skipped and listed.
 *
 *   node --env-file=<file with DATABASE_URL> node_modules/.bin/tsx scripts/attach-pdfs.ts [--dry-run] <folder>...
 *
 * Afterwards every imported row with a PDF gets the real date printed in it
 * (the history only knew the month).
 *
 * With --dry-run nothing is written; the report shows what would be attached.
 * Rows that already have a PDF are never touched, so running it again is safe.
 * With --rehearse=<Brojevi faktura.xlsx> the register is imported from that
 * workbook into memory instead, to try the matching without any database.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Invoice } from "@/domain/types";
import { consolidateClients } from "@/services/clients";
import { commitImport } from "@/services/import";
import { createMemoryStore } from "@/store/memory";
import { attachByNumber, fixImportedDates, type AttachmentOutcome } from "@/services/attachments";
import { createNeonSql } from "@/store/postgres/neon";
import { createPostgresStore } from "@/store/postgres/store";
import type { Store } from "@/store/types";

function pdfFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    // Incoming invoices from suppliers are not in the register; macOS archive leftovers are noise.
    if (name === "Ulazne" || name === "__MACOSX") continue;
    if (statSync(full).isDirectory()) out.push(...pdfFiles(full));
    else if (name.toLowerCase().endsWith(".pdf")) out.push(full);
  }
  return out.sort();
}

/** Reads from the real store but keeps writes in memory, so a dry run reports exactly what a real run would do. */
function dryRun(store: Store): Store {
  const changed = new Map<string, Invoice>();
  const view = (i: Invoice) => changed.get(i.id) ?? i;
  return {
    ...store,
    listInvoices: async () => (await store.listInvoices()).map(view),
    getInvoice: async (id) => {
      const i = await store.getInvoice(id);
      return i && view(i);
    },
    uploadPdf: async ({ invoiceId }) => ({ fileId: invoiceId, url: "" }),
    updateInvoice: async (i) => {
      changed.set(i.id, i);
      return i;
    },
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry-run");
  const rehearse = args.find((a) => a.startsWith("--rehearse="))?.slice("--rehearse=".length);
  const dirs = args.filter((a) => !a.startsWith("--"));
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if ((!url && !rehearse) || dirs.length === 0) {
    throw new Error("Usage: DATABASE_URL=… tsx scripts/attach-pdfs.ts [--dry-run | --rehearse=<xlsx>] <folder>...");
  }

  let store: Store;
  if (rehearse) {
    store = createMemoryStore();
    const imported = await commitImport(store, new Uint8Array(readFileSync(rehearse)));
    if (!imported.ok) throw new Error(`Rehearsal import failed: ${JSON.stringify(imported.error)}`);
    await consolidateClients(store);
  } else {
    const real = createPostgresStore(createNeonSql(url!));
    store = dry ? dryRun(real) : real;
  }
  const outcomes: AttachmentOutcome[] = [];
  for (const file of dirs.flatMap(pdfFiles)) {
    const outcome = await attachByNumber({ store }, { fileName: path.basename(file), bytes: new Uint8Array(readFileSync(file)) });
    outcomes.push(outcome);
    console.log(
      outcome.status === "attached"
        ? `ATTACHED  ${outcome.number.padEnd(10)} ${outcome.client}  <- ${outcome.fileName}`
        : `skipped   ${(outcome.number ?? "").padEnd(10)} ${outcome.reason}  (${outcome.fileName})`,
    );
  }

  const fixes = await fixImportedDates({ store });
  for (const f of fixes) console.log(`DATE      ${f.number.padEnd(10)} ${f.client}  ${f.from} -> ${f.to}`);
  console.log(`${dry ? "[dry run] would set" : "Set"} the real date on ${fixes.length} imported invoices.`);

  const attached = outcomes.filter((o) => o.status === "attached").length;
  const missing = (await store.listInvoices()).filter((i) => i.imported && !i.pdfFileId);
  console.log(`\n${dry ? "[dry run] would attach" : "Attached"} ${attached} PDFs; ${missing.length} imported invoices still without a PDF:`);
  for (const i of missing) console.log(`  ${i.number}  ${i.client.name}${i.state === "Stornirana" ? "  (storno)" : ""}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

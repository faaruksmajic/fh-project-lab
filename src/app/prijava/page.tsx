import { Logo } from "@/components/ui/Logo";
import { PrijavaForm } from "./PrijavaForm";

type Props = { searchParams: Promise<{ error?: string }> };

function messageFor(error: string | undefined): string | null {
  if (!error) return null;
  if (error === "expired") return "Sesija je istekla. Prijavite se ponovo.";
  return "Prijava nije uspjela. Pokušajte ponovo.";
}

export default async function PrijavaPage({ searchParams }: Props) {
  const { error } = await searchParams;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo className="h-14" priority />
          <h1 className="sr-only">Prijava</h1>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-card sm:p-7">
          <PrijavaForm initialError={messageFor(error)} />
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">Pristup samo za korisnike koje je dodao admin.</p>
      </div>
    </main>
  );
}

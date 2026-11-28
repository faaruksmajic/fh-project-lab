"use client";

import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/Field";

export function LogFilters({
  areas,
  users,
  area,
  user,
}: {
  areas: { key: string; label: string }[];
  users: { id: string; name: string }[];
  area: string;
  user: string;
}) {
  const router = useRouter();
  const go = (next: { oblast: string; korisnik: string }) => {
    const p = new URLSearchParams();
    if (next.oblast) p.set("oblast", next.oblast);
    if (next.korisnik) p.set("korisnik", next.korisnik);
    const s = p.toString();
    router.push(s ? `/logovi?${s}` : "/logovi");
  };
  return (
    <div className="grid gap-2 sm:flex sm:items-center">
      <div className="sm:w-56">
        <Select aria-label="Oblast" value={area} onChange={(e) => go({ oblast: e.target.value, korisnik: user })}>
          <option value="">Sve oblasti</option>
          {areas.map((a) => (
            <option key={a.key} value={a.key}>
              {a.label}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:w-56">
        <Select aria-label="Korisnik" value={user} onChange={(e) => go({ oblast: area, korisnik: e.target.value })}>
          <option value="">Svi korisnici</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

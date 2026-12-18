import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/platform/auth";
import { getTenantBySlug } from "@/platform/auth/tenant";
import { searchDocs } from "@/modules/search/queries";
import { PageHeader, Card, CardHeader, Badge, Input, Button, EmptyState } from "@/components/ui";
import { Search, SearchX, AlertTriangle } from "lucide-react";
import { getServerTr } from "@/platform/i18n/lang";

export const metadata = { title: "Search" };

const HREF: Record<string, (slug: string, id: string) => string> = {
  customer: (s, id) => `/${s}/customers/${id}`,
  rental: (s, id) => `/${s}/rentals/${id}`,
  lease: (s, id) => `/${s}/leases/${id}`,
  lead: (s) => `/${s}/crm`,
  deal: (s) => `/${s}/crm`,
  message: (s) => `/${s}/messages`,
};

const GROUP_LABEL: Record<string, [string, string]> = {
  customer: ["Customers", "Клиенты"],
  rental: ["Rentals", "Аренды"],
  lease: ["Leases", "Лизинг"],
  lead: ["Leads", "Заявки"],
  deal: ["Deals", "Сделки"],
  message: ["Messages", "Сообщения"],
};

const TYPE_LABEL: Record<string, [string, string]> = {
  customer: ["customer", "клиент"],
  rental: ["rental", "аренда"],
  lease: ["lease", "лизинг"],
  lead: ["lead", "заявка"],
  deal: ["deal", "сделка"],
  message: ["message", "сообщение"],
};

export default async function SearchPage({
  params, searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { tenantSlug } = await params;
  const { q = "" } = await searchParams;
  const t = await getTenantBySlug(tenantSlug);
  if (!t) notFound();
  const tr = await getServerTr();

  const { hits, degraded } = q.trim()
    ? await searchDocs(t.id, q)
    : { hits: [], degraded: false };

  // Presentation-only grouping: bucket hits by source type, preserving
  // within-group score order.
  const groups = new Map<string, typeof hits>();
  for (const h of hits) {
    const list = groups.get(h.source_type) ?? [];
    list.push(h);
    groups.set(h.source_type, list);
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <PageHeader
        title={tr("Search", "Поиск")}
        subtitle={tr("Semantic + keyword search across customers, contracts, leads, deals and messages — scoped to what you can see.", "Поиск по клиентам, договорам, заявкам, сделкам и сообщениям — в пределах вашего доступа.")}
        icon={<Search className="h-4.5 w-4.5" />}
      />

      <form className="flex gap-2" action={`/${tenantSlug}/search`} method="get">
        <Input
          name="q" defaultValue={q} autoFocus
          placeholder={tr("e.g. overdue Ferrari client, or a phone, plate, note…", "Имя, телефон, госномер или заметка…")}
          className="h-10 flex-1"
        />
        <Button type="submit" className="h-10 px-5">
          <Search className="h-4 w-4" />
          {tr("Search", "Найти")}
        </Button>
      </form>

      {q.trim() && (
        <div className="mt-6 space-y-4">
          {degraded && (
            <div className="flex items-start gap-2.5 rounded-field border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{tr("Smart search unavailable — keyword matches only.", "Умный поиск недоступен — показаны только точные совпадения.")}</span>
            </div>
          )}
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-3">
            {tr(`${hits.length} result${hits.length === 1 ? "" : "s"}`, `Найдено: ${hits.length}`)}
          </div>
          {Array.from(groups.entries()).map(([type, groupHits]) => (
            <Card key={type} className="overflow-hidden">
              <CardHeader title={GROUP_LABEL[type] ? tr(...GROUP_LABEL[type]) : type} count={groupHits.length} />
              <ul className="divide-y divide-line-soft">
                {groupHits.map((h) => {
                  const href = (HREF[h.source_type] ?? (() => `/${tenantSlug}`))(tenantSlug, h.source_id);
                  return (
                    <li key={`${h.source_type}:${h.source_id}`}>
                      <Link
                        href={href}
                        className="block px-4 py-3 transition-colors hover:bg-sunken/60"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-medium text-ink">{h.title || tr("(untitled)", "(без названия)")}</span>
                          <Badge tone="neutral">
                            <span className="capitalize">{TYPE_LABEL[h.source_type] ? tr(...TYPE_LABEL[h.source_type]) : h.source_type}</span>
                          </Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm text-ink-2">{h.snippet}</p>
                        <div className="mt-1 text-[11px] text-ink-3 tnum">
                          {tr("match", "совпадение")} {(h.score * 100).toFixed(0)}%
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
          {hits.length === 0 && (
            <EmptyState
              icon={<SearchX className="h-5 w-5" />}
              title={tr("Nothing found", "Ничего не найдено")}
              description={tr("Try a different phrase — a name, phone number, plate or note.", "Попробуйте другой запрос: имя, телефон, госномер или заметку.")}
            />
          )}
        </div>
      )}
    </main>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  PageHeader,
  Card,
  CardHeader,
  Badge,
  Button,
  Input,
  Table,
  TH,
  TD,
  EmptyState,
  cx,
  type BadgeTone,
} from "@/components/ui";
import { CreateCustomerModal } from "@/components/modals/CreateCustomerModal";
import { deleteCustomer } from "@/modules/crm/customer-actions";
import { recordHref } from "@/lib/return-navigation";
import { DocumentPanel } from "@/components/documents/DocumentPanel";
import { ChevronLeft, ChevronRight, Paperclip, Pencil, Plus, Trash2, Users } from "lucide-react";
import type { customer as CustomerTable } from "@/platform/db/schema";
import { useTr } from "@/platform/i18n/client";
import { localizeKnown } from "./known-messages";

type Customer = typeof CustomerTable.$inferSelect;

const SOURCE_TONE: Record<string, BadgeTone> = {
  whatsapp: "success",
  instagram: "brand",
  facebook: "info",
  localrent: "warning",
  yango: "info",
  walk_in: "neutral",
};

const ICON_BTN = "rounded-field p-1.5 transition-colors disabled:opacity-50";

export default function CustomersList({
  customers,
  total,
  page,
  pageSize,
  tenantId,
  tenantSlug,
}: {
  customers: Customer[];
  total: number;
  page: number;
  pageSize: number;
  tenantId: string;
  tenantSlug: string;
}) {
  const router = useRouter();
  const tr = useTr();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [showModal, setShowModal] = useState(false);
  const [editCustomer, setEditCustomer] = useState<Customer | null>(null);
  const [notice, setNotice] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [docCustomer, setDocCustomer] = useState<Customer | null>(null);
  const [searchInput, setSearchInput] = useState(searchParams.get("search") ?? "");
  const [isPending, startTransition] = useTransition();

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const activeSearch = searchParams.get("search") ?? "";
  const [previousSearch, setPreviousSearch] = useState(activeSearch);
  if (previousSearch !== activeSearch) {
    setPreviousSearch(activeSearch);
    setSearchInput(activeSearch);
  }
  const returnTo = `${pathname}?${searchParams.toString()}`;

  function navigate(nextPage: number, search?: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(nextPage));
    if (search !== undefined) {
      if (search) params.set("search", search);
      else params.delete("search");
    }
    startTransition(() => router.replace(`${pathname}?${params.toString()}`));
  }

  function onSearch(e: React.FormEvent) {
    e.preventDefault();
    navigate(1, searchInput.trim());
  }

  async function handleDelete(customer: Customer) {
    const confirmation = prompt(tr("Type DELETE to permanently delete this unused customer", "Введите DELETE, чтобы навсегда удалить этого клиента без истории"));
    if (confirmation !== "DELETE") return;
    setDeletingId(customer.id);
    setDeleteError("");
    setNotice("");
    try {
      const result = await deleteCustomer(tenantId, customer.id, confirmation);
      if (result.error) {
        setDeleteError(localizeKnown(tr, result.error));
        return;
      }
      setNotice(tr("Customer deleted", "Клиент удалён"));
      router.refresh();
    } catch {
      setDeleteError(tr("Customer deletion failed", "Не удалось удалить клиента"));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div aria-busy={isPending}>
      <PageHeader
        title={tr("Customers", "Клиенты")}
        subtitle={tr(`${total.toLocaleString()} customer${total === 1 ? "" : "s"} in your database`, `Клиентов в базе: ${total.toLocaleString("ru-RU")}`)}
        icon={<Users className="h-4.5 w-4.5" />}
        action={
          <Button onClick={() => setShowModal(true)}>
            <Plus className="h-4 w-4" /> {tr("Add customer", "Добавить клиента")}
          </Button>
        }
      />

      {(showModal || editCustomer) && (
        <CreateCustomerModal
          tenantId={tenantId}
          customer={editCustomer ?? undefined}
          onClose={() => { setShowModal(false); setEditCustomer(null); }}
          onCreated={() => { setNotice(editCustomer ? tr("Customer updated", "Клиент сохранён") : tr("Customer added", "Клиент добавлен")); router.refresh(); }}
        />
      )}

      {notice && <p role="status" className="mb-4 text-sm text-success">{notice}</p>}
      {deleteError && <p role="alert" className="mb-4 text-sm text-danger">{deleteError}</p>}

      {docCustomer && (
        <div className="mb-6">
          <DocumentPanel
            tenantId={tenantId}
            entityType="customer"
            entityId={docCustomer.id}
            entityLabel={docCustomer.name}
            onClose={() => setDocCustomer(null)}
          />
        </div>
      )}

      {/* Search bar (server-side; searches name + phone) */}
      <form onSubmit={onSearch} className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          type="search"
          placeholder={tr("Search name, phone or email…", "Имя, телефон или email…")}
          aria-label={tr("Search customers by name, phone or email", "Поиск клиентов по имени, телефону или email")}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="w-full min-w-0 sm:w-80"
        />
        <Button type="submit" variant="secondary" size="sm" disabled={isPending}>
          {isPending ? tr("Searching…", "Ищем…") : tr("Search", "Найти")}
        </Button>
        {activeSearch && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearchInput("");
              navigate(1, "");
            }}
          >
            {tr("Clear", "Сбросить")}
          </Button>
        )}
      </form>

      {customers.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={tr("No customers found", "Клиенты не найдены")}
          description={
            activeSearch
              ? tr("No customers match that search. Try a different name, phone number or email.", "По этому запросу никого нет. Попробуйте другое имя, телефон или email.")
              : tr("Add your first customer to get started.", "Добавьте первого клиента.")
          }
          action={
            !activeSearch ? (
              <Button onClick={() => setShowModal(true)}>
                <Plus className="h-4 w-4" /> {tr("Add customer", "Добавить клиента")}
              </Button>
            ) : <Button variant="secondary" onClick={() => { setSearchInput(""); navigate(1, ""); }}>{tr("Clear search", "Сбросить поиск")}</Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title={tr("Customer directory", "Список клиентов")} count={total} />
          <Table fixed className="min-w-[760px]">
            <colgroup>
              <col className="w-[19%]" />
              <col className="w-[14%]" />
              <col className="w-[17%]" />
              <col className="w-[8%]" />
              <col className="w-[10%]" />
              <col />
              <col className="w-[132px]" />
            </colgroup>
            <thead>
              <tr>
                <TH>{tr("Name", "Имя")}</TH>
                <TH>{tr("Phone", "Телефон")}</TH>
                <TH>Email</TH>
                <TH>{tr("Division", "Направление")}</TH>
                <TH>{tr("Source", "Источник")}</TH>
                <TH>{tr("Notes", "Заметки")}</TH>
                <TH className="px-2 text-right">{tr("Actions", "Действия")}</TH>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id} className="transition-colors hover:bg-sunken/50">
                  <TD className="font-medium text-ink">
                    <Link
                      href={recordHref(`/${tenantSlug}/customers/${c.id}`, returnTo)}
                      className="block truncate hover:text-brand-700 hover:underline"
                      title={c.name}
                    >
                      {c.name}
                    </Link>
                  </TD>
                  <TD className="truncate tnum" title={c.phone ?? undefined}>{c.phone ? <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="hover:text-brand-700 hover:underline">{c.phone}</a> : "—"}</TD>
                  <TD className="truncate" title={c.email ?? undefined}>{c.email ? <a href={`mailto:${c.email}`} className="hover:text-brand-700 hover:underline">{c.email}</a> : "—"}</TD>
                  <TD>
                    <Badge tone={c.division === "rent" ? "info" : "brand"}>{c.division === "rent" ? tr("rent", "аренда") : c.division === "lease" ? tr("lease", "лизинг") : c.division}</Badge>
                  </TD>
                  <TD>
                    {c.source ? (
                      <Badge tone={SOURCE_TONE[c.source] ?? "neutral"}>{c.source === "walk_in" ? tr("walk_in", "пришёл в офис") : c.source}</Badge>
                    ) : (
                      "—"
                    )}
                  </TD>
                  <TD className="truncate" title={c.notes ?? undefined}>{c.notes || "—"}</TD>
                  <TD className="px-2">
                    <div className="flex items-center justify-end gap-0.5">
                    <button type="button" onClick={() => setEditCustomer(c)} className={cx(ICON_BTN, "text-ink-3 hover:bg-sunken hover:text-ink")} aria-label={tr(`Edit ${c.name}`, `Изменить: ${c.name}`)} title={tr("Edit customer", "Изменить клиента")}>
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => handleDelete(c)} disabled={deletingId === c.id} className={cx(ICON_BTN, "text-danger hover:bg-rose-50")} aria-label={tr(`Delete ${c.name}`, `Удалить: ${c.name}`)} title={tr("Delete customer", "Удалить клиента")}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setDocCustomer(c)}
                      className={cx(
                        ICON_BTN,
                        docCustomer?.id === c.id
                          ? "bg-brand-50 text-brand-700"
                          : "text-ink-3 hover:bg-sunken hover:text-ink-2"
                      )}
                      aria-label={tr("Documents", "Документы")}
                      title={tr("Documents", "Документы")}
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>
                    </div>
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>

          {/* Pagination controls */}
          <div className="flex items-center justify-between border-t border-line-soft px-5 py-3 text-sm text-ink-2">
            <span className="tnum">
              {start}–{end} {tr("of", "из")} {total.toLocaleString()}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => navigate(page - 1)}
                disabled={page <= 1 || isPending}
                className="rounded-field p-1.5 transition-colors hover:bg-sunken disabled:opacity-40"
                aria-label={tr("Previous page", "Предыдущая страница")}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 tnum">
                {page} / {totalPages}
              </span>
              <button
                onClick={() => navigate(page + 1)}
                disabled={page >= totalPages || isPending}
                className="rounded-field p-1.5 transition-colors hover:bg-sunken disabled:opacity-40"
                aria-label={tr("Next page", "Следующая страница")}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

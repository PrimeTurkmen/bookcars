"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui";
import { CreateCustomerModal, type EditableCustomer } from "@/components/modals/CreateCustomerModal";
import { deleteCustomer } from "@/modules/crm/customer-actions";
import { useTr } from "@/platform/i18n/client";
import { localizeKnown } from "./known-messages";

export function CustomerActions({ tenantId, customer }: { tenantId: string; customer: EditableCustomer }) {
  const router = useRouter();
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    const confirmation = prompt(tr("Type DELETE to permanently delete this unused customer", "Введите DELETE, чтобы навсегда удалить этого клиента без истории"));
    if (confirmation !== "DELETE") return;
    setDeleting(true);
    setError(null);
    try {
      const result = await deleteCustomer(tenantId, customer.id, confirmation);
      if (result.error) {
        setError(localizeKnown(tr, result.error));
        setDeleting(false);
        return;
      }
      window.location.href = `/${window.location.pathname.split("/")[1]}/customers`;
    } catch (e) {
      setError(e instanceof Error ? localizeKnown(tr, e.message) : tr("Customer deletion failed", "Не удалось удалить клиента"));
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {saved && <span role="status" className="text-sm text-success">{tr("Customer updated", "Клиент сохранён")}</span>}
      {error && <span role="alert" className="text-sm text-danger">{error}</span>}
      <Button variant="secondary" disabled={deleting} onClick={() => { setSaved(false); setOpen(true); }}>
        <Pencil className="h-4 w-4" /> {tr("Edit customer", "Изменить клиента")}
      </Button>
      <Button variant="danger" disabled={deleting} onClick={handleDelete}>
        <Trash2 className="h-4 w-4" /> {deleting ? tr("Deleting…", "Удаляем…") : tr("Delete", "Удалить")}
      </Button>
      {open && <CreateCustomerModal tenantId={tenantId} customer={customer} onClose={() => setOpen(false)} onCreated={() => { setSaved(true); router.refresh(); }} />}
    </div>
  );
}

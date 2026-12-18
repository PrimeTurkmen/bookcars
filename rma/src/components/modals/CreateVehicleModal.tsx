"use client";

import { useState } from "react";
import { createVehicle } from "@/modules/fleet/queries";
import { Button, Input, Select, Label } from "@/components/ui";
import { Modal, ModalFooter, ModalError, ModalCancel } from "@/components/ui/Modal";
import { useTr } from "@/platform/i18n/client";

const DIVISIONS = ["rent", "lease"];

export function CreateVehicleModal({
  tenantId,
  onClose,
  onCreated,
}: {
  tenantId: string;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const tr = useTr();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const fd = new FormData(e.currentTarget);
    try {
      await createVehicle(tenantId, {
        make: String(fd.get("make")),
        model: String(fd.get("model")),
        year: Number(fd.get("year")) || undefined,
        plate: String(fd.get("plate")),
        dailyRate: Number(fd.get("dailyRate")) || undefined,
        weeklyRate: Number(fd.get("weeklyRate")) || undefined,
        monthlyRate: Number(fd.get("monthlyRate")) || undefined,
        imei: String(fd.get("imei") || ""),
        division: String(fd.get("division") || "rent"),
      });
      onCreated?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : tr("Failed to add vehicle", "Не удалось добавить машину"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={tr("Add Vehicle", "Добавить машину")} onClose={onClose} busy={submitting} protectChanges>
      {error && <ModalError>{error}</ModalError>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{tr("Make *", "Марка *")}</Label>
            <Input name="make" required className="w-full" placeholder={tr("e.g. Toyota", "например, Toyota")} />
          </div>
          <div>
            <Label>{tr("Model *", "Модель *")}</Label>
            <Input name="model" required className="w-full" placeholder={tr("e.g. Camry", "например, Camry")} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{tr("Year", "Год")}</Label>
            <Input
              name="year"
              type="number"
              min={1900}
              max={2100}
              className="w-full"
              placeholder={new Date().getFullYear().toString()}
            />
          </div>
          <div>
            <Label>{tr("Plate *", "Госномер *")}</Label>
            <Input name="plate" required className="w-full" placeholder={tr("e.g. A12345", "например, A12345")} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label>{tr("Daily Rate (AED)", "Цена за день (AED)")}</Label>
            <Input name="dailyRate" type="number" min={0} className="w-full" placeholder="0" />
          </div>
          <div>
            <Label>{tr("Weekly Rate (AED)", "Цена за неделю (AED)")}</Label>
            <Input name="weeklyRate" type="number" min={0} className="w-full" placeholder="0" />
          </div>
          <div>
            <Label>{tr("Monthly Rate (AED)", "Цена за месяц (AED)")}</Label>
            <Input name="monthlyRate" type="number" min={0} className="w-full" placeholder="0" />
          </div>
        </div>

        <div>
          <Label>{tr("Division", "Направление")}</Label>
          <Select name="division" className="w-full">
            {DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {d === "rent" ? tr("rent", "аренда") : tr("lease", "лизинг")}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label>IMEI (Pilot GPS)</Label>
          <Input name="imei" className="w-full" placeholder={tr("Optional — for live GPS tracking", "Необязательно — для GPS-отслеживания")} />
        </div>

        <ModalFooter>
          <ModalCancel />
          <Button type="submit" disabled={submitting}>
            {submitting ? tr("Adding...", "Добавляем…") : tr("Add Vehicle", "Добавить машину")}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

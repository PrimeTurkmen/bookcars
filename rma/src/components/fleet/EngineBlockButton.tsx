"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Lock } from "lucide-react";
import { Button, Input, Label } from "@/components/ui";
import { Modal, ModalCancel, ModalError, ModalFooter } from "@/components/ui/Modal";
import { blockVehicleEngine } from "@/modules/fleet/engine-block-actions";
import { ENGINE_BLOCK_CONFIRMATION } from "@/modules/fleet/engine-block";
import type { FleetVehicle } from "@/modules/fleet/queries";
import { useTr } from "@/platform/i18n/client";

export function EngineBlockButton({
  tenantId,
  vehicle,
  allowed,
}: {
  tenantId: string;
  vehicle: Pick<FleetVehicle, "id" | "imei" | "plate" | "make" | "model" | "gpsBlocked">;
  allowed: boolean;
}) {
  const router = useRouter();
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commandId, setCommandId] = useState<number | null>(null);

  if (!allowed || !vehicle.imei || vehicle.id === vehicle.imei || vehicle.gpsBlocked) return null;

  const title = `${vehicle.make} ${vehicle.model}`.trim() || vehicle.plate;

  function close() {
    setOpen(false);
    setConfirmation("");
    setError(null);
    setCommandId(null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await blockVehicleEngine(tenantId, vehicle.id, confirmation);
      setCommandId(result.commandId);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Pilot could not accept the engine-block command", "Pilot не принял команду блокировки двигателя"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="danger" size="sm" onClick={() => setOpen(true)}>
        <Lock className="h-3.5 w-3.5" /> {tr("Disable engine", "Заблокировать двигатель")}
      </Button>
      {open && (
        <Modal title={tr(`Disable ${title}?`, `Заблокировать ${title}?`)} subtitle={vehicle.plate} onClose={close} busy={busy}>
          {commandId !== null ? (
            <div className="rounded-field border border-success-line bg-success-soft p-4 text-sm text-ink-2">
              <p className="flex items-center gap-2 font-medium text-success">
                <CheckCircle2 className="h-4 w-4" /> {tr("Pilot accepted command", "Pilot принял команду")} #{commandId}
              </p>
              <p className="mt-2">{tr("The live engine status will change after the vehicle confirms the command.", "Статус двигателя изменится, когда машина подтвердит команду.")}</p>
              <ModalFooter><ModalCancel>{tr("Close", "Закрыть")}</ModalCancel></ModalFooter>
            </div>
          ) : (
            <form onSubmit={submit}>
              {error && <ModalError>{error}</ModalError>}
              <p className="mb-4 text-sm text-ink-2">
                {tr("This sends a real engine-block command through Pilot. Use it only when the vehicle is parked with ignition off.", "Машине уйдёт настоящая команда блокировки двигателя через Pilot. Используйте, только когда машина стоит и зажигание выключено.")}
              </p>
              <Label htmlFor="engine-block-confirmation">
                {tr("Type", "Введите")} <span className="font-mono font-semibold">{ENGINE_BLOCK_CONFIRMATION}</span> {tr("to confirm", "для подтверждения")}
              </Label>
              <Input
                id="engine-block-confirmation"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="off"
                className="mt-1 w-full"
              />
              <ModalFooter>
                <ModalCancel>{tr("Cancel", "Отмена")}</ModalCancel>
                <Button type="submit" variant="danger" disabled={busy || confirmation !== ENGINE_BLOCK_CONFIRMATION}>
                  {busy ? tr("Sending…", "Отправляем…") : tr("Disable engine", "Заблокировать двигатель")}
                </Button>
              </ModalFooter>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Label } from "@/components/ui";
import { CheckCircle2, Download, ExternalLink, FileText, Send, UploadCloud } from "lucide-react";
import { confirmTarsUpload } from "@/modules/rental/actions";
import { reviewTarsSubmission, submitTarsApplication } from "@/modules/rental/tars-actions";
import type { TarsSubmissionPackage } from "@/platform/integrations/tars/submission";
import { useTr } from "@/platform/i18n/client";
import { serverMessage } from "@/components/rental/server-message";

interface Props {
  tenantId: string;
  tenantSlug: string;
  rentalId: string;
  /** RMA agreement number printed on the contract; the TARS application must carry the same one. */
  agreementNumber?: string | null;
  /** When the customer signed in the CRM; the TARS step opens only after that. */
  signedAt?: Date | null;
  contractUrl: string | null;
  tarsDocumentNumber: string | null;
  customerName: string;
  customerEmiratesId: string | null;
  customerDocumentsReviewed: boolean;
  vehiclePlate: string;
  vehicleVin: string | null;
  vehicleOdometer: number | null;
  startOdometer: number | null;
  startFuelPercent: number | null;
  startAt: string;
  returnAt: string;
  canManage: boolean;
  autoEnabled: boolean;
  autoDryRun: boolean;
  submissionStatus: string;
  submissionHash: string | null;
  submissionAttempts: number;
  submissionError: string | null;
  initialSubmission: TarsSubmissionPackage | null;
}

type Review = { hash: string; submission: TarsSubmissionPackage };

export function TarsSection(props: Props) {
  const initialReview = props.initialSubmission && props.submissionHash ? { hash: props.submissionHash, submission: props.initialSubmission } : null;
  const router = useRouter();
  const tr = useTr();
  const [signatureConfirmed, setSignatureConfirmed] = useState(false);
  const [agreementNumber, setAgreementNumber] = useState(props.initialSubmission?.handoff.agreementNumber ?? props.agreementNumber ?? props.rentalId.slice(0, 8).toUpperCase());
  const [location, setLocation] = useState(props.initialSubmission?.handoff.rental.location ?? "Dubai");
  const [odometer, setOdometer] = useState(props.initialSubmission?.handoff.rental.odometer.toString() ?? props.startOdometer?.toString() ?? props.vehicleOdometer?.toString() ?? "");
  const [fuelPercent, setFuelPercent] = useState(props.initialSubmission?.handoff.rental.fuelPercent.toString() ?? props.startFuelPercent?.toString() ?? "");
  const [documentNumber, setDocumentNumber] = useState(props.tarsDocumentNumber ?? "");
  const [uploadedDocument, setUploadedDocument] = useState(props.tarsDocumentNumber);
  const [review, setReview] = useState<Review | null>(initialReview);
  const [status, setStatus] = useState(props.submissionStatus);
  const [attempts, setAttempts] = useState(props.submissionAttempts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(props.submissionError);
  const [notice, setNotice] = useState<string | null>(null);

  const missing = [
    props.autoEnabled && !props.customerEmiratesId && tr("Add the customer's Emirates ID", "Добавьте Emirates ID клиента"),
    props.autoEnabled && !props.customerDocumentsReviewed && tr("Review the customer's documents", "Проверьте документы клиента"),
    !props.vehicleVin && tr("Add the vehicle VIN", "Добавьте VIN машины"),
  ].filter(Boolean) as string[];

  function manualLinks() {
    return (
      <div className="flex flex-wrap gap-2">
        {props.contractUrl && <a href={props.contractUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-1.5 rounded-field border border-line bg-surface px-3 text-sm font-medium text-brand-700 hover:bg-sunken"><Download className="h-4 w-4" /> {tr("Download filled PDF", "Скачать заполненный PDF")}</a>}
        <a href="/forms/rma-rental-contract-blank.pdf" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-1.5 rounded-field border border-line bg-surface px-3 text-sm font-medium text-brand-700 hover:bg-sunken"><FileText className="h-4 w-4" /> {tr("Download blank form", "Скачать пустой бланк")}</a>
        <a href="https://tars.rta.ae/apps/business/en/rentals" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-1.5 rounded-field border border-line bg-surface px-3 text-sm font-medium text-brand-700 hover:bg-sunken"><ExternalLink className="h-4 w-4" /> {tr("Open TARS", "Открыть TARS")}</a>
      </div>
    );
  }

  async function reviewSubmission() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await reviewTarsSubmission(props.tenantId, props.tenantSlug, props.rentalId, {
        agreementNumber,
        signatureConfirmed,
        location,
        odometer: Number(odometer),
        fuelPercent: Number(fuelPercent),
      });
      setReview({ hash: result.hash, submission: result.submission });
      setStatus(result.status);
      setNotice(tr("Review saved. Check the exact package below, then confirm it separately.", "Проверка сохранена. Сверьте данные ниже и подтвердите отправку отдельной кнопкой."));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Failed to review the TARS package", "Не удалось подготовить данные для TARS"));
    } finally {
      setBusy(false);
    }
  }

  async function confirmSubmission() {
    if (!review) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await submitTarsApplication(props.tenantId, props.tenantSlug, props.rentalId, review.hash);
      setStatus(result.status);
      setAttempts(result.attempts);
      if (result.status === "failed") setError(result.error ?? tr("TARS submission failed", "Отправка в TARS не удалась"));
      else {
        setNotice(result.status === "dry_run" ? `${tr("Dry run complete:", "Пробный запуск выполнен:")} ${result.summary}` : tr(`TARS accepted document ${result.documentNumber}.`, `TARS принял договор ${result.documentNumber}.`));
        if (result.documentNumber) setUploadedDocument(result.documentNumber);
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("TARS submission failed", "Отправка в TARS не удалась"));
    } finally {
      setBusy(false);
    }
  }

  async function confirmUpload() {
    setBusy(true);
    setError(null);
    try {
      await confirmTarsUpload(props.tenantId, props.rentalId, documentNumber, props.tenantSlug, signatureConfirmed);
      setUploadedDocument(documentNumber.trim());
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Failed to record the TARS confirmation", "Не удалось записать подтверждение TARS"));
    } finally {
      setBusy(false);
    }
  }

  const statusLabel: Record<string, string> = {
    not_started: tr("Not uploaded", "Не загружен"),
    reviewed: tr("reviewed", "проверено"),
    running: tr("running", "выполняется"),
    dry_run: tr("dry run", "пробный запуск"),
    failed: tr("failed", "ошибка"),
    submitted: tr("submitted", "отправлено"),
  };

  if (uploadedDocument) {
    return (
      <div className="flex flex-wrap items-center gap-2 border-t border-line-soft pt-3">
        <Badge tone="success"><CheckCircle2 className="h-3.5 w-3.5" /> {tr("Uploaded to TARS", "Загружен в TARS")}</Badge>
        <span className="text-sm font-medium text-ink tnum">{uploadedDocument}</span>
      </div>
    );
  }

  // RMA today: the contract is registered in TARS by a person; the CRM shows exactly what to
  // enter and records the result. The old "download a JSON package and run a script" flow
  // is gone from this screen — it only made sense to a developer.
  if (!props.autoEnabled) {
    const dubai = (iso: string) => new Date(new Date(iso).getTime() + 4 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
    const rows: Array<[string, string]> = [
      [tr("Agreement number", "Номер договора"), props.agreementNumber ?? "—"],
      [tr("Customer", "Клиент"), `${props.customerName}${props.customerEmiratesId ? ` · EID ${props.customerEmiratesId}` : ""}`],
      [tr("Car", "Машина"), `${props.vehiclePlate}${props.vehicleVin ? ` · VIN ${props.vehicleVin}` : ""}`],
      [tr("From", "С"), dubai(props.startAt)],
      [tr("To", "По"), dubai(props.returnAt)],
      [tr("Odometer / fuel", "Пробег / топливо"), `${props.startOdometer ?? "—"} ${tr("km", "км")} · ${props.startFuelPercent ?? "—"} %`],
      [tr("Location", "Место"), "Dubai"],
    ];
    return (
      <div className="space-y-3 border-t border-line-soft pt-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-ink">{tr("TARS registration", "Регистрация в TARS")}</p>
          <Badge tone="neutral">{tr("Not in TARS yet", "Ещё не в TARS")}</Badge>
        </div>
        {!props.signedAt ? (
          <p className="text-xs text-ink-3">{tr("Opens after the customer has signed the contract.", "Откроется после подписи клиента.")}</p>
        ) : !props.agreementNumber || !props.vehicleVin ? (
          <p className="text-xs text-warn">{!props.vehicleVin ? tr("Add the vehicle VIN first.", "Сначала добавьте VIN машины.") : tr("Create the contract first; it assigns the agreement number.", "Сначала создайте договор: при создании присваивается номер.")}</p>
        ) : (
          <>
            <p className="text-xs text-ink-2">{tr("Download the filled contract, upload it in TARS with exactly these values, then confirm below.", "Скачайте заполненный договор, загрузите его в TARS точно с этими значениями и подтвердите ниже.")}</p>
            {manualLinks()}
            <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 rounded-field bg-sunken p-3 text-sm">
              {rows.map(([label, value]) => (<div key={label} className="contents"><dt className="text-ink-3">{label}</dt><dd className="min-w-0 break-words font-medium text-ink tnum">{value}</dd></div>))}
            </dl>
            {props.canManage && (
              <div className="flex flex-wrap items-end gap-2">
                <div><Label htmlFor="tars-document">{tr("Number shown in TARS", "Номер из TARS")}</Label><Input id="tars-document" value={documentNumber || props.agreementNumber} onChange={(e) => setDocumentNumber(e.target.value)} className="w-48" /></div>
                <Button size="sm" disabled={busy} onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    const number = (documentNumber || props.agreementNumber || "").trim();
                    await confirmTarsUpload(props.tenantId, props.rentalId, number, props.tenantSlug, true);
                    setUploadedDocument(number);
                    window.location.reload();
                  } catch (e) {
                    setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Failed to record the TARS registration", "Не удалось записать регистрацию в TARS"));
                  } finally {
                    setBusy(false);
                  }
                }}><CheckCircle2 className="h-4 w-4" /> {busy ? tr("Saving…", "Сохраняем…") : tr("Registered in TARS", "Зарегистрировано в TARS")}</Button>
              </div>
            )}
          </>
        )}
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3 border-t border-line-soft pt-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-ink">{tr("TARS handoff", "Передача в TARS")}</p>
          <p className="text-xs text-ink-3">{props.autoEnabled ? tr("Review the server-built package, then confirm the automatic browser submission.", "Проверьте подготовленные данные, затем подтвердите автоматическую отправку.") : tr("Automatic submission is disabled. Download the package for the existing manual TARS workflow.", "Автоматическая отправка выключена. Загрузите договор в TARS вручную.")}</p>
        </div>
        <Badge tone={status === "failed" ? "danger" : status === "dry_run" ? "success" : "neutral"}>{statusLabel[status] ?? status.replaceAll("_", " ")}</Badge>
      </div>

      {missing.length > 0 ? (
        <ul className="list-disc pl-5 text-xs text-warn">{missing.map((item) => <li key={item}>{item}</li>)}</ul>
      ) : props.canManage ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="tars-agreement">{tr("Agreement number", "Номер договора")}</Label><Input id="tars-agreement" value={agreementNumber} onChange={(e) => setAgreementNumber(e.target.value)} /></div>
            <div><Label htmlFor="tars-location">{tr("Rental location", "Место аренды")}</Label><Input id="tars-location" value={location} onChange={(e) => setLocation(e.target.value)} /></div>
            <div><Label htmlFor="tars-odometer">{tr("Handover odometer (km)", "Пробег при выдаче (км)")}</Label><Input id="tars-odometer" type="number" min={0} value={odometer} onChange={(e) => setOdometer(e.target.value)} /></div>
            <div><Label htmlFor="tars-fuel">{tr("Fuel / battery level (%)", "Топливо / заряд (%)")}</Label><Input id="tars-fuel" type="number" min={0} max={100} value={fuelPercent} onChange={(e) => setFuelPercent(e.target.value)} /></div>
          </div>

          <label className="flex items-start gap-2 text-xs text-ink-2">
            <input type="checkbox" className="mt-0.5" checked={signatureConfirmed} onChange={(e) => setSignatureConfirmed(e.target.checked)} />
            <span>{tr("I confirm that the required renter and agency signatures are complete.", "Подтверждаю: подписи арендатора и компании на месте.")}</span>
          </label>

          {props.autoEnabled && <div className="space-y-3 rounded-field bg-sunken p-3">
            <Button size="sm" variant="secondary" onClick={reviewSubmission} disabled={busy || !signatureConfirmed}>{tr("Review automatic submission", "Проверить автоматическую отправку")}</Button>
            {review && <div className="space-y-2 text-xs text-ink-2">
              <p><strong className="text-ink">{review.submission.handoff.customer.name}</strong> · {tr(`${review.submission.customerDocuments.length} reviewed document(s)`, `проверенных документов: ${review.submission.customerDocuments.length}`)} · {review.submission.handoff.vehicle.plate} · VIN {review.submission.handoff.vehicle.vin}</p>
              <p className="tnum">{review.submission.handoff.rental.startAt} → {review.submission.handoff.rental.returnAt}</p>
              <p>{tr("Package hash:", "Код проверки:")} <code>{review.hash.slice(0, 12)}</code> · {tr("Attempts:", "Попыток:")} {attempts}</p>
              <Button size="sm" onClick={confirmSubmission} disabled={busy || status === "running" || status === "dry_run"}>
                <Send className="h-4 w-4" /> {busy ? tr("Working…", "Выполняем…") : props.autoDryRun ? tr("Confirm dry run (no final Submit)", "Пробный запуск (без отправки)") : tr("Confirm & submit to TARS", "Подтвердить и отправить в TARS")}
              </Button>
              {!props.autoDryRun && <p className="text-warn">{tr("This sends the reviewed application to the real TARS account. Repeats reconcile the agreement before submitting.", "Заявка уйдёт в настоящий аккаунт TARS. При повторе CRM сначала проверит, нет ли уже такого договора.")}</p>}
            </div>}
          </div>}

          <details className="text-xs text-ink-2">
            <summary className="cursor-pointer font-medium text-ink">{tr("Manual TARS fallback", "Загрузить в TARS вручную")}</summary>
            <div className="mt-3 space-y-3">
              <p>{tr("If automatic submission fails, upload the filled PDF manually in TARS.", "Если автоматическая отправка не сработала, загрузите заполненный PDF в TARS вручную.")}</p>
              {manualLinks()}
              <div className="border-t border-line-soft pt-3"><Label htmlFor="tars-document">{tr("TARS document number (after manual submit)", "Номер из TARS (после ручной загрузки)")}</Label><div className="flex flex-col gap-2 sm:flex-row"><Input id="tars-document" value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} placeholder={tr("e.g. 56235-3382", "например 56235-3382")} /><Button size="sm" onClick={confirmUpload} disabled={busy || !signatureConfirmed || !documentNumber.trim()}><UploadCloud className="h-4 w-4" /> {busy ? tr("Recording…", "Сохраняем…") : tr("Record confirmed upload", "Записать загрузку")}</Button></div></div>
            </div>
          </details>
        </>
      ) : <p className="text-xs text-ink-3">{tr("A sales manager can prepare and confirm the TARS handoff.", "Передачу в TARS готовит и подтверждает менеджер.")}</p>}
      {status === "running" && <p className="text-xs text-ink-2">{tr(`Submission attempt ${attempts} is running. Do not open a duplicate TARS application.`, `Идёт попытка отправки № ${attempts}. Не создавайте вторую заявку в TARS.`)}</p>}
      {notice && <p role="status" className="whitespace-pre-wrap rounded-field bg-success-soft p-3 text-xs text-success">{notice}</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}

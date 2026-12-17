"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label } from "@/components/ui";
import { applyRecognizedCustomerData, recognizeCustomerDocument } from "@/modules/documents/customer-document-actions";
import { applyRecognizedVehicleData } from "@/modules/documents/vehicle-document-actions";
import type { RecognizedCustomerData, RecognizedVehicleData } from "@/modules/documents/recognition";
import { useTr } from "@/platform/i18n/client";
import { localizeKnown } from "@/components/crm/known-messages";

type RecognitionData = Omit<RecognizedCustomerData, "_verification"> & RecognizedVehicleData;
const CUSTOMER_FIELDS: Array<{ key: keyof RecognitionData; label: string; ru: string; type?: string }> = [
  { key: "name", label: "Full name", ru: "Полное имя" },
  { key: "phone", label: "Phone", ru: "Телефон" },
  { key: "email", label: "Email", ru: "Email", type: "email" },
  { key: "dateOfBirth", label: "Date of birth", ru: "Дата рождения", type: "date" },
  { key: "nationality", label: "Nationality", ru: "Гражданство" },
  { key: "address", label: "Home address", ru: "Домашний адрес" },
  { key: "emiratesId", label: "Emirates ID", ru: "Emirates ID" },
  { key: "emiratesIdIssue", label: "Emirates ID issue date", ru: "Emirates ID — дата выдачи", type: "date" },
  { key: "emiratesIdExpiry", label: "Emirates ID expiry", ru: "Emirates ID — срок действия", type: "date" },
  { key: "passportNumber", label: "Passport number", ru: "Номер паспорта" },
  { key: "passportIssue", label: "Passport issue date", ru: "Паспорт — дата выдачи", type: "date" },
  { key: "passportExpiry", label: "Passport expiry", ru: "Паспорт — срок действия", type: "date" },
  { key: "driverLicenseNumber", label: "Driving licence number", ru: "Номер водительских прав" },
  { key: "driverLicenseIssue", label: "Licence issue date", ru: "Права — дата выдачи", type: "date" },
  { key: "driverLicenseExpiry", label: "Licence expiry", ru: "Права — срок действия", type: "date" },
];
const VEHICLE_FIELDS: Array<{ key: keyof RecognitionData; label: string; ru: string; type?: string }> = [
  { key: "vin", label: "VIN / chassis number", ru: "VIN / номер шасси" },
  { key: "plate", label: "Plate number", ru: "Госномер" },
  { key: "make", label: "Make", ru: "Марка" },
  { key: "model", label: "Model", ru: "Модель" },
  { key: "year", label: "Model year", ru: "Год выпуска" },
  { key: "colour", label: "Colour", ru: "Цвет" },
  { key: "registrationExpiry", label: "Registration expiry", ru: "Регистрация — срок действия", type: "date" },
];

/**
 * Each document type confirms only what it is the authority for. A licence never rewrites
 * the name or birth date (its transliteration often differs from the Emirates ID or
 * passport); those come from the identity document.
 */
const CUSTOMER_FIELDS_BY_CATEGORY: Record<string, Array<keyof RecognitionData>> = {
  id: ["name", "dateOfBirth", "nationality", "address", "emiratesId", "emiratesIdIssue", "emiratesIdExpiry"],
  passport: ["name", "dateOfBirth", "nationality", "passportNumber", "passportIssue", "passportExpiry"],
  license: ["driverLicenseNumber", "driverLicenseIssue", "driverLicenseExpiry"],
  international_license: ["driverLicenseNumber", "driverLicenseIssue", "driverLicenseExpiry"],
};
const CATEGORY_HINT: Record<string, { en: string; ru: string }> = {
  id: { en: "Emirates ID: name, birth date, nationality and ID details.", ru: "Emirates ID: имя, дата рождения, гражданство и данные ID." },
  passport: { en: "Passport: name, birth date, nationality and passport details.", ru: "Паспорт: имя, дата рождения, гражданство и данные паспорта." },
  license: { en: "Driving licence: licence number and dates only. The name is taken from the ID or passport.", ru: "Водительские права: только номер и даты. Имя берётся из ID или паспорта." },
  international_license: { en: "International permit: licence number and dates only. The name is taken from the ID or passport.", ru: "Международные права: только номер и даты. Имя берётся из ID или паспорта." },
};
const STATUS_RU: Record<string, string> = {
  not_requested: "не запускалось",
  queued: "в очереди",
  processing: "идёт чтение",
  review_required: "нужна проверка",
  applied: "сохранено",
  failed: "ошибка",
  manual_required: "заполните вручную",
};

const CHECK_BADGE: Record<string, { label: string; ruLabel: string; className: string; title: string; ruTitle: string }> = {
  mrz: { label: "Machine zone ✓", ruLabel: "Машиночитаемая зона ✓", className: "bg-success-soft text-success", title: "Taken from the machine-readable lines of the card; the check digit matched.", ruTitle: "Взято из машиночитаемых строк документа; контрольная цифра совпала." },
  consistent: { label: "Read twice, same", ruLabel: "Прочитано дважды, совпало", className: "bg-sunken text-ink-2", title: "Two separate readings of the photo gave the same value. Still compare it with the card.", ruTitle: "Два чтения фото дали одно значение. Всё равно сверьте с документом." },
  uncertain: { label: "Check letter by letter", ruLabel: "Сверьте по буквам", className: "bg-danger-soft text-danger", title: "The readings disagreed or a check failed. Compare every character with the card before confirming.", ruTitle: "Чтения не совпали или проверка не прошла. Перед подтверждением сверьте каждый символ с документом." },
};

export function DocumentRecognition({ tenantId, documentId, entityType, category, previewUrl, status, data, error, onUpdated }: {
  tenantId: string;
  documentId: string;
  entityType: "customer" | "vehicle";
  category?: string;
  /** Shown beside the fields so staff compare against the card, not from memory. */
  previewUrl?: string;
  status: string;
  data: RecognitionData | null;
  error: string | null;
  onUpdated: () => void;
}) {
  const router = useRouter();
  const tr = useTr();
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const checks: Record<string, string> = (data as { _verification?: Record<string, string> } | null)?._verification ?? {};
  const wanted = entityType === "customer" && category ? CUSTOMER_FIELDS_BY_CATEGORY[category] : undefined;
  const fields = entityType === "vehicle"
    ? VEHICLE_FIELDS
    : wanted ? CUSTOMER_FIELDS.filter(({ key }) => wanted.includes(key)) : CUSTOMER_FIELDS;
  const uncertainCount = fields.filter(({ key }) => checks[key] === "uncertain").length;

  async function retry() {
    setBusy(true);
    setLocalError(null);
    try {
      await recognizeCustomerDocument(tenantId, documentId);
      onUpdated();
    } catch (e) {
      setLocalError(e instanceof Error ? localizeKnown(tr, e.message) : tr("Recognition failed", "Распознавание не удалось"));
    } finally {
      setBusy(false);
    }
  }

  async function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setLocalError(null);
    const fd = new FormData(event.currentTarget);
    const reviewed = Object.fromEntries(fields.map(({ key }) => [key, String(fd.get(key) ?? "").trim()]));
    try {
      if (entityType === "vehicle") await applyRecognizedVehicleData(tenantId, documentId, reviewed);
      else await applyRecognizedCustomerData(tenantId, documentId, reviewed);
      router.refresh();
      onUpdated();
    } catch (e) {
      setLocalError(e instanceof Error ? localizeKnown(tr, e.message) : tr("Could not save the reviewed details", "Не удалось сохранить проверенные данные"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 border-t border-line pt-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-ink">{tr("Recognition", "Распознавание")}: {tr(status.replaceAll("_", " "), STATUS_RU[status] ?? status.replaceAll("_", " "))}</span>
        {["failed", "manual_required"].includes(status) && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={retry}>{tr("Try recognition again", "Распознать ещё раз")}</Button>
        )}
      </div>
      {(error || localError) && <p className="mt-1 text-xs text-danger">{localError ?? (error ? localizeKnown(tr, error) : null)}</p>}
      {status === "processing" && <p className="mt-1 text-xs text-ink-3">{tr("Reading the document…", "Читаем документ…")}</p>}
      {status === "review_required" && data && (
        <form onSubmit={apply} className="mt-3 space-y-3">
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- private document streamed by the authenticated /api/files route
            <a href={previewUrl} target="_blank" rel="noreferrer"><img src={previewUrl} alt={tr("Document being reviewed", "Проверяемый документ")} className="max-h-[28rem] w-auto max-w-full rounded-field border border-line" /></a>
          )}
          {entityType === "customer" && (
            <p className="rounded-field bg-warn-soft px-3 py-2 text-xs text-warn">
              {tr("These values go into the contract and TARS, where a wrong letter or digit is fined. Compare each one with the card above", "Эти данные попадают в договор и в TARS. Ошибка в букве или цифре — штраф. Сверьте каждое поле с фото выше")}
              {uncertainCount > 0 ? tr(` — ${uncertainCount} field${uncertainCount === 1 ? " is" : "s are"} marked for a letter-by-letter check.`, ` — полей для сверки по буквам: ${uncertainCount}.`) : "."}
            </p>
          )}
          <p className="text-xs text-ink-2">{category && CATEGORY_HINT[category] ? tr(CATEGORY_HINT[category].en, CATEGORY_HINT[category].ru) : ""} {tr("Check each field against the document. Only completed fields are saved.", "Сверьте каждое поле с документом. Сохраняются только заполненные поля.")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {fields.map(({ key, label, ru, type }) => (
              <div key={key}>
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`${documentId}-${key}`}>{tr(label, ru)}</Label>
                  {checks[key] && CHECK_BADGE[checks[key]] && (
                    <span title={tr(CHECK_BADGE[checks[key]].title, CHECK_BADGE[checks[key]].ruTitle)} className={`mb-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${CHECK_BADGE[checks[key]].className}`}>{tr(CHECK_BADGE[checks[key]].label, CHECK_BADGE[checks[key]].ruLabel)}</span>
                  )}
                </div>
                <Input id={`${documentId}-${key}`} name={key} type={type ?? "text"} defaultValue={String(data[key] ?? "")} className={checks[key] === "uncertain" ? "w-full border-danger" : "w-full"} />
              </div>
            ))}
          </div>
          {entityType === "customer" && (
            <label className="flex items-start gap-2 text-sm text-ink-2">
              <input type="checkbox" required className="mt-1" />
              <span>{tr("I compared every field with the card, character by character.", "Я сверил каждое поле с документом, символ за символом.")}</span>
            </label>
          )}
          <Button type="submit" size="sm" disabled={busy}>{busy ? tr("Saving…", "Сохраняем…") : tr(`Confirm & save to ${entityType}`, entityType === "vehicle" ? "Подтвердить и сохранить в машину" : "Подтвердить и сохранить в клиента")}</Button>
        </form>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button, Input, Label } from "@/components/ui";
import { uploadDocumentForEntity } from "@/modules/documents/actions";
import { formatDate } from "@/lib/format";
import type { RentalOdometerPhoto } from "@/modules/rental/queries";
import { useTr } from "@/platform/i18n/client";
import { serverMessage } from "@/components/rental/server-message";

export function OdometerPhotoPanel({ tenantId, rentalId, photos, canManage }: {
  tenantId: string;
  rentalId: string;
  photos: RentalOdometerPhoto[];
  canManage: boolean;
}) {
  const router = useRouter();
  const tr = useTr();
  const [file, setFile] = useState<File | null>(null);
  const [odometer, setOdometer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await uploadDocumentForEntity(tenantId, {
        entityType: "rental",
        entityId: rentalId,
        category: "odometer",
        file,
        odometer: Number(odometer),
      });
      setFile(null);
      setOdometer("");
      form.reset();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? serverMessage(tr, cause.message) : tr("Failed to upload the odometer photo", "Не удалось загрузить фото пробега"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {photos.length === 0 ? (
        <p className="text-sm text-ink-3">{tr("No odometer photos yet.", "Фото пробега пока нет.")}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((photo) => (
            <a key={photo.id} href={`/api/files/${photo.id}`} target="_blank" rel="noopener noreferrer" className="overflow-hidden rounded-field border border-line-soft bg-sunken">
              <Image src={`/api/files/${photo.id}`} alt={tr(`Odometer ${photo.odometer ?? "reading"} km`, `Пробег ${photo.odometer ?? ""} км`)} width={320} height={180} unoptimized className="h-36 w-full object-cover" />
              <div className="p-2 text-xs">
                <div className="font-semibold text-ink tnum">{photo.odometer === null ? tr("Reading not recorded", "Пробег не записан") : `${photo.odometer.toLocaleString()} ${tr("km", "км")}`}</div>
                <div className="mt-0.5 truncate text-ink-3" title={photo.filename}>{formatDate(photo.createdAt)} · {photo.filename}</div>
              </div>
            </a>
          ))}
        </div>
      )}
      {canManage && <form onSubmit={upload} className="flex flex-wrap items-end gap-2 border-t border-line-soft pt-3">
        <div><Label>{tr("Odometer reading (km)", "Пробег (км)")}</Label><Input type="number" min={0} step={1} required value={odometer} onChange={(event) => setOdometer(event.target.value)} placeholder={tr("e.g. 8115", "например 8115")} /></div>
        <div><Label>{tr("Actual odometer photo", "Фото одометра")}</Label><Input type="file" accept="image/jpeg,image/png,image/webp" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></div>
        <Button type="submit" size="sm" disabled={busy || !file || !odometer}>{busy ? tr("Uploading…", "Загружаем…") : tr("Add reading & photo", "Добавить пробег и фото")}</Button>
      </form>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}

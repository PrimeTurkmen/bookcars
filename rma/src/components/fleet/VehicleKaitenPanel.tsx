import { cardPhotoUrl } from "@/modules/fleet/website";
import { Badge } from "@/components/ui";
import { Images, FileText, CalendarClock, Building2 } from "lucide-react";
import type { VehicleAvailabilitySummary } from "@/modules/fleet/finder-queries";
import type { Lang } from "@/platform/i18n/dict";

function fmt(d: Date | null, lang: Lang) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Vehicle gallery, optional Kaiten sales details and live availability.
 * Photos may come from Kaiten or the website gallery and use public URLs.
 */
export function VehicleKaitenPanel({
  photos,
  notes,
  kaitenColumn,
  companyName,
  availability,
  lang,
}: {
  photos: { url: string; name: string }[] | null;
  notes: string | null;
  kaitenColumn: string | null;
  companyName: string | null;
  availability: VehicleAvailabilitySummary;
  lang: Lang;
}) {
  const tr = (en: string, ru: string) => (lang === "ru" ? ru : en);
  const hasPhotos = !!photos?.length;
  const hasNotes = !!notes?.trim();
  if (!hasPhotos && !hasNotes && !kaitenColumn) return null;

  return (
    <section className="mt-6 rounded-card border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-ink-2">
          {tr("Vehicle gallery", "Фото и описание")}
        </span>
        {kaitenColumn && <Badge tone="neutral">{kaitenColumn}</Badge>}
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {companyName && (
            <span className="inline-flex items-center gap-1 text-ink-3">
              <Building2 className="h-3.5 w-3.5" /> {tr("with", "у")} {companyName}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="h-3.5 w-3.5 text-ink-3" />
            {availability.busyNow ? (
              <span className="font-medium text-warn">
                {tr("Booked", "Занята")}{availability.freeFrom ? ` ${tr("until", "до")} ${fmt(availability.freeFrom, lang)}` : ""}
              </span>
            ) : (
              <span className="font-medium text-success">
                {tr("Available", "Свободна")}
                {availability.nextBookingStart
                  ? ` · ${tr("next booking", "следующая бронь")} ${fmt(availability.nextBookingStart, lang)}`
                  : ""}
              </span>
            )}
          </span>
        </div>
      </div>

      <div className="grid gap-5 p-4 lg:grid-cols-5">
        {/* Photos */}
        <div className="lg:col-span-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-3">
            <Images className="h-4 w-4" /> {tr("Photos", "Фото")}
            {hasPhotos && (
              <span className="rounded-full bg-sunken px-1.5 py-px text-[11px] tnum">
                {photos!.length}
              </span>
            )}
          </div>
          {hasPhotos ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos!.map((p) => (
                <a
                  key={p.url}
                  href={p.url}
                  target="_blank"
                  rel="noreferrer"
                  className="aspect-[4/3] overflow-hidden rounded-field bg-sunken"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={cardPhotoUrl(p) ?? p.url}
                    alt={p.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform hover:scale-105"
                  />
                </a>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-3">{tr("No vehicle photos.", "Фото машины нет.")}</p>
          )}
        </div>

        {/* Sales spec */}
        <div className="lg:col-span-2">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-3">
            <FileText className="h-4 w-4" /> {tr("Description", "Описание")}
          </div>
          {hasNotes ? (
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink-2">{notes}</p>
          ) : (
            <p className="text-sm text-ink-3">{tr("No vehicle description.", "Описания машины нет.")}</p>
          )}
        </div>
      </div>
    </section>
  );
}

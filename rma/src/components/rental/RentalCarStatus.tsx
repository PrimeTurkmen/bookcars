import { Car } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import type { FleetVehicle } from "@/modules/fleet/queries";

// Where the car is relative to this rental: with the client or not, and (from
// Pilot GPS) whether it is driving or standing. Rental status is the business
// truth; GPS is shown next to it, never instead of it.

type Tone = "success" | "warning" | "neutral" | "danger";

function withClient(status: string): { label: string; tone: Tone } {
  switch (status) {
    case "active":
      return { label: "С клиентом · Car is with the client", tone: "success" };
    case "overdue":
      return { label: "С клиентом, просрочена · With client, overdue", tone: "danger" };
    case "reserved":
      return { label: "Не выдан · Not handed over yet", tone: "warning" };
    case "returned":
    case "completed":
      return { label: "Возвращён · Car returned", tone: "neutral" };
    case "cancelled":
      return { label: "Аренда отменена · Rental cancelled", tone: "neutral" };
    default:
      return { label: status, tone: "neutral" };
  }
}

function ago(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 2) return "just now";
  if (min < 90) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export function RentalCarStatus({ rentalStatus, car }: { rentalStatus: string; car: FleetVehicle | null }) {
  const own = withClient(rentalStatus);
  const hasFix = !!car?.lastFixAt;
  const moving = hasFix && (car?.speed ?? 0) > 0;
  const idling = hasFix && !moving && !!car?.ignition;
  return (
    <Card className="h-fit p-5">
      <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">
        <Car className="h-4 w-4 text-ink-3" aria-hidden="true" /> Car status · Статус автомобиля
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={own.tone}>{own.label}</Badge>
        {!car ? null : !hasFix ? (
          <Badge tone="danger">No GPS</Badge>
        ) : moving ? (
          <Badge tone="success">Едет · Moving {Math.round(car.speed ?? 0)} km/h</Badge>
        ) : idling ? (
          <Badge tone="warning">Стоит, двигатель включён · Idling</Badge>
        ) : (
          <Badge tone="neutral">Стоит · Parked</Badge>
        )}
        {car?.gpsBlocked && <Badge tone="danger">Blocked</Badge>}
      </div>
      {car?.lastFixAt && (
        <p className="mt-2 text-xs text-ink-3 tnum">
          Last GPS fix {ago(car.lastFixAt)}
          {car.lat && car.lon ? (
            <>
              {" · "}
              <a className="text-brand-700 hover:underline" href={`https://www.google.com/maps?q=${car.lat},${car.lon}`} target="_blank" rel="noreferrer">
                map
              </a>
            </>
          ) : null}
        </p>
      )}
    </Card>
  );
}

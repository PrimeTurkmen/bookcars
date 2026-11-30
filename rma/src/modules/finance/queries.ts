import "server-only";
import { withTenant } from "@/platform/tenancy/rls";

// Per-car accounting (Artem, 2026-11-19): income = rentals (pro-rated to the
// period by days on rent) + money lines marked income; expenses = money lines
// (delivery, wash, fuel, service, accident, damage…); profit per car and total.

export interface Period {
  /** Inclusive start, Dubai date YYYY-MM-DD; null = since the beginning. */
  from: string | null;
  /** Exclusive end, Dubai date YYYY-MM-DD; null = up to now and future. */
  to: string | null;
}

export interface CarPnl {
  vehicleId: string;
  plate: string;
  car: string;
  company: string | null;
  status: string;
  rentalDays: number;
  rentalIncome: number;
  otherIncome: number;
  expenses: number;
  byCategory: Record<string, number>;
  profit: number;
}

export interface MoneyLine {
  id: string;
  vehicleId: string;
  plate: string;
  car: string;
  direction: "expense" | "income";
  category: string;
  amount: number;
  occurredOn: string;
  note: string | null;
  createdBy: string | null;
  source: string;
}

const ts = (d: string | null, fallback: string) => (d ? `${d}T00:00:00+04:00` : fallback);

export async function getFleetPnl(tenantId: string, p: Period): Promise<{ cars: CarPnl[]; totals: Omit<CarPnl, "vehicleId" | "plate" | "car" | "company" | "status"> }> {
  return withTenant(tenantId, async (client) => {
    const { rows } = await client.query(
      `WITH p AS (SELECT $2::timestamptz AS f, $3::timestamptz AS t),
       rent AS (
         SELECT r.vehicle_id,
                sum(coalesce(r.total, 0) * greatest(0, extract(epoch FROM least(x.e, p.t) - greatest(r.start_date, p.f)))
                    / nullif(extract(epoch FROM x.e - r.start_date), 0)) AS income,
                sum(greatest(0, extract(epoch FROM least(x.e, p.t, now()) - greatest(r.start_date, p.f))) / 86400) AS days
           FROM rental r CROSS JOIN p
           CROSS JOIN LATERAL (SELECT coalesce(r.actual_return_date, r.return_date) AS e) x
          WHERE r.tenant_id = $1 AND r.status IN ('active', 'overdue', 'returned', 'completed')
            AND r.start_date < p.t AND x.e > p.f
          GROUP BY r.vehicle_id),
       money AS (
         SELECT m.vehicle_id, m.direction, m.category, sum(m.amount) AS amount
           FROM vehicle_money m CROSS JOIN p
          WHERE m.tenant_id = $1 AND m.deleted_at IS NULL
            AND m.occurred_on >= (p.f AT TIME ZONE 'Asia/Dubai')::date
            AND m.occurred_on < (p.t AT TIME ZONE 'Asia/Dubai')::date
          GROUP BY 1, 2, 3)
       SELECT v.id, v.plate, v.make || ' ' || v.model || coalesce(' ' || v.year, '') AS car, v.status, co.name AS company,
              coalesce(rent.income, 0)::float8 AS rental_income, coalesce(rent.days, 0)::float8 AS rental_days,
              (SELECT coalesce(sum(amount), 0) FROM money WHERE money.vehicle_id = v.id AND direction = 'income')::float8 AS other_income,
              (SELECT coalesce(jsonb_object_agg(category, amount), '{}'::jsonb) FROM money WHERE money.vehicle_id = v.id AND direction = 'expense') AS by_cat
         FROM vehicle v
         LEFT JOIN company co ON co.id = v.company_id
         LEFT JOIN rent ON rent.vehicle_id = v.id
        WHERE v.tenant_id = $1
          AND (v.status <> 'sold' OR rent.vehicle_id IS NOT NULL OR EXISTS (SELECT 1 FROM money WHERE money.vehicle_id = v.id))
        ORDER BY v.make, v.model, v.plate`,
      [tenantId, ts(p.from, "-infinity"), ts(p.to, "infinity")]);
    const cars: CarPnl[] = rows.map((r) => {
      const byCategory: Record<string, number> = {};
      for (const [k, v] of Object.entries(r.by_cat ?? {})) byCategory[k] = Number(v);
      const expenses = Object.values(byCategory).reduce((s, x) => s + x, 0);
      const rentalIncome = Math.round(Number(r.rental_income));
      const otherIncome = Number(r.other_income);
      return {
        vehicleId: r.id, plate: r.plate, car: r.car, company: r.company, status: r.status,
        rentalDays: Math.round(Number(r.rental_days) * 10) / 10, rentalIncome, otherIncome, expenses, byCategory,
        profit: rentalIncome + otherIncome - expenses,
      };
    });
    const byCategory: Record<string, number> = {};
    for (const c of cars) for (const [k, v] of Object.entries(c.byCategory)) byCategory[k] = (byCategory[k] ?? 0) + v;
    const sum = (f: (c: CarPnl) => number) => cars.reduce((s, c) => s + f(c), 0);
    return {
      cars,
      totals: {
        rentalDays: Math.round(sum((c) => c.rentalDays)), rentalIncome: sum((c) => c.rentalIncome), otherIncome: sum((c) => c.otherIncome),
        expenses: sum((c) => c.expenses), byCategory, profit: sum((c) => c.profit),
      },
    };
  });
}

export async function getMoneyLines(tenantId: string, p: Period, vehicleId?: string, limit = 300): Promise<MoneyLine[]> {
  return withTenant(tenantId, async (client) => {
    const { rows } = await client.query(
      `SELECT m.id, m.vehicle_id, v.plate, v.make || ' ' || v.model AS car, m.direction, m.category, m.amount::float8 AS amount,
              to_char(m.occurred_on, 'YYYY-MM-DD') AS occurred_on, m.note, m.source, u.name AS created_by
         FROM vehicle_money m
         JOIN vehicle v ON v.id = m.vehicle_id
         LEFT JOIN "user" u ON u.id = m.created_by
        WHERE m.tenant_id = $1 AND m.deleted_at IS NULL
          AND ($2::date IS NULL OR m.occurred_on >= $2::date)
          AND ($3::date IS NULL OR m.occurred_on < $3::date)
          AND ($4::uuid IS NULL OR m.vehicle_id = $4::uuid)
        ORDER BY m.occurred_on DESC, m.created_at DESC
        LIMIT $5`,
      [tenantId, p.from, p.to, vehicleId ?? null, limit]);
    return rows.map((r) => ({
      id: r.id, vehicleId: r.vehicle_id, plate: r.plate, car: r.car, direction: r.direction, category: r.category,
      amount: Number(r.amount), occurredOn: r.occurred_on, note: r.note, createdBy: r.created_by, source: r.source,
    }));
  });
}

/** Cars for the "add" form: plate + model, working fleet first. */
export async function getMoneyVehicles(tenantId: string): Promise<{ id: string; label: string }[]> {
  return withTenant(tenantId, async (client) => {
    const { rows } = await client.query(
      `SELECT id, plate || ' — ' || make || ' ' || model || coalesce(' ' || year, '') AS label
         FROM vehicle WHERE tenant_id = $1 ORDER BY (status = 'sold'), make, model, plate`, [tenantId]);
    return rows as { id: string; label: string }[];
  });
}

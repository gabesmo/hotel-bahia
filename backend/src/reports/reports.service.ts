import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ReservationStatus } from '../common/enums.js';

/** Estados que cuentan como habitación ocupada y como ingreso por hospedaje. */
const OCCUPYING = [ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN, ReservationStatus.COMPLETED];
const HOTEL_TZ = 'America/Bogota';

export interface OccupancyDay {
  date: string;
  occupied: number;
  rooms: number;
  /** 0–100, con un decimal. */
  rate: number;
}

export interface OccupancyReport {
  month: string;
  rooms: number;
  days: OccupancyDay[];
  averageRate: number;
}

export interface RevenueMonth {
  month: string;
  lodging: number;
  cancellationFees: number;
  charges: number;
  total: number;
}

export interface RevenueReport {
  year: number;
  months: RevenueMonth[];
  total: number;
}

export interface StatusReport {
  month: string;
  total: number;
  byStatus: { status: ReservationStatus; count: number }[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * RF-07: indicadores del panel administrativo, calculados en PostgreSQL con una sola consulta
 * cada uno (sin traer reservas a memoria).
 */
@Injectable()
export class ReportsService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Ocupación de cada noche del mes: habitaciones con una reserva confirmada, en curso o
   * finalizada que cubre esa noche, sobre el total de habitaciones.
   */
  async occupancy(month: string): Promise<OccupancyReport> {
    const first = `${month}-01`;
    const rows: { date: string; occupied: number; rooms: number }[] = await this.dataSource.query(
      `SELECT to_char(d, 'YYYY-MM-DD') AS date,
              (SELECT COUNT(DISTINCT x.room_id) FROM reservations x
                WHERE x.status = ANY($2) AND x.check_in <= d::date AND x.check_out > d::date)::int AS occupied,
              (SELECT COUNT(*) FROM rooms)::int AS rooms
         FROM generate_series($1::date, ($1::date + interval '1 month' - interval '1 day'), interval '1 day') AS d
        ORDER BY d`,
      [first, OCCUPYING],
    );
    // generate_series siempre devuelve todos los días del mes (28 a 31 filas).
    const rooms = rows[0].rooms;
    const days = rows.map((r) => ({ ...r, rate: rooms > 0 ? round1((r.occupied / rooms) * 100) : 0 }));
    const averageRate = round1(days.reduce((s, d) => s + d.rate, 0) / days.length);
    return { month, rooms, days, averageRate };
  }

  /**
   * Ingresos por mes del año: hospedaje de reservas confirmadas, en curso o finalizadas (por mes de
   * llegada), penalidades de cancelación (por mes de cancelación) y consumos (por mes del consumo).
   * Las fechas con hora se llevan a la hora de Colombia antes de agrupar.
   */
  async revenue(year: number): Promise<RevenueReport> {
    const rows: { month: string; lodging: string; fees: string; charges: string }[] = await this.dataSource.query(
      `WITH months AS (
         SELECT to_char(m, 'YYYY-MM') AS month
           FROM generate_series(make_date($1, 1, 1), make_date($1, 12, 1), interval '1 month') AS m
       ),
       lodging AS (
         SELECT to_char(check_in, 'YYYY-MM') AS month, SUM(total_amount) AS amount
           FROM reservations WHERE status = ANY($2) AND extract(year FROM check_in) = $1 GROUP BY 1
       ),
       fees AS (
         SELECT to_char(cancelled_at AT TIME ZONE $3, 'YYYY-MM') AS month, SUM(cancellation_fee) AS amount
           FROM reservations
          WHERE status = 'CANCELLED' AND extract(year FROM cancelled_at AT TIME ZONE $3) = $1 GROUP BY 1
       ),
       charges AS (
         SELECT to_char(created_at AT TIME ZONE $3, 'YYYY-MM') AS month, SUM(amount) AS amount
           FROM reservation_charges WHERE extract(year FROM created_at AT TIME ZONE $3) = $1 GROUP BY 1
       )
       SELECT m.month, COALESCE(l.amount, 0) AS lodging, COALESCE(f.amount, 0) AS fees, COALESCE(c.amount, 0) AS charges
         FROM months m
         LEFT JOIN lodging l ON l.month = m.month
         LEFT JOIN fees f ON f.month = m.month
         LEFT JOIN charges c ON c.month = m.month
        ORDER BY m.month`,
      [year, OCCUPYING, HOTEL_TZ],
    );
    // SUM devuelve bigint, que `pg` entrega como texto; los montos caben de sobra en un number.
    const months = rows.map((r) => {
      const lodging = Number(r.lodging);
      const cancellationFees = Number(r.fees);
      const charges = Number(r.charges);
      return { month: r.month, lodging, cancellationFees, charges, total: lodging + cancellationFees + charges };
    });
    return { year, months, total: months.reduce((s, m) => s + m.total, 0) };
  }

  /** Reservas por estado entre las que llegan en el mes. */
  async byStatus(month: string): Promise<StatusReport> {
    const rows: { status: ReservationStatus; count: number }[] = await this.dataSource.query(
      `SELECT status, COUNT(*)::int AS count FROM reservations
        WHERE check_in >= $1::date AND check_in < ($1::date + interval '1 month')
        GROUP BY status`,
      [`${month}-01`],
    );
    const counts = new Map(rows.map((r) => [r.status, r.count]));
    const byStatus = Object.values(ReservationStatus).map((status) => ({ status, count: counts.get(status) ?? 0 }));
    return { month, total: byStatus.reduce((s, r) => s + r.count, 0), byStatus };
  }
}

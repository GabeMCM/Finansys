import { CivilDate } from "@finance/money";

export interface ClockPort {
  now(): Date;
  nowMs(): number;
  today(timeZone?: string): CivilDate;
}

export class SystemClock implements ClockPort {
  now(): Date {
    return new Date();
  }

  nowMs(): number {
    return Date.now();
  }

  today(timeZone = "America/Sao_Paulo"): CivilDate {
    return CivilDate.today(timeZone);
  }
}

export class FixedClock implements ClockPort {
  private currentMs: number;

  constructor(isoOrDate: string | Date) {
    const parsed = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Data inválida para FixedClock: ${String(isoOrDate)}`);
    }
    this.currentMs = parsed.getTime();
  }

  now(): Date {
    return new Date(this.currentMs);
  }

  nowMs(): number {
    return this.currentMs;
  }

  today(timeZone = "America/Sao_Paulo"): CivilDate {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return CivilDate.parse(formatter.format(new Date(this.currentMs)));
  }

  advanceMs(ms: number): void {
    this.currentMs += ms;
  }
}

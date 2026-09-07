import { differenceInCalendarDays, differenceInCalendarMonths } from 'date-fns';

export interface ClubAge {
  months: number;
  days: number;
}

/** "Investing Together: 14 months" on the Home screen. */
export function computeClubAge(startDate: Date, asOf: Date = new Date()): ClubAge {
  return {
    months: Math.max(0, differenceInCalendarMonths(asOf, startDate)),
    days: Math.max(0, differenceInCalendarDays(asOf, startDate)),
  };
}

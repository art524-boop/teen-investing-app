/** In another year, and half a year away or more: the day and month alone don't say which year is meant.
 *  "3 Jan" in late December needs no year. */
export const farOff = (d: Date, now = new Date()) => d.getFullYear() !== now.getFullYear() && Math.abs(d.getTime() - now.getTime()) > 180 * 864e5

/** Half a year away or more, the day and month alone don't say which year. */
export const farOff = (d: Date) => Math.abs(d.getTime() - Date.now()) > 180 * 864e5

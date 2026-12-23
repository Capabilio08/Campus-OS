/** The college runs on India time, whatever the server clock says. */
const ist = (o: Intl.DateTimeFormatOptions, loc: string) => new Intl.DateTimeFormat(loc, { timeZone: "Asia/Kolkata", ...o }).format(new Date());
export const istToday = () => ist({ year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA");
export const istNow = () => ist({ hour: "2-digit", minute: "2-digit", hour12: false }, "en-GB");
export const isoWeekday = (iso: string) => ((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

// Works out which creator accounts a chatter covers for the shift they're clocking in to,
// using the website's Schedule (tables schedule_chatters, schedule_shifts, schedule_slots, creator_accounts).
const TZ = "Asia/Manila";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Manila weekday (0 = Monday) and hour+minutes as a fraction, for a moment in time. */
export function manilaClock(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return { day: WEEKDAYS.indexOf(parts.weekday), hour: Number(parts.hour) + Number(parts.minute) / 60 };
}

/** Start hour (0–23) of a shift named like "10PM - 6AM PH (2PM - 10PM UK)", or null if it can't be read. */
export function shiftStartHour(name) {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(name || "");
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return h + (m[2] ? Number(m[2]) / 60 : 0);
}

/**
 * The schedule day a clock-in belongs to. Normally today (Manila). But if the clock-in is long
 * before today's shift start, it's the tail of yesterday's shift: e.g. 1AM on Tuesday for the
 * 10PM - 6AM shift belongs to Monday's schedule. Clocking in a little early (up to 6h) counts as today.
 */
export function scheduleDay(date, shiftName) {
  const { day, hour } = manilaClock(date);
  const start = shiftStartHour(shiftName);
  if (start == null) return day;
  return hour - start < -6 ? (day + 6) % 7 : day;
}

/** { shift, day, accounts[] } for this site user's clock-in, or null if they aren't on the schedule. */
export async function accountsForClockIn(db, userId, at) {
  const { rows } = await db.query(
    `SELECT s.name FROM schedule_chatters c JOIN schedule_shifts s ON s.id = c.shift_id WHERE c.user_id = $1`,
    [userId],
  );
  if (!rows[0]) return null;
  const shift = rows[0].name;
  const day = scheduleDay(at, shift);
  const { rows: accs } = await db.query(
    `SELECT a.name FROM schedule_slots sl JOIN creator_accounts a ON a.id = sl.account_id
     WHERE sl.user_id = $1 AND sl.day = $2 AND a.active
     ORDER BY lower(a.name)`,
    [userId, day],
  );
  return { shift, day: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][day], accounts: accs.map((a) => a.name) };
}

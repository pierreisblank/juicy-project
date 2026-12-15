import "server-only";
import { query } from "./db";
import { TZ } from "./attendance";

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** Chip colours an admin can pick for a creator account. No orange. */
export const COLORS = ["red", "pink", "purple", "blue", "sky", "teal", "green", "lime", "yellow", "gray"] as const;
export type Color = (typeof COLORS)[number];

export type ShiftRow = { id: number; name: string; sort: number };
export type Account = { id: number; name: string; color: Color; active: boolean };
export type Chatter = { user_id: number; name: string; username: string; shift_id: number; note: string | null };

export type Schedule = {
  shifts: ShiftRow[];
  accounts: Account[];
  chatters: Chatter[];
  /** slots.get(userId)[day] = account ids that chatter covers that day */
  slots: Map<number, number[][]>;
};

/** Today's weekday in Manila, 0 = Monday. */
export function manilaWeekday() {
  const d = new Date().toLocaleDateString("en-US", { timeZone: TZ, weekday: "short" });
  return Math.max(0, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(d));
}

export async function loadSchedule(): Promise<Schedule> {
  const [shifts, accounts, chatters, rows] = await Promise.all([
    query<ShiftRow>(`SELECT id, name, sort FROM schedule_shifts ORDER BY sort, id`),
    query<Account>(`SELECT id, name, color, active FROM creator_accounts ORDER BY lower(name)`),
    query<Chatter>(
      `SELECT c.user_id, u.name, u.username, c.shift_id, c.note
       FROM schedule_chatters c JOIN users u ON u.id = c.user_id
       ORDER BY lower(u.name)`,
    ),
    query<{ user_id: number; day: number; account_id: number }>(`SELECT user_id, day, account_id FROM schedule_slots`),
  ]);
  const slots = new Map<number, number[][]>();
  for (const c of chatters) slots.set(c.user_id, DAYS.map(() => []));
  const order = new Map(accounts.map((a, i) => [a.id, i]));
  for (const r of rows) slots.get(r.user_id)?.[r.day].push(r.account_id);
  for (const week of slots.values()) for (const day of week) day.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  return { shifts, accounts, chatters, slots };
}

export const week = (s: Schedule, userId: number) => s.slots.get(userId) ?? DAYS.map(() => []);

/**
 * Who covers a chatter's accounts on their day off: the other chatters in the same shift who have
 * those accounts that day. Accounts nobody has are listed as uncovered.
 */
export function coverage(s: Schedule, c: Chatter, day: number) {
  // Their usual accounts: ones they have on at least half their working days (not one-off cover days).
  const w = week(s, c.user_id);
  const working = w.filter((d) => d.length > 0).length;
  const count = new Map<number, number>();
  for (const id of w.flat()) count.set(id, (count.get(id) ?? 0) + 1);
  const usual = new Set([...count].filter(([, n]) => n * 2 >= working).map(([id]) => id));
  const by = new Map<number, number[]>();
  const uncovered: number[] = [];
  for (const acc of s.accounts.filter((a) => usual.has(a.id)).map((a) => a.id)) {
    const who = s.chatters.filter((o) => o.user_id !== c.user_id && o.shift_id === c.shift_id && week(s, o.user_id)[day].includes(acc));
    if (who.length === 0) uncovered.push(acc);
    for (const o of who) by.set(o.user_id, [...(by.get(o.user_id) ?? []), acc]);
  }
  return {
    covers: [...by.entries()].map(([uid, accs]) => ({ name: s.chatters.find((o) => o.user_id === uid)!.name, accounts: accs })),
    uncovered,
  };
}

/** Filter from the ?f= query: "shift:3", "account:7" or "chatter:12". */
export type Filter = { kind: "all" } | { kind: "shift" | "account" | "chatter"; id: number };
export function readFilter(f?: string): Filter {
  const m = /^(shift|account|chatter):(\d+)$/.exec(f ?? "");
  return m ? { kind: m[1] as "shift" | "account" | "chatter", id: Number(m[2]) } : { kind: "all" };
}

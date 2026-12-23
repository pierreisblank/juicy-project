// How the clock-in / clock-out messages look in Discord.
import { EmbedBuilder } from "discord.js";

const GREEN = 0x23a55a;
const RED = 0xfe0000; // Juicy red
const TZ = "Asia/Manila";
const PLATFORMS = { of: "OnlyFans", onlyfans: "OnlyFans", fanvue: "Fanvue", fansly: "Fansly" };

const time = (d) => new Date(d).toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const day = (d) => new Date(d).toLocaleDateString("en-PH", { timeZone: TZ, weekday: "long", month: "short", day: "numeric" });
export const duration = (ms) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
};

/** "Dazed (OF)" -> { platform: "OnlyFans", name: "Dazed" }. Accounts without a (platform) go under "Accounts". */
export function groupAccounts(names) {
  const groups = new Map();
  for (const full of names) {
    const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(full);
    const platform = m ? PLATFORMS[m[2].trim().toLowerCase()] ?? m[2].trim() : "Accounts";
    const name = m ? m[1] : full;
    groups.set(platform, [...(groups.get(platform) ?? []), name]);
  }
  // OnlyFans first, then the rest A–Z.
  return [...groups.entries()].sort(([a], [b]) => (a === "OnlyFans" ? -1 : b === "OnlyFans" ? 1 : a.localeCompare(b)));
}

/** "6AM - 2PM PH (10PM - 6AM UK)" -> "6AM – 2PM PH\n10PM – 6AM UK" */
const shiftText = (s) => s.replace(/\s*-\s*/g, " – ").replace(/\s*\(([^)]+)\)\s*$/, "\n$1");

function base(user, name, color, title) {
  const e = new EmbedBuilder().setColor(color).setTitle(title);
  const avatar = user?.displayAvatarURL?.({ size: 128 });
  e.setAuthor({ name, ...(avatar ? { iconURL: avatar } : {}) });
  return e;
}

/** plan = { shift, day, accounts[] } from the Schedule, or null if they aren't on it. */
export function clockInEmbed({ user, name, at, plan }) {
  const e = base(user, name, GREEN, "Clocked in")
    .setDescription(`**${time(at)}** · ${day(at)}`)
    .setFooter({ text: "Philippine time · /clockout when you're done" });
  if (!plan) return e;
  e.addFields({ name: `Shift · ${plan.day}`, value: shiftText(plan.shift), inline: false });
  if (plan.accounts.length === 0) {
    e.addFields({ name: `Accounts · ${plan.day}`, value: "Nothing on the schedule today", inline: false });
  } else {
    for (const [platform, accs] of groupAccounts(plan.accounts)) {
      e.addFields({ name: platform, value: accs.join("\n"), inline: true });
    }
  }
  return e;
}

export function clockOutEmbed({ user, name, clockIn, clockOut }) {
  return base(user, name, RED, "Clocked out")
    .setDescription(`**${time(clockOut)}** · ${day(clockOut)}`)
    .addFields(
      { name: "In", value: time(clockIn), inline: true },
      { name: "Out", value: time(clockOut), inline: true },
      { name: "Worked", value: duration(new Date(clockOut) - new Date(clockIn)), inline: true },
    )
    .setFooter({ text: "Philippine time · nice work!" });
}

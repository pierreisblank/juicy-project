// Juicy Management clock-in bot.
// Chatters type /clockin and /clockout in Discord; each shift is saved to the
// website's Postgres (table "attendance") and shows on the Chatter Attendance page.
//
// Settings (environment variables):
//   DISCORD_TOKEN   – the bot token from the Discord Developer Portal (required)
//   DATABASE_URL    – the website's Postgres connection string (required)
//   CHANNEL_IDS     – optional, comma-separated channel IDs where the commands are allowed
//   CHATTER_ROLE_ID – optional, only members with this role can clock in/out
import { Client, Events, GatewayIntentBits, MessageFlags, SlashCommandBuilder, EmbedBuilder } from "discord.js";
import pg from "pg";
import { accountsForClockIn } from "./schedule.js";

const TZ = "Asia/Manila";
const RED = 0xfe0000;
const { DISCORD_TOKEN, DATABASE_URL } = process.env;
const CHANNEL_IDS = (process.env.CHANNEL_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
const CHATTER_ROLE_ID = (process.env.CHATTER_ROLE_ID || "").trim();

if (!DISCORD_TOKEN || !DATABASE_URL) {
  console.error(`Missing ${!DISCORD_TOKEN ? "DISCORD_TOKEN" : "DATABASE_URL"}. Add it in the bot's Railway variables, then it will start.`);
  // Stay up quietly instead of crash-looping until the setting is added (Railway redeploys on variable change).
  setInterval(() => {}, 1 << 30);
} else {
  start();
}

function start() {
  const ssl = /localhost|127\.0\.0\.1|\.railway\.internal/.test(DATABASE_URL) ? false : { rejectUnauthorized: false };
  const db = new pg.Pool({ connectionString: DATABASE_URL, ssl, max: 4 });

  const commands = [
    new SlashCommandBuilder().setName("clockin").setDescription("Start your shift").setDMPermission(false),
    new SlashCommandBuilder().setName("clockout").setDescription("End your shift").setDMPermission(false),
  ].map((c) => c.toJSON());

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  const time = (d) => new Date(d).toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  const dateTime = (d) =>
    new Date(d).toLocaleString("en-PH", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const duration = (ms) => {
    const m = Math.max(0, Math.floor(ms / 60000));
    const h = Math.floor(m / 60);
    return h ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
  };

  async function heartbeat() {
    try {
      await db.query(`UPDATE tools SET last_seen_at = now() WHERE slug = 'clock-bot'`);
    } catch (e) {
      console.error("Heartbeat failed:", e.message);
    }
  }

  // Also post each clock-in/out to the bot's feed on the Tools page.
  async function feed(level, title, body = "") {
    try {
      await db.query(
        `INSERT INTO bot_reports (tool_id, level, title, body) SELECT id, $1, $2, $3 FROM tools WHERE slug = 'clock-bot'`,
        [level, title, body],
      );
    } catch (e) {
      console.error("Feed post failed:", e.message);
    }
  }

  // Registering per server makes the commands appear right away (global commands can take a while).
  async function register(guild) {
    try {
      await guild.commands.set(commands);
      console.log(`Commands ready in "${guild.name}"`);
    } catch (e) {
      console.error(`Could not add commands in "${guild.name}":`, e.message);
    }
  }

  client.once(Events.ClientReady, async (c) => {
    console.log(`Logged in as ${c.user.tag}`);
    for (const g of c.guilds.cache.values()) await register(g);
    // Say in the logs what each CHANNEL_IDS entry turned out to be, so a wrong ID is easy to spot.
    for (const cid of CHANNEL_IDS) {
      if (c.guilds.cache.has(cid)) {
        console.log(`CHANNEL_IDS ${cid} is the server "${c.guilds.cache.get(cid).name}", not a channel: commands work in every channel there`);
        continue;
      }
      const ch = await c.channels.fetch(cid).catch(() => null);
      console.log(ch ? `Clock-in limited to #${ch.name} in "${ch.guild?.name}" (${cid})` : `CHANNEL_IDS ${cid}: no channel or server with that ID that the bot can see`);
    }
    await heartbeat();
    setInterval(heartbeat, 60_000);
  });
  client.on(Events.GuildCreate, register);

  client.on(Events.InteractionCreate, async (i) => {
    if (!i.isChatInputCommand() || !["clockin", "clockout"].includes(i.commandName)) return;
    const fail = (msg) => i.reply({ content: msg, flags: MessageFlags.Ephemeral });

    // A server ID in CHANNEL_IDS allows the whole server; a channel ID allows just that channel.
    if (CHANNEL_IDS.length && !CHANNEL_IDS.includes(i.channelId) && !CHANNEL_IDS.includes(i.guildId)) {
      return fail(`Please use this in ${CHANNEL_IDS.map((id) => `<#${id}>`).join(" or ")}.`);
    }
    if (CHATTER_ROLE_ID && !i.member?.roles?.cache?.has(CHATTER_ROLE_ID)) {
      return fail("Only chatters can clock in and out.");
    }

    const id = i.user.id;
    let name = i.member?.displayName || i.user.globalName || i.user.username;

    try {
      // Only chatters whose Discord ID is saved on their Juicy Management account can use the bot.
      const { rows: members } = await db.query(`SELECT id, name FROM users WHERE discord_id = $1`, [id]);
      if (members[0]) {
        name = members[0].name;
      } else if (i.commandName === "clockin") {
        return fail(
          `You're not registered yet. Ask an admin to add your Discord ID (\`${id}\`) to your Juicy Management account, then try again.`,
        );
      }
      // (/clockout still works for an unregistered person who has an open shift, so nobody gets stuck on the clock.)

      if (i.commandName === "clockin") {
        try {
          const { rows } = await db.query(
            `INSERT INTO attendance (discord_id, discord_name, guild_id) VALUES ($1, $2, $3) RETURNING clock_in`,
            [id, name, i.guildId],
          );
          const embed = new EmbedBuilder()
            .setColor(RED)
            .setDescription(`🟢 **${name}** clocked in at **${time(rows[0].clock_in)}**`)
            .setFooter({ text: "Philippine time · use /clockout when you're done" });
          // Show the accounts they cover this shift, from the website's Schedule.
          let plan = null;
          try {
            plan = await accountsForClockIn(db, members[0].id, new Date(rows[0].clock_in));
          } catch (e) {
            console.error("Schedule lookup failed:", e.message);
          }
          if (plan) {
            embed.addFields(
              {
                name: `Accounts today (${plan.day})`,
                value: plan.accounts.length ? plan.accounts.map((a) => `• ${a}`).join("\n") : "None on the schedule (day off?)",
                inline: true,
              },
              { name: "Shift", value: plan.shift, inline: true },
            );
          }
          const accText = plan?.accounts.length ? ` · ${plan.accounts.join(", ")}` : "";
          feed("success", `${name} clocked in`, `at ${time(rows[0].clock_in)} (PH time)${accText}`);
          return i.reply({ embeds: [embed] });
        } catch (e) {
          if (e.code !== "23505") throw e; // 23505 = already has an open shift
          const { rows } = await db.query(`SELECT clock_in FROM attendance WHERE discord_id = $1 AND clock_out IS NULL`, [id]);
          return fail(`You're already clocked in since ${dateTime(rows[0]?.clock_in ?? new Date())}. Use /clockout to end that shift first.`);
        }
      }

      // clockout
      const { rows } = await db.query(
        `UPDATE attendance SET clock_out = now(), closed_by = 'self', discord_name = $2
         WHERE discord_id = $1 AND clock_out IS NULL
         RETURNING clock_in, clock_out`,
        [id, name],
      );
      if (!rows[0]) return fail("You're not clocked in. Use /clockin to start a shift.");
      const { clock_in, clock_out } = rows[0];
      const embed = new EmbedBuilder()
        .setColor(RED)
        .setDescription(`🔴 **${name}** clocked out at **${time(clock_out)}**`)
        .addFields(
          { name: "Clocked in", value: dateTime(clock_in), inline: true },
          { name: "Shift length", value: duration(new Date(clock_out) - new Date(clock_in)), inline: true },
        )
        .setFooter({ text: "Philippine time" });
      feed("info", `${name} clocked out`, `at ${time(clock_out)} (PH time) · shift ${duration(new Date(clock_out) - new Date(clock_in))}`);
      return i.reply({ embeds: [embed] });
    } catch (e) {
      console.error(`/${i.commandName} failed for ${name}:`, e);
      if (!i.replied) await fail("Something went wrong saving that. Please try again in a minute.").catch(() => {});
    }
  });

  client.login(DISCORD_TOKEN);

  const stop = async () => {
    await client.destroy().catch(() => {});
    await db.end().catch(() => {});
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

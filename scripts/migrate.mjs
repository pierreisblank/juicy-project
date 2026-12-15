// Creates/updates the database tables and the first admin account.
// Runs automatically before the website starts (see "start" in package.json).
import pg from "pg";
import bcrypt from "bcryptjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const ssl = /localhost|127\.0\.0\.1|\.railway\.internal/.test(url) ? false : { rejectUnauthorized: false };
const client = new pg.Client({ connectionString: url, ssl });

const migrations = [
  {
    id: "001_init",
    sql: `
      CREATE TABLE users (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE tools (
        id SERIAL PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT '🤖',
        kind TEXT NOT NULL DEFAULT 'bot' CHECK (kind IN ('bot','payroll','link')),
        url TEXT,
        members_only BOOLEAN NOT NULL DEFAULT true,
        api_key_hash TEXT,
        last_seen_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE tool_access (
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tool_id INT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
        PRIMARY KEY (user_id, tool_id)
      );

      CREATE TABLE bot_reports (
        id BIGSERIAL PRIMARY KEY,
        tool_id INT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
        level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info','success','warning','error')),
        title TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX bot_reports_tool_created ON bot_reports(tool_id, created_at DESC);

      CREATE TABLE employees (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        position TEXT NOT NULL DEFAULT '',
        pay_type TEXT NOT NULL DEFAULT 'monthly' CHECK (pay_type IN ('monthly','daily','hourly')),
        rate NUMERIC(12,2) NOT NULL DEFAULT 0,
        active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE deductions (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'percent' CHECK (kind IN ('percent','fixed')),
        value NUMERIC(12,4) NOT NULL DEFAULT 0,
        cap NUMERIC(12,2),
        active BOOLEAN NOT NULL DEFAULT true
      );

      CREATE TABLE payroll_runs (
        id SERIAL PRIMARY KEY,
        period_start DATE NOT NULL,
        period_end DATE NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_by INT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE payslips (
        id SERIAL PRIMARY KEY,
        run_id INT NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
        employee_id INT REFERENCES employees(id) ON DELETE SET NULL,
        employee_name TEXT NOT NULL,
        units NUMERIC(12,2) NOT NULL DEFAULT 0,
        gross NUMERIC(12,2) NOT NULL,
        additions NUMERIC(12,2) NOT NULL DEFAULT 0,
        deductions JSONB NOT NULL DEFAULT '[]',
        total_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
        net NUMERIC(12,2) NOT NULL
      );

      INSERT INTO tools (slug, name, description, icon, kind, members_only)
      VALUES ('payroll', 'Payroll Maker', 'Create payslips and payroll runs with configurable deductions.', '💵', 'payroll', true);
    `,
  },
  {
    id: "002_username",
    sql: `ALTER TABLE users RENAME COLUMN email TO username;`,
  },
  {
    id: "003_attendance",
    sql: `
      -- Discord accounts of chatters, so a member can see their own attendance.
      ALTER TABLE users ADD COLUMN discord_id TEXT UNIQUE;

      -- One row per shift. clock_out is empty while the chatter is still on the clock.
      CREATE TABLE attendance (
        id BIGSERIAL PRIMARY KEY,
        discord_id TEXT NOT NULL,
        discord_name TEXT NOT NULL,
        guild_id TEXT,
        clock_in TIMESTAMPTZ NOT NULL DEFAULT now(),
        clock_out TIMESTAMPTZ,
        closed_by TEXT CHECK (closed_by IN ('self','admin')),
        CHECK (clock_out IS NULL OR clock_out >= clock_in)
      );
      CREATE INDEX attendance_clock_in ON attendance(clock_in DESC);
      CREATE INDEX attendance_discord ON attendance(discord_id, clock_in DESC);
      -- A chatter can only have one open shift at a time.
      CREATE UNIQUE INDEX attendance_one_open ON attendance(discord_id) WHERE clock_out IS NULL;

      -- The clock-in bot shows up on the Tools page with an Online/Offline status.
      INSERT INTO tools (slug, name, description, icon, kind, members_only)
      VALUES ('clock-bot', 'Clock-in Bot', 'Chatters type /clockin and /clockout in Discord. Logs are on the Chatter Attendance page.', '⏰', 'bot', true)
      ON CONFLICT (slug) DO NOTHING;
    `,
  },
  {
    id: "004_chatter_role",
    sql: `
      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
      ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','member','chatter'));
    `,
  },
  {
    id: "005_schedule",
    sql: `
      -- Weekly chatter schedule. Shifts like "8AM - 4PM PH".
      CREATE TABLE schedule_shifts (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        sort INT NOT NULL DEFAULT 0
      );
      -- Creator accounts the chatters cover, e.g. "britishleon (paid)".
      CREATE TABLE creator_accounts (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        color TEXT NOT NULL DEFAULT 'red',
        active BOOLEAN NOT NULL DEFAULT true
      );
      -- Which shift each chatter works. One shift per chatter.
      CREATE TABLE schedule_chatters (
        user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        shift_id INT NOT NULL REFERENCES schedule_shifts(id) ON DELETE CASCADE,
        note TEXT
      );
      -- The accounts a chatter covers on each weekday (0 = Monday ... 6 = Sunday). No rows on a day = day off.
      CREATE TABLE schedule_slots (
        user_id INT NOT NULL REFERENCES schedule_chatters(user_id) ON DELETE CASCADE,
        day SMALLINT NOT NULL CHECK (day BETWEEN 0 AND 6),
        account_id INT NOT NULL REFERENCES creator_accounts(id) ON DELETE CASCADE,
        PRIMARY KEY (user_id, day, account_id)
      );
    `,
  },
];

async function main() {
  await client.connect();
  await client.query(`CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, ran_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const { rows } = await client.query(`SELECT id FROM _migrations`);
  const done = new Set(rows.map((r) => r.id));
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    console.log(`Running migration ${m.id}`);
    await client.query("BEGIN");
    try {
      await client.query(m.sql);
      await client.query(`INSERT INTO _migrations (id) VALUES ($1)`, [m.id]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
  }

  // Make sure the configured admin account exists (created once; change its password later from the Admin page).
  const username = (process.env.ADMIN_USERNAME || process.env.ADMIN_EMAIL)?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (username && password) {
    const hash = await bcrypt.hash(password, 12);
    const res = await client.query(
      `INSERT INTO users (username, name, password_hash, role) VALUES ($1, $2, $3, 'admin') ON CONFLICT (username) DO NOTHING`,
      [username, process.env.ADMIN_NAME || "Admin", hash],
    );
    if (res.rowCount) console.log(`Created admin account ${username}`);
  } else {
    const admins = await client.query(`SELECT 1 FROM users WHERE role = 'admin' LIMIT 1`);
    if (admins.rowCount === 0) console.warn("No admin exists yet. Set ADMIN_USERNAME and ADMIN_PASSWORD to create one.");
  }

  // Optionally remove an old starter account, e.g. ADMIN_REMOVE=admin@juicy.local
  const remove = process.env.ADMIN_REMOVE?.trim().toLowerCase();
  if (remove && remove !== username) {
    const del = await client.query(`DELETE FROM users WHERE username = $1`, [remove]);
    if (del.rowCount) console.log(`Removed account ${remove}`);
  }
  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

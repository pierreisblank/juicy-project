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
  {
    // The team roster Blank sent on 2026-12-23. Adds what's missing and sets these chatters' weeks;
    // other shifts, accounts and chatters are left alone. Chatters are matched by username or name.
    id: "006_roster_2026_12",
    sql: `
      CREATE TEMP TABLE r_shift (k TEXT, name TEXT, sort INT) ON COMMIT DROP;
      INSERT INTO r_shift VALUES
        ('a', '2PM - 10PM PH (6AM - 2PM UK)', 1),
        ('b', '10PM - 6AM PH (2PM - 10PM UK)', 2),
        ('c', '6AM - 2PM PH (10PM - 6AM UK)', 3);
      INSERT INTO schedule_shifts (name, sort)
        SELECT name, sort FROM r_shift r WHERE NOT EXISTS (SELECT 1 FROM schedule_shifts s WHERE lower(s.name) = lower(r.name));

      CREATE TEMP TABLE r_acc (k TEXT, name TEXT, color TEXT) ON COMMIT DROP;
      INSERT INTO r_acc VALUES
        ('emin', 'Emin (OF)', 'red'), ('james', 'James (OF)', 'blue'), ('gia', 'Gia (OF)', 'pink'),
        ('dazed', 'Dazed (OF)', 'purple'), ('keira', 'Keira (OF)', 'teal'), ('haz', 'Haz (OF)', 'green'),
        ('bigcee', 'Big Cee (Fanvue)', 'yellow');
      -- Reuse an account already typed in as just "Emin", "Big Cee" etc.
      UPDATE r_acc r SET name = a.name FROM creator_accounts a
        WHERE lower(a.name) = lower(split_part(r.name, ' (', 1)) AND NOT EXISTS (SELECT 1 FROM creator_accounts x WHERE lower(x.name) = lower(r.name));
      INSERT INTO creator_accounts (name, color)
        SELECT name, color FROM r_acc r WHERE NOT EXISTS (SELECT 1 FROM creator_accounts a WHERE lower(a.name) = lower(r.name));

      CREATE TEMP TABLE r_who (person TEXT, shift TEXT, accs TEXT[]) ON COMMIT DROP;
      INSERT INTO r_who VALUES
        ('pierre', 'a', '{emin,james,gia}'),
        ('ange',   'a', '{dazed,keira,haz,bigcee}'),
        ('lady',   'b', '{emin,james,bigcee}'),
        ('riza',   'b', '{haz,dazed,keira,gia}'),
        ('ley',    'c', '{emin,james,gia}'),
        ('rhea',   'c', '{haz,dazed,keira,bigcee}');
      CREATE TEMP TABLE r_match ON COMMIT DROP AS
        SELECT DISTINCT ON (w.person) w.person, u.id AS user_id, s.id AS shift_id, w.accs
        FROM r_who w
        JOIN users u ON lower(u.username) = w.person OR lower(u.name) = w.person
        JOIN r_shift rs ON rs.k = w.shift
        JOIN schedule_shifts s ON lower(s.name) = lower(rs.name)
        ORDER BY w.person, (lower(u.username) = w.person) DESC, (u.role = 'chatter') DESC, u.id;

      INSERT INTO schedule_chatters (user_id, shift_id)
        SELECT user_id, shift_id FROM r_match
        ON CONFLICT (user_id) DO UPDATE SET shift_id = EXCLUDED.shift_id;
      DELETE FROM schedule_slots WHERE user_id IN (SELECT user_id FROM r_match);
      INSERT INTO schedule_slots (user_id, day, account_id)
        SELECT m.user_id, d, a.id
        FROM r_match m
        CROSS JOIN unnest(m.accs) AS t(k)
        JOIN r_acc ra ON ra.k = t.k
        JOIN creator_accounts a ON lower(a.name) = lower(ra.name)
        CROSS JOIN generate_series(0, 6) AS d
        ON CONFLICT DO NOTHING;
    `,
    after: async (c) => {
      const { rows } = await c.query(
        `SELECT p FROM unnest('{pierre,ange,lady,riza,ley,rhea}'::text[]) p
         WHERE NOT EXISTS (SELECT 1 FROM users u WHERE lower(u.username) = p OR lower(u.name) = p)`,
      );
      if (rows.length) console.warn(`Roster: no site account for ${rows.map((r) => r.p).join(", ")}, so not on the schedule yet`);
      else console.log("Roster: all six chatters are on the schedule");
    },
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
    if (m.after) await m.after(client);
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

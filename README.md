# Juicy Management

The Juicy Management website: a home for our Discord bots (which post updates and reports here) and a payroll maker. People log in as **admin** or **member**.

- **Admins** add members, set roles, choose which tools each member can open, add bots and links, and use the payroll maker.
- **Members** see the tools an admin gave them access to.
- **Visitors** see the public pages and the tool list; members-only tools show a lock.

Built with Next.js and Postgres.

## Pages

| Page | Who | What |
| --- | --- | --- |
| `/` | everyone | Hero and tools grid |
| `/tools`, `/tools/<bot>` | everyone / members with access | Tool list, each bot's status and reports |
| `/about`, `/contact` | everyone | Info pages |
| `/login` | everyone | Log in |
| `/admin` | admins | Members, roles, tool access, passwords |
| `/admin/tools` | admins | Add/edit bots and links, make bot keys |
| `/payroll` | admins | Employees, deductions, run payroll, history, printable payslips |

Bots send reports with a secret key. See [BOTS.md](BOTS.md).

## Payroll

- Employees are paid **monthly**, **daily** or **hourly**. When running payroll, enter units per person (fraction of a month, days, or hours) plus any additions (bonus, overtime, allowance).
- **Deductions** are rules applied to every payslip: a percent of gross (with an optional cap) or a fixed peso amount. There is a one-click Philippine starter set (SSS, PhilHealth, Pag-IBIG employee shares). Those are starting values; check current rates. Withholding tax is not calculated automatically.
- Payslips can be printed or saved as PDF from the run page.

## Settings (environment variables)

See `.env.example`.

| Name | What |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `AUTH_SECRET` | Long random string for login sessions (`openssl rand -base64 48`) |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Admin account, created on start if that username doesn't exist yet | |

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in values
export $(grep -v '^#' .env.local | xargs)
npm run migrate
npm run dev
```

## Deploy on Railway

1. New Railway project → **Deploy from GitHub repo** → this repo.
2. In the same project add **Postgres**.
3. On the website service set variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `AUTH_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`.
4. Settings → Networking → **Generate domain**.

Tables are created automatically on each start (`scripts/migrate.mjs`). Bots go in the same project as their own services.

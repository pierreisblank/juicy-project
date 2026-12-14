# Connecting a Discord bot to Juicy Management

1. Log in as an admin, open **Admin → Tools & bots**, and add a tool with type **Discord bot**.
2. Copy the bot key that appears (it is shown only once). If you lose it, click "Make a new bot key".
3. Give your bot two settings:
   - `JM_URL` – your website address, e.g. `https://juicy-management.up.railway.app`
   - `JM_BOT_KEY` – the key from step 2

## Send a report or update

```
POST {JM_URL}/api/bots/report
Authorization: Bearer {JM_BOT_KEY}
Content-Type: application/json

{ "title": "Daily summary", "body": "42 tickets closed", "level": "success" }
```

`level` is one of `info` (default), `success`, `warning`, `error`. `body` is optional.

## Show as Online

Every report counts as a sign of life. Bots that report rarely should also call this every 1–2 minutes:

```
POST {JM_URL}/api/bots/heartbeat
Authorization: Bearer {JM_BOT_KEY}
```

A bot shows **Online** if the site heard from it in the last 5 minutes.

## Example (discord.js, Node 18+)

```js
const JM_URL = process.env.JM_URL;
const JM_BOT_KEY = process.env.JM_BOT_KEY;

async function jm(path, body) {
  const res = await fetch(`${JM_URL}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${JM_BOT_KEY}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) console.error("Juicy Management:", res.status, await res.text());
}

client.once("ready", () => {
  jm("/api/bots/report", { title: "Bot started", level: "info" });
  setInterval(() => jm("/api/bots/heartbeat"), 60_000);
});

// anywhere in your bot:
// jm("/api/bots/report", { title: "New ticket", body: "Opened by @someone", level: "info" });
```

## Example (discord.py)

```python
import os, aiohttp

async def jm(path, body=None):
    async with aiohttp.ClientSession() as s:
        await s.post(os.environ["JM_URL"] + path, json=body,
                     headers={"Authorization": "Bearer " + os.environ["JM_BOT_KEY"]})
```

On Railway, run each bot as its own service in the same project and set `JM_URL` and `JM_BOT_KEY` as variables on that service.

const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
const digest = async (value) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const random = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const fail = (status) => new Response(null, { status });
const json = (value) => Response.json(value, { headers: { "cache-control": "no-store" } });
const codePattern = /^[a-f0-9]{32}$/;
const keyPattern = /^[a-f0-9]{64}$/;
const environment = /^[a-zA-Z0-9_:-]{1,128}$/;

// One small directory keeps redemption, revocation and the daily send cap atomic.
export class PushInvites {
  constructor(ctx, env) {
    this.env = env;
    this.sql = (query, ...args) => [...ctx.storage.sql.exec(query, ...args)];
    this.sql(
      "CREATE TABLE IF NOT EXISTS invites (id TEXT PRIMARY KEY, code TEXT UNIQUE, expires INTEGER, owner TEXT UNIQUE, device TEXT, minute INTEGER, sends INTEGER)",
    );
    const columns = this.sql("PRAGMA table_info(invites)").map((column) => column.name);
    if (!columns.includes("showTitles"))
      this.sql("ALTER TABLE invites ADD COLUMN showTitles INTEGER NOT NULL DEFAULT 0");
    if (!columns.includes("sandbox"))
      this.sql("ALTER TABLE invites ADD COLUMN sandbox INTEGER NOT NULL DEFAULT 0");
    this.sql(
      "CREATE TABLE IF NOT EXISTS hosts (owner TEXT, machine TEXT, salt TEXT, grantHash TEXT UNIQUE, minute INTEGER, sends INTEGER, PRIMARY KEY(owner,machine))",
    );
    this.sql("CREATE TABLE IF NOT EXISTS usage (day INTEGER PRIMARY KEY, sends INTEGER)");
  }

  async fetch(request) {
    const op = new URL(request.url).pathname.slice(4);
    const key = request.headers.get("authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
    if (!key || !keyPattern.test(key)) return fail(401);
    const input = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return fail(400);
    const sql = this.sql;
    const now = Date.now();
    const sandbox = input.sandbox === true ? 1 : 0;
    if (["create", "list", "revoke"].includes(op)) {
      if (key !== this.env.TALOS_PUSH_ADMIN) return fail(403);
      sql("DELETE FROM invites WHERE owner IS NULL AND expires <= ?", now);
      if (op === "create") {
        if (typeof input.code !== "string" || !codePattern.test(input.code)) return fail(400);
        const id = random();
        const expires = now + 7 * 86400000;
        sql(
          "INSERT INTO invites(id,code,expires,sandbox) VALUES(?,?,?,?)",
          id,
          await digest(input.code),
          expires,
          sandbox,
        );
        return json({ id, expires: new Date(expires).toISOString() });
      }
      if (op === "revoke") {
        if (typeof input.id !== "string" || !codePattern.test(input.id)) return fail(400);
        sql("DELETE FROM hosts WHERE owner IN (SELECT owner FROM invites WHERE id=?)", input.id);
        return sql("DELETE FROM invites WHERE id=? RETURNING id", input.id).length
          ? json({ revoked: input.id })
          : fail(404);
      }
      return json(
        sql(
          "SELECT id, sandbox, CASE WHEN owner IS NULL THEN datetime(expires/1000,'unixepoch') ELSE 'redeemed' END AS status, (SELECT COUNT(*) FROM hosts WHERE hosts.owner=invites.owner) AS machines FROM invites",
        ),
      );
    }
    const owner = await digest(key);
    if (op === "sync") {
      const { code, device, machines } = input;
      if (
        !(
          device === null ||
          (typeof device === "string" && /^([a-f0-9]{2}){1,256}$/.test(device))
        ) ||
        !Array.isArray(machines) ||
        machines.length > 32 ||
        !machines.every((m) => typeof m === "string" && environment.test(m)) ||
        new Set(machines).size !== machines.length
      )
        return fail(400);
      if (code !== undefined) {
        if (typeof code !== "string" || !codePattern.test(code)) return fail(400);
        const hash = await digest(code);
        if (
          !sql(
            "UPDATE OR IGNORE invites SET owner=? WHERE code=? AND sandbox=? AND ((owner IS NULL AND expires>?) OR owner=?) RETURNING id",
            owner,
            hash,
            sandbox,
            now,
            owner,
          ).length
        )
          return fail(403);
      }
      if (
        !sql(
          "UPDATE invites SET device=?,showTitles=? WHERE owner=? AND sandbox=? RETURNING id",
          device,
          input.showThreadTitles === true ? 1 : 0,
          owner,
          sandbox,
        ).length
      )
        return fail(403);
      const active = device ? machines : [];
      for (const row of sql("SELECT machine FROM hosts WHERE owner=?", owner))
        if (!active.includes(row.machine))
          sql("DELETE FROM hosts WHERE owner=? AND machine=?", owner, row.machine);
      const grants = await Promise.all(
        active.map(async (machine) => {
          const salt =
            sql("SELECT salt FROM hosts WHERE owner=? AND machine=?", owner, machine)[0]?.salt ??
            random();
          sql(
            "INSERT OR IGNORE INTO hosts(owner,machine,salt) VALUES(?,?,?)",
            owner,
            machine,
            salt,
          );
          const grant = await digest(key + salt + machine);
          const hash = await digest(grant);
          sql(
            "UPDATE hosts SET grantHash=? WHERE owner=? AND machine=? AND salt=? AND grantHash IS NULL",
            hash,
            owner,
            machine,
            salt,
          );
          return [machine, grant];
        }),
      );
      return json({ grants: Object.fromEntries(grants) });
    }
    if (op !== "push") return fail(404);
    const host = sql(
      "SELECT hosts.*, invites.device, invites.sandbox, invites.showTitles, invites.minute AS deviceMinute, invites.sends AS deviceSends FROM hosts JOIN invites USING(owner) WHERE grantHash=?",
      owner,
    )[0];
    if (!host || host.machine !== input.environmentId || !host.device) return fail(410);
    const minute = Math.floor(now / 60000);
    const day = Math.floor(minute / 1440);
    const sends = host.minute === minute ? host.sends : 0;
    const total = host.deviceMinute === minute ? host.deviceSends : 0;
    if (
      sends >= 10 ||
      total >= 30 ||
      (sql("SELECT sends FROM usage WHERE day=?", day)[0]?.sends ?? 0) >= 5000
    )
      return fail(429);
    sql("UPDATE hosts SET minute=?, sends=? WHERE grantHash=?", minute, sends + 1, owner);
    sql("UPDATE invites SET minute=?, sends=? WHERE owner=?", minute, total + 1, host.owner);
    sql("DELETE FROM usage WHERE day<>?", day);
    sql("INSERT INTO usage VALUES(?,1) ON CONFLICT(day) DO UPDATE SET sends=sends+1", day);
    return json({
      device: host.device,
      sandbox: host.sandbox === 1,
      showTitles: host.showTitles === 1,
    });
  }
}

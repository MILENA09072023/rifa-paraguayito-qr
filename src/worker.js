
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization"
};

const json = (x, s = 200) => new Response(
  JSON.stringify(x),
  {
    status: s,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...cors
    }
  }
);

const token = () => Array.from(
  crypto.getRandomValues(new Uint8Array(24)),
  b => b.toString(16).padStart(2, "0")
).join("");

const numero = id => String(id).padStart(6, "0");

const formatTicket = row => ({
  ...row,
  number: numero(row.id)
});

async function fetcher(request, env) {
  const u = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, { headers: cors });
  }

  if (u.pathname === "/api/login" &&
      request.method === "POST") {
    const b = await request.json().catch(() => ({}));

    return b.password === env.ADMIN_PASSWORD
      ? json({ token: env.ADMIN_PASSWORD })
      : json({ error: "Clave incorrecta" }, 401);
  }

  if (
    u.pathname.startsWith("/api/admin/") &&
    (request.headers.get("Authorization") || "") !==
    `Bearer ${env.ADMIN_PASSWORD}`
  ) {
    return json({ error: "No autorizado" }, 401);
  }

  if (
    u.pathname === "/api/admin/create" &&
    request.method === "POST"
  ) {
    const b = await request.json().catch(() => ({}));
    const n = Number(b.quantity);

    if (!Number.isInteger(n) || n < 1 || n > 500) {
      return json({ error: "Cantidad inválida" }, 400);
    }

    const batch = String(b.batch || "LOTE").slice(0, 80);
    const seller = String(b.seller || "").slice(0, 100);
    const created = [];

    for (let i = 0; i < n; i++) {
      const t = token();
      const code = "RP-" +
        crypto.randomUUID().slice(0, 8).toUpperCase();

      const row = await env.DB.prepare(
        `INSERT INTO tickets(code,token,batch,seller)
         VALUES(?,?,?,?) RETURNING id,code`
      ).bind(code, t, batch, seller).first();

      created.push({
        id: row.id,
        number: numero(row.id),
        code: row.code,
        url: `${u.origin}/v/${t}`
      });
    }

    return json({ created });
  }

  if (
    u.pathname === "/api/admin/list" &&
    request.method === "GET"
  ) {
    const r = await env.DB.prepare(
      `SELECT id,code,batch,seller,status,
       created_at,verified_at
       FROM tickets ORDER BY id DESC LIMIT 500`
    ).all();

    return json({
      tickets: (r.results || []).map(formatTicket)
    });
  }

  if (u.pathname.startsWith("/api/verify/")) {
    const t = u.pathname.split("/").pop();

    const row = await env.DB.prepare(
      `SELECT id,code,batch,seller,status,
       created_at,verified_at
       FROM tickets WHERE token=?`
    ).bind(t).first();

    if (!row) {
      return json({
        valid: false,
        status: "NO_EXISTE",
        message: "Este boleto no figura en el registro oficial."
      }, 404);
    }

    if (row.status === "ANULADO") {
      return json({
        valid: false,
        status: row.status,
        message: "Este boleto fue anulado.",
        ticket: formatTicket(row)
      });
    }

    if (row.status === "VERIFICADO") {
      return json({
        valid: false,
        status: row.status,
        message: "Este boleto ya fue verificado anteriormente.",
        ticket: formatTicket(row)
      });
    }

    const updated = await env.DB.prepare(
      `UPDATE tickets
       SET status='VERIFICADO',
       verified_at=CURRENT_TIMESTAMP
       WHERE token=? AND status='VALIDO'
       RETURNING id,code,batch,seller,status,
       created_at,verified_at`
    ).bind(t).first();

    if (!updated) {
      const current = await env.DB.prepare(
        `SELECT id,code,batch,seller,status,
         created_at,verified_at
         FROM tickets WHERE token=?`
      ).bind(t).first();

      return json({
        valid: false,
        status: current?.status || "NO_EXISTE",
        message: current?.status === "ANULADO"
          ? "Este boleto fue anulado."
          : "No se pudo registrar una nueva verificación.",
        ticket: current ? formatTicket(current) : null
      });
    }

    return json({
      valid: true,
      status: "VALIDO",
      message: "Boleto auténtico. Primera verificación registrada.",
      ticket: formatTicket(updated)
    });
  }

  if (u.pathname.startsWith("/v/")) {
    const t = u.pathname.split("/").pop();

    if (!/^[a-f0-9]{48}$/.test(t)) {
      return new Response("Código inválido", { status: 404 });
    }

    return new Response(`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Verificar | Rifa El Paraguayito</title>
<style>
body {
  background:#07152e;
  color:white;
  font-family:Arial,sans-serif;
  display:grid;
  place-items:center;
  min-height:90vh;
  padding:20px;
}
.card {
  background:#10264a;
  border:1px solid #34517c;
  border-radius:20px;
  padding:28px;
  max-width:430px;
  text-align:center;
}
h1 {color:#f5ce45;}
.status {
  padding:15px;
  border-radius:10px;
  background:#263e60;
}
.ok {background:#123f35;}
.bad {background:#51252b;}
.number {
  font-size:36px;
  font-weight:bold;
  color:#f5ce45;
  margin:20px 0;
}
</style>
</head>
<body>
<div class="card">
<h1>🎟️ RIFA EL PARAGUAYITO</h1>
<p>Sistema oficial de verificación</p>
<div id="s" class="status">Verificando…</div>
<div id="d"></div>
</div>
<script>
const s = document.getElementById('s');
const d = document.getElementById('d');

fetch('/api/verify/${t}')
.then(r => r.json())
.then(x => {
  s.className = 'status ' + (x.valid ? 'ok' : 'bad');
  s.textContent = x.message || 'No válido';

  if (x.ticket) {
    const number = document.createElement('div');
    number.className = 'number';
    number.textContent = 'N° ' + x.ticket.number;
    d.appendChild(number);

    const fields = [
      ['Código', x.ticket.code],
      ['Lote', x.ticket.batch],
      ['Estado', x.ticket.status]
    ];

    fields.forEach(([label, value]) => {
      const p = document.createElement('p');
      p.textContent = label + ': ' + value;
      d.appendChild(p);
    });
  }
})
.catch(() => {
  s.textContent = 'Error de conexión';
});
</script>
</body>
</html>`, {
      headers: {
        "Content-Type": "text/html; charset=utf-8"
      }
    });
  }

  if (u.pathname.startsWith("/api/")) {
    return json({ error: "No encontrado" }, 404);
  }

  return env.ASSETS.fetch(request);
}

export default { fetch: fetcher };

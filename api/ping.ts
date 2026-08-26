/// <reference types="node" />
// Keep-alive de Supabase (el plan gratis pausa proyectos inactivos ~7 días):
// el cron de Vercel llama esta función 2 veces por semana (lunes y jueves) y
// hace una consulta real a la base, que cuenta como actividad.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default async function handler(_req: any, res: any) {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    return res.status(500).json({ ok: false, error: 'faltan env vars' })
  }
  try {
    const r = await fetch(`${url}/rest/v1/groups?select=id&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    })
    return res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status, at: new Date().toISOString() })
  } catch (e) {
    return res.status(502).json({ ok: false, error: String(e) })
  }
}

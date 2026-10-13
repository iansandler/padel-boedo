import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Cliente único compartido entre el store de datos y el contexto de auth.
// null = modo local (sin env vars), la app funciona con localStorage.
function build(): SupabaseClient | null {
  // `npm run dev:local`: modo local aunque haya credenciales en .env.local
  // (para probar sin tocar la base de producción)
  if (import.meta.env.MODE === 'offline' || import.meta.env.MODE === 'demo' || import.meta.env.VITE_DEMO === '1') return null
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (!url || !key) return null
  return createClient(url, key)
}

export const supabase: SupabaseClient | null = build()

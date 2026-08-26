import { LocalStore } from './local'
import { SupabaseStore } from './supabase'
import { supabase } from './supabaseClient'
import type { Store } from './store'

// Con credenciales de Supabase → base compartida multi-grupo con RLS.
// Sin credenciales → modo local (localStorage), ideal para desarrollo.
export function createStore(): Store {
  if (supabase) return new SupabaseStore(supabase)
  return new LocalStore()
}

export type { Store, GroupInfo } from './store'

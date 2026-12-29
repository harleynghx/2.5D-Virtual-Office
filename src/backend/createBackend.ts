import type { OfficeBackend } from '../types/backend';
import { LocalDemoBackend } from './localDemoBackend';
import { SupabaseBackend } from './supabaseBackend';

export function isSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return Boolean(url && key && url.trim() !== '' && key.trim() !== '');
}

export function createBackend(forceDemo = false): OfficeBackend {
  if (!forceDemo && isSupabaseConfigured()) {
    return new SupabaseBackend(
      import.meta.env.VITE_SUPABASE_URL as string,
      import.meta.env.VITE_SUPABASE_ANON_KEY as string
    );
  }
  return new LocalDemoBackend();
}

export async function createBackendAsync(forceDemo = false): Promise<OfficeBackend> {
  return createBackend(forceDemo);
}

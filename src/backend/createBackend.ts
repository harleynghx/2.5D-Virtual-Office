import type { OfficeBackend } from '../types/backend';

export function isSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return Boolean(url && key && url.trim() !== '' && key.trim() !== '');
}

export async function createBackendAsync(forceDemo = false): Promise<OfficeBackend> {
  if (!forceDemo && isSupabaseConfigured()) {
    const { SupabaseBackend } = await import('./supabaseBackend');
    return new SupabaseBackend(
      import.meta.env.VITE_SUPABASE_URL as string,
      import.meta.env.VITE_SUPABASE_ANON_KEY as string
    );
  }
  const { LocalDemoBackend } = await import('./localDemoBackend');
  return new LocalDemoBackend();
}

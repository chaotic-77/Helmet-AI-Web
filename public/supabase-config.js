(() => {
  const SUPABASE_URL = "https://ydbbecxjmshwylocfxif.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_FGvPKQTdmc52Cnpmp65ngQ_6ru3kfFf";
  if (!window.supabase?.createClient) {
    console.error("Supabase JS no se pudo cargar.");
    return;
  }
  window.helmetSupabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
  );
})();

/* ==========================================================
   LitroGo - configuración de Supabase y de los avisos
   ----------------------------------------------------------
   Rellena los dos primeros valores con los de tu proyecto:
   Supabase → Project Settings → API Keys.

   - SUPABASE_URL: la "Project URL" (https://xxxx.supabase.co)
   - SUPABASE_PUBLISHABLE_KEY: la "Publishable key" (sb_publishable_...)
     o, si tu proyecto solo tiene las claves antiguas, la "anon".

   Las dos son PÚBLICAS: pueden ir en el navegador porque las reglas
   de seguridad (RLS) de la base de datos protegen los datos.

   NUNCA pongas aquí la "Secret key" (sb_secret_...) ni la
   "service_role": dan acceso total y se saltan todas las reglas.
   ========================================================== */
window.LITROGO_CONFIG = {
  SUPABASE_URL: "https://gjhqdmklhvhwgcvamogo.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_RNGzFuyYRAx3fEeUL3bC8g_ITN_JImV",
  // Clave PÚBLICA de los avisos con la web cerrada (supabase/LEEME.md). Vacía = desactivados.
  VAPID_PUBLIC_KEY: "",
};

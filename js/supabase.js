// ============================================================================
// Supabase Configuration & Client Initialization
// Replace the two placeholder values below with your own Supabase Project URL
// and Public Anon Key from: Supabase Dashboard -> Project Settings -> API.
// NEVER put your service_role / secret key in frontend JavaScript!
// ============================================================================

const SUPABASE_URL = "https://wglzizeewbkzsqxgfuht.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndnbHppemVld2JrenNxeGdmdWh0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4Njk5NjYsImV4cCI6MjExMjQ0NTk2Nn0.BX1klmoRR8d1LNFgnrr18SESYAnSQzIN_9dm5wa3Z7c";

/**
 * Checks whether the user has replaced the placeholder Supabase credentials.
 * @returns {boolean}
 */
function isSupabaseConfigured() {
  return (
    SUPABASE_URL.startsWith("https://") &&
    !SUPABASE_URL.includes("YOUR_PROJECT_ID") &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY")
  );
}

// Create the shared Supabase client instance (loaded via CDN in HTML)
let supabaseClient = null;

if (window.supabase && typeof window.supabase.createClient === "function") {
  if (isSupabaseConfigured()) {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
} else {
  console.error("Supabase JS library failed to load. Check your internet connection or CDN script tag.");
}

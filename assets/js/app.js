
// ==========================================
// ChatG9 - Conexión con Supabase
// ==========================================

const SUPABASE_URL = "https://nyyjhskkivkfirjtylgr.supabase.co";

const SUPABASE_KEY = "sb_publishable_YqeutAXkGaODhCuS1WghEA_5zagGakS";

// Crear conexión
const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

// Elemento principal
const appContent = document.getElementById("app-content");

// Comprobar conexión
async function checkSupabaseConnection() {
  try {
    const { error } = await supabaseClient.auth.getSession();

    if (error) {
      throw error;
    }

    console.log("ChatG9 conectado correctamente con Supabase.");

    appContent.innerHTML = `
      <section class="welcome-screen">
        <h2>Bienvenido a ChatG9</h2>
        <p>Conecta. Conversa. Comparte.</p>
        <p id="connection-status">Conexión con Supabase establecida.</p>
      </section>
    `;

  } catch (error) {
    console.error("Error de conexión:", error);

    appContent.innerHTML = `
      <section class="welcome-screen">
        <h2>ChatG9</h2>
        <p>No se pudo conectar con el servidor.</p>
        <p>Revisa la configuración e inténtalo nuevamente.</p>
      </section>
    `;
  }
}

// Iniciar aplicación
document.addEventListener("DOMContentLoaded", () => {
  checkSupabaseConnection();
});

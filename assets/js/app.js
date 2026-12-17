
// ==========================================
// ChatG9 - Aplicación principal
// ==========================================

// ==========================================
// 1. CONEXIÓN CON SUPABASE
// ==========================================

const SUPABASE_URL = "https://nyyjhskkivkfirjtylgr.supabase.co";

const SUPABASE_KEY = "sb_publishable_YqeutAXkGaODhCuS1WghEA_5zagGak";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

// URL oficial de ChatG9
const APP_URL = "https://gammyg9g.github.io/ChatG9/";

// ==========================================
// 2. PANTALLA DE AUTENTICACIÓN
// ==========================================

function renderAuthScreen(mode = "login") {
  const app = document.getElementById("app");

  app.innerHTML = `
    <header id="app-header">
      <h1>ChatG9</h1>
    </header>

    <main id="app-content">
      <section class="auth-screen">

        <h2>Bienvenido a ChatG9</h2>
        <p>Conecta. Conversa. Comparte.</p>

        <div class="auth-tabs">
          <button
            type="button"
            id="login-tab"
            class="${mode === "login" ? "active" : ""}">
            Iniciar sesión
          </button>

          <button
            type="button"
            id="register-tab"
            class="${mode === "register" ? "active" : ""}">
            Crear cuenta
          </button>
        </div>

        <form id="auth-form">

          ${
            mode === "register"
              ? `
                <input
                  type="text"
                  id="display-name"
                  placeholder="Nombre para mostrar"
                  maxlength="40"
                  required
                >

                <input
                  type="text"
                  id="username"
                  placeholder="Nombre de usuario (sin @)"
                  minlength="3"
                  maxlength="20"
                  pattern="[a-zA-Z0-9_]{3,20}"
                  required
                >
              `
              : ""
          }

          <input
            type="email"
            id="email"
            placeholder="Correo electrónico"
            autocomplete="email"
            required
          >

          <input
            type="password"
            id="password"
            placeholder="Contraseña"
            autocomplete="${mode === "login" ? "current-password" : "new-password"}"
            required
          >

          <button type="submit" id="auth-submit">
            ${mode === "login" ? "Iniciar sesión" : "Crear cuenta"}
          </button>

        </form>

        <button
          type="button"
          id="resend-confirmation">
          Reenviar confirmación
        </button>

        <p id="auth-message"></p>

      </section>
    </main>
  `;

  // Cambiar entre inicio de sesión y registro
  document
    .getElementById("login-tab")
    .addEventListener("click", () => {
      renderAuthScreen("login");
    });

  document
    .getElementById("register-tab")
    .addEventListener("click", () => {
      renderAuthScreen("register");
    });

  // Enviar formulario
  document
    .getElementById("auth-form")
    .addEventListener("submit", handleAuth);

  // Reenviar correo de confirmación
  document
    .getElementById("resend-confirmation")
    .addEventListener("click", resendConfirmation);
}

// ==========================================
// 3. REGISTRO E INICIO DE SESIÓN
// ==========================================

async function handleAuth(event) {
  event.preventDefault();

  const message = document.getElementById("auth-message");
  const submitButton = document.getElementById("auth-submit");

  const email = document
    .getElementById("email")
    .value
    .trim();

  const password = document
    .getElementById("password")
    .value;

  const isRegister = Boolean(
    document.getElementById("username")
  );

  message.textContent = "Procesando...";
  submitButton.disabled = true;

  try {
    let result;

    if (isRegister) {
      const displayName = document
        .getElementById("display-name")
        .value
        .trim();

      const username = document
        .getElementById("username")
        .value
        .trim()
        .toLowerCase();

      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        throw new Error(
          "El nombre de usuario debe tener entre 3 y 20 caracteres. Solo letras, números y guion bajo."
        );
      }

      if (displayName.length < 1 || displayName.length > 40) {
        throw new Error(
          "El nombre para mostrar debe tener entre 1 y 40 caracteres."
        );
      }

      // Crear cuenta
      result = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: APP_URL,
          data: {
            username,
            display_name: displayName
          }
        }
      });

      if (result.error) {
        throw result.error;
      }

      if (result.data.session) {
        await saveUserProfile(result.data.user);
        await renderSignedInScreen(result.data.user);
      } else {
        message.textContent =
          "Cuenta creada. Revisa tu correo y confirma tu dirección antes de iniciar sesión.";
      }

    } else {
      // Iniciar sesión
      result = await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

      if (result.error) {
        throw result.error;
      }

      await saveUserProfile(result.data.user);
      await renderSignedInScreen(result.data.user);
    }

  } catch (error) {
    message.textContent =
      error.message || "Ocurrió un error. Inténtalo de nuevo.";

  } finally {
    if (document.getElementById("auth-submit")) {
      document.getElementById("auth-submit").disabled = false;
    }
  }
}

// ==========================================
// 4. REENVIAR CONFIRMACIÓN
// ==========================================

async function resendConfirmation() {
  const emailInput = document.getElementById("email");
  const message = document.getElementById("auth-message");
  const resendButton = document.getElementById("resend-confirmation");

  const email = emailInput.value.trim();

  if (!email) {
    message.textContent =
      "Escribe primero tu correo electrónico.";

    return;
  }

  message.textContent = "Solicitando reenvío...";
  resendButton.disabled = true;

  try {
    const { error } = await supabaseClient.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: APP_URL
      }
    });

    if (error) {
      throw error;
    }

    message.textContent =
      "Solicitud enviada. Revisa tu correo electrónico.";

  } catch (error) {
    message.textContent =
      "No se pudo solicitar el reenvío: " + error.message;

  } finally {
    resendButton.disabled = false;
  }
}

// ==========================================
// 5. GUARDAR PERFIL DEL USUARIO
// ==========================================

async function saveUserProfile(user) {
  if (!user) {
    throw new Error("No se encontró el usuario.");
  }

  const username = user.user_metadata?.username;
  const displayName = user.user_metadata?.display_name;

  // Si el usuario no tiene datos de perfil,
  // no intentamos sobrescribirlos.
  if (!username || !displayName) {
    return;
  }

  const { error } = await supabaseClient.rpc(
    "set_my_profile",
    {
      p_username: username,
      p_display_name: displayName
    }
  );

  if (error) {
    throw error;
  }
}

// ==========================================
// 6. PANTALLA DESPUÉS DE INICIAR SESIÓN
// ==========================================

async function renderSignedInScreen(user) {
  const app = document.getElementById("app");

  const displayName =
    user.user_metadata?.display_name ||
    user.email;

  app.innerHTML = `
    <header id="app-header">
      <h1>ChatG9</h1>
    </header>

    <main id="app-content">
      <section class="welcome-screen">

        <h2>¡Bienvenido a ChatG9!</h2>

        <p>
          Hola, ${escapeHTML(displayName)}
        </p>

        <p>
          Tu cuenta está conectada correctamente.
        </p>

        <button
          type="button"
          id="logout-button">
          Cerrar sesión
        </button>

      </section>
    </main>
  `;

  document
    .getElementById("logout-button")
    .addEventListener("click", handleLogout);
}

// ==========================================
// 7. CERRAR SESIÓN
// ==========================================

async function handleLogout() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert("No se pudo cerrar la sesión: " + error.message);
    return;
  }

  renderAuthScreen("login");
}

// ==========================================
// 8. PROTEGER TEXTO HTML
// ==========================================

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[character];
  });
}

// ==========================================
// 9. INICIAR CHATG9
// ==========================================

async function startApp() {
  const app = document.getElementById("app");

  try {
    const {
      data: { session },
      error
    } = await supabaseClient.auth.getSession();

    if (error) {
      throw error;
    }

    if (session && session.user) {
      await saveUserProfile(session.user);
      await renderSignedInScreen(session.user);
    } else {
      renderAuthScreen("login");
    }

  } catch (error) {
    console.error("Error al iniciar ChatG9:", error);

    app.innerHTML = `
      <header id="app-header">
        <h1>ChatG9</h1>
      </header>

      <main id="app-content">
        <section class="welcome-screen">
          <h2>No se pudo iniciar ChatG9</h2>
          <p>Comprueba tu conexión e inténtalo de nuevo.</p>
        </section>
      </main>
    `;
  }
}

// ==========================================
// 10. EJECUTAR APLICACIÓN
// ==========================================

document.addEventListener("DOMContentLoaded", startApp);

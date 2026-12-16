
// ==========================================
// ChatG9 - Autenticación
// ==========================================

const SUPABASE_URL = "https://nyyjhskkivkfirjtylgr.supabase.co";

const SUPABASE_KEY = "sb_publishable_YqeutAXkGaODhCuS1WghEA_5zagGakS";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const appContent = document.getElementById("app-content");

// ==========================================
// PANTALLA DE AUTENTICACIÓN
// ==========================================

function renderAuthScreen(mode = "login") {
  const isRegister = mode === "register";

  appContent.innerHTML = `
    <section class="welcome-screen auth-screen">

      <h2>${isRegister ? "Crear cuenta" : "Bienvenido a ChatG9"}</h2>

      <p>Conecta. Conversa. Comparte.</p>

      <div class="auth-tabs">
        <button id="login-tab" class="${!isRegister ? "active" : ""}">
          Iniciar sesión
        </button>

        <button id="register-tab" class="${isRegister ? "active" : ""}">
          Crear cuenta
        </button>
      </div>

      <form id="auth-form">

        ${
          isRegister
            ? `
              <input
                type="text"
                id="display-name"
                placeholder="Tu nombre visible"
                maxlength="40"
                required
              >

              <input
                type="text"
                id="username"
                placeholder="@usuario"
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
          autocomplete="${isRegister ? "new-password" : "current-password"}"
          minlength="8"
          required
        >

        <button type="submit" id="auth-submit">
          ${isRegister ? "Registrarme" : "Iniciar sesión"}
        </button>

      </form>

      <p id="auth-message" role="status" aria-live="polite"></p>

    </section>
  `;

  document.getElementById("login-tab").addEventListener("click", () => {
    renderAuthScreen("login");
  });

  document.getElementById("register-tab").addEventListener("click", () => {
    renderAuthScreen("register");
  });

  document.getElementById("auth-form").addEventListener(
    "submit",
    handleAuth
  );
}

// ==========================================
// REGISTRO E INICIO DE SESIÓN
// ==========================================

async function handleAuth(event) {
  event.preventDefault();

  const isRegister =
    document.getElementById("display-name") !== null;

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  const message = document.getElementById("auth-message");
  const submitButton = document.getElementById("auth-submit");

  submitButton.disabled = true;
  message.textContent = "Procesando...";

  try {
    if (isRegister) {
      const displayName =
        document.getElementById("display-name").value.trim();

      const username =
        document.getElementById("username").value.trim().toLowerCase();

      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        throw new Error(
          "El usuario debe tener entre 3 y 20 caracteres: letras, números o guion bajo."
        );
      }

      if (displayName.length < 1 || displayName.length > 40) {
        throw new Error(
          "El nombre visible debe tener entre 1 y 40 caracteres."
        );
      }

      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: "https://gammyg9g.github.io/ChatG9/",
          data: {
            username,
            display_name: displayName
          }
        }
      });

      if (error) throw error;

      if (data.session) {
        await saveUserProfile(data.user);
        renderSignedInScreen(data.user);
      } else {
        message.textContent =
          "Cuenta creada. Revisa tu correo y confirma tu dirección antes de iniciar sesión.";
      }

    } else {
      const { data, error } =
        await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

      if (error) throw error;

      await saveUserProfile(data.user);
      renderSignedInScreen(data.user);
    }

  } catch (error) {
    message.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
}

// ==========================================
// GUARDAR PERFIL
// ==========================================

async function saveUserProfile(user) {
  const username = user.user_metadata?.username;
  const displayName = user.user_metadata?.display_name;

  if (!username || !displayName) {
    throw new Error("No se encontraron los datos del perfil.");
  }

  const { error } = await supabaseClient.rpc("set_my_profile", {
    p_username: username,
    p_display_name: displayName
  });

  if (error) {
    if (error.code === "23505") {
      throw new Error("Ese nombre de usuario ya está ocupado.");
    }

    throw error;
  }
}

// ==========================================
// SESIÓN INICIADA
// ==========================================

function renderSignedInScreen(user) {
  const displayName =
    user.user_metadata?.display_name || "Usuario";

  appContent.innerHTML = `
    <section class="welcome-screen">
      <h2>¡Hola, ${escapeHTML(displayName)}!</h2>

      <p>Tu sesión está iniciada correctamente.</p>

      <p>Próximamente podrás conversar desde aquí.</p>

      <button id="logout-button">
        Cerrar sesión
      </button>
    </section>
  `;

  document.getElementById("logout-button").addEventListener(
    "click",
    handleLogout
  );
}

// ==========================================
// PROTECCIÓN DE TEXTO HTML
// ==========================================

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

// ==========================================
// CERRAR SESIÓN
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
// INICIAR CHATG9
// ==========================================

async function startApp() {
  try {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) throw error;

    if (data.session) {
      const user = data.session.user;

      await saveUserProfile(user);
      renderSignedInScreen(user);
    } else {
      renderAuthScreen("login");
    }

  } catch (error) {
    console.error("Error:", error);

    appContent.innerHTML = `
      <section class="welcome-screen">
        <h2>ChatG9</h2>
        <p>No se pudo iniciar la aplicación.</p>
        <p>${escapeHTML(error.message)}</p>
      </section>
    `;
  }
}

document.addEventListener("DOMContentLoaded", startApp);


// ==========================================
// ChatG9 - Aplicación principal
// ==========================================

// ==========================================
// 1. CONFIGURACIÓN SUPABASE
// ==========================================

const SUPABASE_URL =
  "https://nyyjhskkivkfirjtylgr.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_YqeutAXkGaODhCuS1WghEA_5zagGakS";

const APP_URL =
  "https://gammyg9g.github.io/ChatG9/";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

let currentUser = null;
let allConversations = [];
let activeConversationFilter = "all";
let conversationSearchTerm = "";

let userSearchRequest = 0;
let selectedUserId = null;

let activeConversation = null;
let globalRealtimeChannel = null;
let welcomePanelHTML = "";

let messageLoadRequest = 0;
let conversationLoadRequest = 0;
let sendingMessage = false;

let realtimeStatusTimer = null;

let activeChatPollingTimer = null;
let checkingLatestMessage = false;
let lastRenderedMessageId = null;

// Mensajes sin leer.
let unreadCounts = {};
let totalUnreadCount = 0;
let unreadLoadRequest = 0;

// ==========================================
// 2. AUTENTICACIÓN
// ==========================================

function renderAuthScreen(mode = "login") {
  const app = document.getElementById("app");

  app.innerHTML = `
    <header id="app-header">
      <h1>ChatG9</h1>
    </header>

    <main id="app-content">
      <section class="auth-screen">

        <div class="auth-brand">
          <div class="auth-brand-icon">C9</div>
          <span>Conecta. Conversa. Comparte.</span>
        </div>

        <h2>Bienvenido a ChatG9</h2>
        <p>Tu espacio para conversar y compartir.</p>

        <div class="auth-tabs">
          <button type="button" id="login-tab"
            class="${mode === "login" ? "active" : ""}">
            Iniciar sesión
          </button>

          <button type="button" id="register-tab"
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
                  autocomplete="name"
                  required
                >

                <input
                  type="text"
                  id="username"
                  placeholder="Nombre de usuario (sin @)"
                  minlength="3"
                  maxlength="20"
                  pattern="[a-zA-Z0-9_]{3,20}"
                  autocomplete="username"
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

        <button type="button" id="resend-confirmation">
          Reenviar confirmación
        </button>

        <p id="auth-message" role="status" aria-live="polite"></p>

      </section>
    </main>
  `;

  document.getElementById("login-tab").addEventListener("click", () => {
    renderAuthScreen("login");
  });

  document.getElementById("register-tab").addEventListener("click", () => {
    renderAuthScreen("register");
  });

  document.getElementById("auth-form").addEventListener("submit", handleAuth);

  document
    .getElementById("resend-confirmation")
    .addEventListener("click", resendConfirmation);
}

async function handleAuth(event) {
  event.preventDefault();

  const message = document.getElementById("auth-message");
  const submitButton = document.getElementById("auth-submit");

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  const isRegister = Boolean(document.getElementById("username"));

  message.textContent = "Procesando...";
  submitButton.disabled = true;

  try {
    let result;

    if (isRegister) {
      const displayName = document
        .getElementById("display-name")
        .value.trim();

      const username = document
        .getElementById("username")
        .value.trim()
        .toLowerCase();

      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        throw new Error(
          "El usuario debe tener entre 3 y 20 caracteres."
        );
      }

      if (displayName.length < 1 || displayName.length > 40) {
        throw new Error(
          "El nombre debe tener entre 1 y 40 caracteres."
        );
      }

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

      if (result.error) throw result.error;

      if (result.data.session) {
        await saveUserProfile(result.data.user);
        await renderSignedInScreen(result.data.user);
      } else {
        message.textContent =
          "Cuenta creada. Revisa tu correo para confirmar tu dirección.";
      }

    } else {
      result = await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

      if (result.error) throw result.error;

      await saveUserProfile(result.data.user);
      await renderSignedInScreen(result.data.user);
    }

  } catch (error) {
    const currentMessage = document.getElementById("auth-message");

    if (currentMessage) {
      currentMessage.textContent =
        error.message || "Ocurrió un error.";
    }

  } finally {
    const button = document.getElementById("auth-submit");

    if (button) button.disabled = false;
  }
}

async function resendConfirmation() {
  const email = document.getElementById("email").value.trim();
  const message = document.getElementById("auth-message");
  const button = document.getElementById("resend-confirmation");

  if (!email) {
    message.textContent = "Escribe primero tu correo electrónico.";
    return;
  }

  button.disabled = true;
  message.textContent = "Solicitando reenvío...";

  try {
    const { error } = await supabaseClient.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: APP_URL
      }
    });

    if (error) throw error;

    message.textContent =
      "Solicitud enviada. Revisa tu correo electrónico.";

  } catch (error) {
    console.error("Error de confirmación:", error);

    message.textContent =
      "No se pudo solicitar el reenvío: " + error.message;

  } finally {
    button.disabled = false;
  }
}

// ==========================================
// 3. GUARDAR PERFIL
// ==========================================

async function saveUserProfile(user) {
  if (!user) {
    throw new Error("No se encontró el usuario.");
  }

  const username = user.user_metadata?.username;
  const displayName = user.user_metadata?.display_name;

  if (!username || !displayName) return;

  const { error } = await supabaseClient.rpc(
    "set_my_profile",
    {
      p_username: username,
      p_display_name: displayName
    }
  );

  if (error) throw error;
}

// ==========================================
// 4. PANTALLA PRINCIPAL
// ==========================================

async function renderSignedInScreen(user) {
  currentUser = user;
  activeConversation = null;
  unreadCounts = {};
  totalUnreadCount = 0;

  stopActiveChatPolling();

  const app = document.getElementById("app");

  const displayName =
    user.user_metadata?.display_name || "Usuario";

  const username =
    user.user_metadata?.username || "";

  const initial = getInitial(displayName);

  app.innerHTML = `
    <header id="app-header" class="chat-header">

      <a href="#" class="chat-brand" aria-label="ChatG9, inicio">
        <span class="chat-brand-mark">C9</span>
        <span class="chat-brand-name">ChatG9</span>
      </a>

      <div class="header-actions">

        <span
          id="global-unread-badge"
          class="global-unread-badge"
          hidden
          aria-label="Mensajes sin leer">
          0
        </span>

        <span
          class="header-status"
          id="realtime-status"
          title="Estado de conexión en tiempo real"
          aria-live="polite">

          <span class="status-dot"></span>
          <span id="realtime-status-text">Conectando...</span>

        </span>

        <button
          type="button"
          class="profile-button"
          id="profile-button"
          aria-label="Opciones de cuenta"
          title="Opciones de cuenta">
          ${escapeHTML(initial)}
        </button>

      </div>

    </header>

    <main id="app-content" class="chat-app-content">

      <section class="messenger-layout">

        <aside class="conversation-sidebar">

          <div class="sidebar-heading">
            <div>
              <span class="eyebrow">TU ESPACIO</span>
              <h2>Mensajes</h2>
            </div>

            <button
              type="button"
              class="icon-button"
              id="new-chat-button"
              aria-label="Nuevo mensaje"
              title="Nuevo mensaje">
              <span aria-hidden="true">＋</span>
            </button>
          </div>

          <label class="search-box" for="conversation-search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              id="conversation-search"
              placeholder="Buscar conversaciones..."
              autocomplete="off"
            >
          </label>

          <div class="conversation-filter">
            <button
              type="button"
              class="filter-button active"
              id="all-conversations-button">
              Todos
            </button>

            <button
              type="button"
              class="filter-button"
              id="groups-button">
              Grupos
            </button>
          </div>

          <div class="conversation-list" id="conversation-list">
            <div class="empty-conversations">
              <div class="empty-icon">✉</div>
              <h3>Cargando conversaciones...</h3>
              <p>Un momento, por favor.</p>
            </div>
          </div>

          <div class="sidebar-footer">
            <div class="current-user-avatar">
              ${escapeHTML(initial)}
            </div>

            <div class="current-user-info">
              <strong>${escapeHTML(displayName)}</strong>
              <span>
                ${username ? "@" + escapeHTML(username) : "Mi cuenta"}
              </span>
            </div>

            <button
              type="button"
              class="logout-icon-button"
              id="logout-button"
              title="Cerrar sesión"
              aria-label="Cerrar sesión">
              ↗
            </button>
          </div>

        </aside>

        <section class="chat-welcome-panel" id="chat-main-panel">

          <div class="welcome-decoration decoration-one"></div>
          <div class="welcome-decoration decoration-two"></div>

          <div class="chat-welcome-content">

            <div class="welcome-logo">C9</div>

            <span class="eyebrow">CONECTA. CONVERSA. COMPARTE.</span>

            <h2>Las buenas conversaciones empiezan aquí.</h2>

            <p>
              Elige una conversación para continuar o inicia
              una nueva cuando quieras.
            </p>

            <button
              type="button"
              class="primary-action"
              id="welcome-new-chat">
              <span aria-hidden="true">＋</span>
              Nuevo mensaje
            </button>

          </div>

          <div class="welcome-panel-footer">
            ChatG9 <span>·</span> Tu espacio para conectar
          </div>

        </section>

      </section>

      <div
        class="app-notice"
        id="app-notice"
        role="status"
        aria-live="polite">
      </div>

    </main>

    <!-- BÚSQUEDA DE USUARIOS -->

    <div
      id="user-search-modal"
      hidden
      style="
        position:fixed;
        inset:0;
        z-index:1000;
        background:rgba(20,15,30,.55);
        padding:16px;
        align-items:center;
        justify-content:center;
      ">

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-search-title"
        style="
          width:100%;
          max-width:430px;
          max-height:85vh;
          overflow:auto;
          background:var(--surface,#fff);
          color:var(--text,#24212b);
          border-radius:18px;
          padding:22px;
          box-shadow:0 15px 50px rgba(0,0,0,.2);
        ">

        <div style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:12px;
          margin-bottom:16px;
        ">
          <h2 id="user-search-title" style="margin:0">
            Nuevo mensaje
          </h2>

          <button
            type="button"
            id="close-user-search"
            aria-label="Cerrar"
            style="
              border:0;
              background:transparent;
              font-size:25px;
              cursor:pointer;
              color:inherit;
            ">
            ×
          </button>
        </div>

        <p style="margin-top:0">
          Busca a una persona por su nombre de usuario.
        </p>

        <input
          type="search"
          id="user-search-input"
          placeholder="Escribe un nombre de usuario..."
          autocomplete="off"
          maxlength="20"
          style="
            box-sizing:border-box;
            width:100%;
            padding:13px;
            border:1px solid #d9d3e3;
            border-radius:10px;
            font-size:16px;
            margin-bottom:12px;
          "
        >

        <div
          id="user-search-results"
          role="status"
          aria-live="polite"
          style="min-height:50px">
          <p>Escribe al menos 2 caracteres para buscar.</p>
        </div>

      </section>
    </div>

    <div class="account-menu" id="account-menu" hidden>
      <div class="account-menu-heading">
        <strong>${escapeHTML(displayName)}</strong>
        <span>${username ? "@" + escapeHTML(username) : "Mi cuenta"}</span>
      </div>

      <button type="button" id="menu-logout-button">
        Cerrar sesión
      </button>
    </div>
  `;

  welcomePanelHTML =
    document.getElementById("chat-main-panel").innerHTML;

  document
    .getElementById("logout-button")
    .addEventListener("click", handleLogout);

  document
    .getElementById("menu-logout-button")
    .addEventListener("click", handleLogout);

  document
    .getElementById("profile-button")
    .addEventListener("click", toggleAccountMenu);

  document
    .getElementById("new-chat-button")
    .addEventListener("click", openUserSearch);

  document
    .getElementById("welcome-new-chat")
    .addEventListener("click", openUserSearch);

  document
    .getElementById("close-user-search")
    .addEventListener("click", closeUserSearch);

  document
    .getElementById("user-search-modal")
    .addEventListener("click", event => {
      if (event.target.id === "user-search-modal") {
        closeUserSearch();
      }
    });

  document
    .getElementById("user-search-input")
    .addEventListener("input", handleUserSearch);

  document
    .getElementById("user-search-results")
    .addEventListener("click", handleUserSelection);

  document
    .getElementById("groups-button")
    .addEventListener("click", () => {
      setConversationFilter("groups");
    });

  document
    .getElementById("all-conversations-button")
    .addEventListener("click", () => {
      setConversationFilter("all");
    });

  document
    .getElementById("conversation-search")
    .addEventListener("input", handleConversationSearch);

  document
    .getElementById("conversation-list")
    .addEventListener("click", event => {
      const actionButton = event.target.closest(
        "[data-conversation-action]"
      );

      if (actionButton) {
        event.stopPropagation();

        if (actionButton.dataset.conversationAction === "hide") {
          hideConversationForMe(
            actionButton.dataset.conversationId
          );
        }

        return;
      }

      const clickedItem = event.target.closest(
        "[data-conversation-id]"
      );

      if (!clickedItem) return;

      const conversation = allConversations.find(
        chat => chat.id === clickedItem.dataset.conversationId
      );

      if (conversation) {
        openConversation(conversation);
      }
    });

  subscribeToGlobalUpdates();

  await loadConversations();
  await loadUnreadCounts();
}

// ==========================================
// 5. BÚSQUEDA DE USUARIOS
// ==========================================

function openUserSearch() {
  const modal = document.getElementById("user-search-modal");
  const input = document.getElementById("user-search-input");
  const results = document.getElementById("user-search-results");

  if (!modal || !input || !results) return;

  modal.hidden = false;
  modal.style.display = "flex";

  input.value = "";
  results.innerHTML =
    "<p>Escribe al menos 2 caracteres para buscar.</p>";

  selectedUserId = null;
  userSearchRequest++;

  input.focus();
}

function closeUserSearch() {
  const modal = document.getElementById("user-search-modal");

  if (!modal) return;

  modal.hidden = true;
  modal.style.display = "none";

  selectedUserId = null;
  userSearchRequest++;
}

async function handleUserSearch(event) {
  const term = event.target.value
    .trim()
    .replace(/^@/, "")
    .toLowerCase();

  const results = document.getElementById("user-search-results");

  if (!results || !currentUser) return;

  const requestNumber = ++userSearchRequest;

  selectedUserId = null;

  if (term.length < 2) {
    results.innerHTML =
      "<p>Escribe al menos 2 caracteres para buscar.</p>";
    return;
  }

  results.innerHTML = "<p>Buscando usuarios...</p>";

  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("id, username, display_name, avatar_url")
      .ilike("username", `%${term}%`)
      .order("username", { ascending: true })
      .limit(20);

    if (requestNumber !== userSearchRequest) return;

    if (error) throw error;

    const users = data || [];

    if (users.length === 0) {
      results.innerHTML = `
        <p>No encontramos usuarios con ese nombre.</p>
      `;
      return;
    }

    results.innerHTML = users.map(user => {
      const isCurrentUser = user.id === currentUser.id;
      const name = user.display_name || user.username;

      return `
        <button
          type="button"
          ${isCurrentUser ? "disabled" : `data-user-id="${escapeHTML(user.id)}"`}
          class="user-result-button"
          style="
            display:flex;
            align-items:center;
            gap:12px;
            width:100%;
            padding:12px 8px;
            margin-bottom:6px;
            border:0;
            border-bottom:1px solid #eee9f3;
            background:${isCurrentUser ? "rgba(121,82,199,.08)" : "transparent"};
            color:inherit;
            text-align:left;
            cursor:${isCurrentUser ? "default" : "pointer"};
            border-radius:8px;
            opacity:${isCurrentUser ? ".85" : "1"};
          ">

          <span class="conversation-avatar-fallback">
            ${escapeHTML(getInitial(name))}
          </span>

          <span style="
            display:flex;
            flex-direction:column;
            gap:3px;
            min-width:0;
          ">
            <strong>
              ${escapeHTML(name)}${isCurrentUser ? " (Tú)" : ""}
            </strong>

            <span style="font-size:13px;opacity:.7">
              @${escapeHTML(user.username)}
            </span>
          </span>

        </button>
      `;
    }).join("");

  } catch (error) {
    if (requestNumber !== userSearchRequest) return;

    console.error("Error buscando usuarios:", error);

    results.innerHTML = `
      <p>No se pudo completar la búsqueda.</p>
      <p style="font-size:13px;opacity:.7">
        ${escapeHTML(error.message || "Comprueba tu conexión.")}
      </p>
    `;
  }
}

// ==========================================
// 6. CREAR CONVERSACIÓN PRIVADA
// ==========================================

async function handleUserSelection(event) {
  const button = event.target.closest("[data-user-id]");

  if (!button || !currentUser) return;

  const userId = button.dataset.userId;

  if (!userId || userId === currentUser.id) return;
  if (selectedUserId) return;

  selectedUserId = userId;

  const results = document.getElementById("user-search-results");

  if (results) {
    results.innerHTML = "<p>Creando conversación...</p>";
  }

  try {
    const { data, error } = await supabaseClient.rpc(
      "create_conversation",
      {
        p_type: "private",
        p_name: null,
        p_member_ids: [userId]
      }
    );

    if (error) throw error;

    if (!data) {
      throw new Error(
        "Supabase no devolvió el identificador de la conversación."
      );
    }

    closeUserSearch();

    await loadConversations();

    const conversation = allConversations.find(
      item => item.id === data
    );

    if (conversation) {
      await openConversation(conversation);
    } else {
      showAppNotice("Conversación creada. Inténtalo de nuevo.");
    }

  } catch (error) {
    console.error("Error creando conversación:", error);

    selectedUserId = null;

    if (results) {
      results.innerHTML = `
        <p>No se pudo crear la conversación.</p>
        <p style="font-size:13px;opacity:.7">
          ${escapeHTML(error.message || "Inténtalo de nuevo.")}
        </p>
        <button type="button" data-user-id="${escapeHTML(userId)}">
          Intentar de nuevo
        </button>
      `;
    }
  }
}

// ==========================================
// 7. CARGAR CONVERSACIONES
// ==========================================

async function loadConversations(options = {}) {
  const list = document.getElementById("conversation-list");

  if (!list || !currentUser) return;

  const silent = options.silent === true;
  const requestNumber = ++conversationLoadRequest;

  if (!silent && allConversations.length === 0) {
    list.innerHTML = `
      <div class="empty-conversations">
        <div class="empty-icon">✉</div>
        <h3>Cargando conversaciones...</h3>
        <p>Un momento, por favor.</p>
      </div>
    `;
  }

  try {
    const { data, error } = await supabaseClient.rpc(
      "get_my_conversations"
    );

    if (error) throw error;

    const conversations = data || [];

    const detailedConversations = await Promise.all(
      conversations.map(async conversation => {
        const [membersResult, messagesResult] = await Promise.all([
          supabaseClient.rpc("get_conversation_members", {
            p_conversation_id: conversation.conversation_id
          }),

          supabaseClient.rpc("get_conversation_messages", {
            p_conversation_id: conversation.conversation_id,
            p_limit: 1,
            p_before: null
          })
        ]);

        if (membersResult.error) throw membersResult.error;
        if (messagesResult.error) throw messagesResult.error;

        const members = membersResult.data || [];
        const messages = messagesResult.data || [];

        const otherMember = members.find(
          member => member.user_id !== currentUser.id
        );

        const lastMessage = messages[0] || null;

        let title;
        let avatarUrl = "";

        if (conversation.conversation_type === "group") {
          title = conversation.conversation_name || "Grupo";
        } else {
          title =
            otherMember?.display_name ||
            (otherMember?.username
              ? "@" + otherMember.username
              : "Conversación privada");

          if (otherMember?.avatar_url) {
            avatarUrl = await resolveAvatarUrl(
              otherMember.avatar_url
            );
          }
        }

        return {
          id: conversation.conversation_id,
          type: conversation.conversation_type,
          title,
          username: otherMember?.username || "",
          avatarUrl,
          lastMessage,
          createdAt: conversation.created_at
        };
      })
    );

    if (
      requestNumber !== conversationLoadRequest ||
      !currentUser
    ) return;

    allConversations = detailedConversations.sort((a, b) => {
      const dateA = new Date(
        a.lastMessage?.created_at || a.createdAt
      ).getTime();

      const dateB = new Date(
        b.lastMessage?.created_at || b.createdAt
      ).getTime();

      return dateB - dateA;
    });

    renderConversationList();

    if (options.refreshUnread !== false) {
      await loadUnreadCounts();
    }

  } catch (error) {
    console.error("Error cargando conversaciones:", error);

    if (requestNumber !== conversationLoadRequest) return;

    if (silent && allConversations.length > 0) {
      return;
    }

    list.innerHTML = `
      <div class="empty-conversations">
        <div class="empty-icon">!</div>
        <h3>No se pudieron cargar</h3>
        <p>${escapeHTML(error.message || "Comprueba tu conexión.")}</p>
        <button type="button" id="retry-conversations">
          Reintentar
        </button>
      </div>
    `;

    document
      .getElementById("retry-conversations")
      ?.addEventListener("click", () => loadConversations());
  }
}

// ==========================================
// 8. RESOLVER AVATAR
// ==========================================

async function resolveAvatarUrl(avatarUrl) {
  if (!avatarUrl) return "";

  if (/^https?:\/\//i.test(avatarUrl)) {
    return avatarUrl;
  }

  const path = avatarUrl.replace(/^avatars\//, "");

  const { data, error } = await supabaseClient
    .storage
    .from("avatars")
    .createSignedUrl(path, 3600);

  if (error) {
    console.warn("No se pudo cargar un avatar:", error);
    return "";
  }

  return data?.signedUrl || "";
}

// ==========================================
// 9. MENSAJES SIN LEER
// ==========================================

async function loadUnreadCounts() {
  if (!currentUser) return;

  const requestNumber = ++unreadLoadRequest;

  try {
    const { data, error } = await supabaseClient.rpc(
      "get_unread_counts"
    );

    if (error) throw error;

    if (
      requestNumber !== unreadLoadRequest ||
      !currentUser
    ) return;

    const counts = {};
    let total = 0;

    (data || []).forEach(item => {
      const count = Number(item.unread_count || 0);

      if (count > 0) {
        counts[item.conversation_id] = count;
        total += count;
      }
    });

    unreadCounts = counts;
    totalUnreadCount = total;

    renderUnreadIndicators();

  } catch (error) {
    console.error(
      "Error cargando mensajes sin leer:",
      error
    );
  }
}

function renderUnreadIndicators() {
  const badge = document.getElementById("global-unread-badge");

  if (badge) {
    badge.textContent =
      totalUnreadCount > 99 ? "99+" : String(totalUnreadCount);

    badge.hidden = totalUnreadCount <= 0;
  }

  renderConversationList();
}

async function markConversationRead(conversationId) {
  if (!currentUser || !conversationId) return;

  try {
    const { error } = await supabaseClient.rpc(
      "mark_conversation_read",
      {
        p_conversation_id: conversationId
      }
    );

    if (error) throw error;

    await loadUnreadCounts();

  } catch (error) {
    console.error(
      "Error marcando conversación como leída:",
      error
    );
  }
}

// ==========================================
// 10. DIBUJAR LISTA DE CONVERSACIONES
// ==========================================

function renderConversationList() {
  const list = document.getElementById("conversation-list");

  if (!list) return;

  let filtered = [...allConversations];

  if (activeConversationFilter === "groups") {
    filtered = filtered.filter(
      conversation => conversation.type === "group"
    );
  }

  if (conversationSearchTerm) {
    const term = conversationSearchTerm.toLowerCase();

    filtered = filtered.filter(conversation => {
      return (
        conversation.title.toLowerCase().includes(term) ||
        conversation.username.toLowerCase().includes(term) ||
        (conversation.lastMessage?.content || "")
          .toLowerCase()
          .includes(term)
      );
    });
  }

  if (filtered.length === 0) {
    let heading;
    let description;

    if (allConversations.length === 0) {
      heading = "Tu espacio está listo";
      description =
        "Cuando tengas conversaciones, aparecerán aquí.";
    } else if (conversationSearchTerm) {
      heading = "No encontramos resultados";
      description = "Prueba con otro nombre o palabra.";
    } else {
      heading = "Todavía no hay grupos";
      description =
        "Cuando formes parte de un grupo, aparecerá aquí.";
    }

    list.innerHTML = `
      <div class="empty-conversations">
        <div class="empty-icon">✉</div>
        <h3>${escapeHTML(heading)}</h3>
        <p>${escapeHTML(description)}</p>
      </div>
    `;

    return;
  }

  list.innerHTML = filtered.map(conversation => {
    const initial = getInitial(conversation.title);

    const avatar = conversation.avatarUrl
      ? `
        <img
          class="conversation-avatar-image"
          src="${escapeHTML(conversation.avatarUrl)}"
          alt=""
          loading="lazy"
        >
      `
      : `
        <span class="conversation-avatar-fallback">
          ${escapeHTML(initial)}
        </span>
      `;

    const preview = conversation.lastMessage
      ? conversation.lastMessage.content
      : "Sin mensajes todavía";

    const date = conversation.lastMessage
      ? formatConversationDate(conversation.lastMessage.created_at)
      : formatConversationDate(conversation.createdAt);

    const selected =
      activeConversation?.id === conversation.id ? "active" : "";

    const unread = unreadCounts[conversation.id] || 0;

    return `
      <article
        class="conversation-item ${selected}"
        data-conversation-id="${escapeHTML(conversation.id)}"
        tabindex="0"
        role="button"
        aria-label="Abrir conversación con ${escapeHTML(conversation.title)}">

        <div class="conversation-avatar">
          ${avatar}
        </div>

        <div class="conversation-item-content">
          <div class="conversation-item-top">
            <strong>${escapeHTML(conversation.title)}</strong>
            <time>${escapeHTML(date)}</time>
          </div>

          <div class="conversation-item-bottom">
            <span>${escapeHTML(
              conversation.type === "group"
                ? "Grupo · " + preview
                : preview
            )}</span>

            ${
              unread > 0
                ? `
                  <span
                    class="conversation-unread-badge"
                    aria-label="${unread} mensajes sin leer">
                    ${unread > 99 ? "99+" : unread}
                  </span>
                `
                : ""
            }
          </div>
        </div>

        <button
          type="button"
          class="conversation-action-button"
          data-conversation-action="hide"
          data-conversation-id="${escapeHTML(conversation.id)}"
          aria-label="Eliminar conversación de mi lista"
          title="Eliminar de mi lista">
          ⋯
        </button>

      </article>
    `;
  }).join("");
}

// ==========================================
// 11. ABRIR CONVERSACIÓN
// ==========================================

async function openConversation(conversation) {
  if (!conversation || !currentUser) return;

  stopActiveChatPolling();

  activeConversation = conversation;
  lastRenderedMessageId = null;

  messageLoadRequest++;

  const panel = document.getElementById("chat-main-panel");

  if (!panel) return;

  document.body.classList.add("chat-view-open");

  renderConversationList();

  panel.innerHTML = `
    <section class="chat-window">

      <header class="chat-window-header">

        <button
          type="button"
          class="chat-back-button"
          id="chat-back-button"
          aria-label="Volver a conversaciones">
          ←
        </button>

        <div class="chat-window-avatar">
          ${
            conversation.avatarUrl
              ? `<img src="${escapeHTML(conversation.avatarUrl)}" alt="">`
              : escapeHTML(getInitial(conversation.title))
          }
        </div>

        <div class="chat-window-contact">
          <strong>${escapeHTML(conversation.title)}</strong>
          <span>
            ${conversation.type === "group"
              ? "Grupo"
              : conversation.username
                ? "@" + escapeHTML(conversation.username)
                : "Conversación privada"}
          </span>
        </div>

        <div class="chat-options-wrapper">
          <button
            type="button"
            id="chat-options-button"
            class="chat-options-button"
            aria-label="Opciones de conversación"
            title="Opciones">
            ⋯
          </button>

          <div
            id="chat-options-menu"
            class="chat-options-menu"
            hidden>

            <button
              type="button"
              id="clear-chat-button">
              Vaciar chat
            </button>

            <button
              type="button"
              id="hide-chat-button">
              Eliminar conversación de mi lista
            </button>

          </div>
        </div>

      </header>

      <div
        class="chat-messages"
        id="chat-messages"
        aria-live="polite">
        <p class="chat-loading">Cargando mensajes...</p>
      </div>

      <form class="chat-composer" id="chat-composer">

        <textarea
          id="chat-message-input"
          placeholder="Escribe un mensaje..."
          maxlength="5000"
          rows="1"
          required
        ></textarea>

        <button
          type="submit"
          id="chat-send-button"
          aria-label="Enviar mensaje">
          ➤
        </button>

      </form>

      <p class="chat-send-status" id="chat-send-status" role="status"></p>

    </section>
  `;

  document
    .getElementById("chat-back-button")
    .addEventListener("click", closeConversation);

  document
    .getElementById("chat-composer")
    .addEventListener("submit", handleSendMessage);

  document
    .getElementById("chat-options-button")
    .addEventListener("click", toggleChatOptions);

  document
    .getElementById("clear-chat-button")
    .addEventListener("click", clearActiveConversation);

  document
    .getElementById("hide-chat-button")
    .addEventListener("click", () => {
      hideConversationForMe(conversation.id);
    });

  document
    .getElementById("chat-messages")
    .addEventListener("click", handleMessageAction);

  const input = document.getElementById("chat-message-input");

  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      document.getElementById("chat-composer").requestSubmit();
    }
  });

  const loaded = await loadConversationMessages();

  if (
    loaded &&
    activeConversation &&
    activeConversation.id === conversation.id
  ) {
    await markConversationRead(conversation.id);
  }

  if (
    activeConversation &&
    activeConversation.id === conversation.id
  ) {
    startActiveChatPolling();
  }
}

// ==========================================
// 12. OPCIONES DE CONVERSACIÓN
// ==========================================

function toggleChatOptions() {
  const menu = document.getElementById("chat-options-menu");

  if (!menu) return;

  menu.hidden = !menu.hidden;
}

async function clearActiveConversation() {
  if (!activeConversation) return;

  const conversationId = activeConversation.id;

  const confirmed = window.confirm(
    "¿Vaciar este chat para tu cuenta? Los mensajes no se borrarán para la otra persona."
  );

  if (!confirmed) return;

  const button = document.getElementById("clear-chat-button");

  if (button) button.disabled = true;

  try {
    const { error } = await supabaseClient.rpc(
      "clear_conversation",
      {
        p_conversation_id: conversationId
      }
    );

    if (error) throw error;

    const menu = document.getElementById("chat-options-menu");

    if (menu) menu.hidden = true;

    await loadConversationMessages();
    await markConversationRead(conversationId);
    await loadConversations({ silent: true });

    showAppNotice("Chat vaciado para tu cuenta.");

  } catch (error) {
    console.error("Error vaciando conversación:", error);

    showAppNotice(
      "No se pudo vaciar el chat: " +
      (error.message || "Inténtalo de nuevo.")
    );

  } finally {
    if (button) button.disabled = false;
  }
}

async function hideConversationForMe(conversationId) {
  if (!conversationId || !currentUser) return;

  const confirmed = window.confirm(
    "¿Eliminar esta conversación de tu lista? No se borrará para la otra persona y podrá reaparecer si recibes un mensaje nuevo."
  );

  if (!confirmed) return;

  try {
    const { error } = await supabaseClient.rpc(
      "hide_conversation",
      {
        p_conversation_id: conversationId
      }
    );

    if (error) throw error;

    if (activeConversation?.id === conversationId) {
      closeConversation();
    }

    await loadConversations();
    await loadUnreadCounts();

    showAppNotice("Conversación eliminada de tu lista.");

  } catch (error) {
    console.error("Error ocultando conversación:", error);

    showAppNotice(
      "No se pudo eliminar de tu lista: " +
      (error.message || "Inténtalo de nuevo.")
    );
  }
}

// ==========================================
// 13. CERRAR CONVERSACIÓN
// ==========================================

function closeConversation() {
  stopActiveChatPolling();

  activeConversation = null;
  lastRenderedMessageId = null;

  messageLoadRequest++;

  document.body.classList.remove("chat-view-open");

  const panel = document.getElementById("chat-main-panel");

  if (panel) {
    panel.innerHTML = welcomePanelHTML;
  }

  renderConversationList();

  document
    .getElementById("welcome-new-chat")
    ?.addEventListener("click", openUserSearch);
}

// ==========================================
// 14. CARGAR HISTORIAL DE MENSAJES
// ==========================================

async function loadConversationMessages() {
  if (!activeConversation) return false;

  const conversationId = activeConversation.id;
  const requestNumber = ++messageLoadRequest;

  const container = document.getElementById("chat-messages");

  if (!container) return false;

  try {
    const { data, error } = await supabaseClient.rpc(
      "get_conversation_messages",
      {
        p_conversation_id: conversationId,
        p_limit: 100,
        p_before: null
      }
    );

    if (error) throw error;

    if (
      requestNumber !== messageLoadRequest ||
      !activeConversation ||
      activeConversation.id !== conversationId
    ) return false;

    const messages = (data || []).slice().reverse();

    renderMessages(messages);

    return true;

  } catch (error) {
    console.error("Error cargando mensajes:", error);

    if (
      requestNumber === messageLoadRequest &&
      container.isConnected
    ) {
      container.innerHTML = `
        <div class="chat-error">
          <p>No se pudieron cargar los mensajes.</p>
          <button type="button" id="retry-messages">
            Reintentar
          </button>
        </div>
      `;

      document
        .getElementById("retry-messages")
        ?.addEventListener("click", loadConversationMessages);
    }

    return false;
  }
}

// ==========================================
// 15. MOSTRAR Y ELIMINAR MENSAJES
// ==========================================

function getMessageFingerprint(message) {
  if (!message) return null;

  return message.message_id ||
    message.id ||
    (
      String(message.created_at || "") +
      "|" +
      String(message.sender_id || "") +
      "|" +
      String(message.content || "")
    );
}

function renderMessages(messages) {
  const container = document.getElementById("chat-messages");

  if (!container) return;

  if (!messages || messages.length === 0) {
    lastRenderedMessageId = null;

    container.innerHTML = `
      <div class="chat-empty">
        <div class="empty-icon">✉</div>
        <h3>Esta conversación está vacía</h3>
        <p>Envía el primer mensaje para comenzar.</p>
      </div>
    `;

    return;
  }

  const latestMessage = messages[messages.length - 1];

  lastRenderedMessageId =
    getMessageFingerprint(latestMessage);

  container.innerHTML = messages.map(message => {
    const ownMessage = message.sender_id === currentUser.id;

    const messageId = message.message_id || message.id || "";

    return `
      <article
        class="message-row ${ownMessage ? "own-message" : "received-message"}"
        data-message-id="${escapeHTML(messageId)}">

        <div class="message-bubble">
          <p>${escapeHTML(message.content)}</p>

          <time>
            ${escapeHTML(formatMessageTime(message.created_at))}
            ${message.edited_at ? " · Editado" : ""}
          </time>

          ${
            messageId
              ? `
                <button
                  type="button"
                  class="message-delete-button"
                  data-delete-message-id="${escapeHTML(messageId)}"
                  aria-label="Eliminar este mensaje solo para mí"
                  title="Eliminar para mí">
                  Eliminar
                </button>
              `
              : ""
          }
        </div>

      </article>
    `;
  }).join("");

  container.scrollTop = container.scrollHeight;
}

async function handleMessageAction(event) {
  const button = event.target.closest(
    "[data-delete-message-id]"
  );

  if (!button) return;

  event.stopPropagation();

  const messageId = button.dataset.deleteMessageId;

  if (!messageId || messageId.startsWith("pending-")) return;

  const confirmed = window.confirm(
    "¿Eliminar este mensaje solo para ti? La otra persona seguirá viéndolo."
  );

  if (!confirmed) return;

  button.disabled = true;

  try {
    const { error } = await supabaseClient.rpc(
      "delete_message_for_me",
      {
        p_message_id: messageId
      }
    );

    if (error) throw error;

    await loadConversationMessages();

    if (activeConversation) {
      await markConversationRead(activeConversation.id);
    }

    await loadConversations({ silent: true });

    showAppNotice("Mensaje eliminado para tu cuenta.");

  } catch (error) {
    console.error("Error eliminando mensaje:", error);

    button.disabled = false;

    showAppNotice(
      "No se pudo eliminar el mensaje: " +
      (error.message || "Inténtalo de nuevo.")
    );
  }
}

// ==========================================
// 16. ENVIAR MENSAJE
// ==========================================

async function handleSendMessage(event) {
  event.preventDefault();

  if (!activeConversation || !currentUser) return;
  if (sendingMessage) return;

  const input = document.getElementById("chat-message-input");
  const button = document.getElementById("chat-send-button");
  const status = document.getElementById("chat-send-status");
  const container = document.getElementById("chat-messages");

  if (!input || !button || !status || !container) return;

  const content = input.value.trim();

  if (!content) return;

  if (content.length > 5000) {
    status.textContent = "El mensaje es demasiado largo.";
    return;
  }

  const conversationId = activeConversation.id;
  const temporaryId =
    "pending-" + Date.now() + "-" + Math.random().toString(36).slice(2);

  sendingMessage = true;

  const emptyMessage = container.querySelector(".chat-empty");

  if (emptyMessage) {
    container.innerHTML = "";
  }

  const messageElement = document.createElement("article");

  messageElement.className = "message-row own-message";
  messageElement.dataset.messageId = temporaryId;

  messageElement.innerHTML = `
    <div class="message-bubble">
      <p>${escapeHTML(content)}</p>
      <time>Enviando...</time>
    </div>
  `;

  container.appendChild(messageElement);
  container.scrollTop = container.scrollHeight;

  input.value = "";
  button.disabled = true;
  status.textContent = "Enviando...";

  try {
    const { error } = await supabaseClient.rpc(
      "send_message",
      {
        p_conversation_id: conversationId,
        p_content: content
      }
    );

    if (error) throw error;

    if (
      !activeConversation ||
      activeConversation.id !== conversationId
    ) return;

    status.textContent = "Enviado";

    await loadConversationMessages();
    await markConversationRead(conversationId);
    await loadConversations({ silent: true });

    input.focus();

    setTimeout(() => {
      const currentStatus =
        document.getElementById("chat-send-status");

      if (currentStatus) {
        currentStatus.textContent = "";
      }
    }, 1200);

  } catch (error) {
    console.error("Error enviando mensaje:", error);

    messageElement.remove();

    if (!input.value.trim()) {
      input.value = content;
    }

    status.textContent =
      "No se pudo enviar: " +
      (error.message || "Inténtalo de nuevo.");

    if (container.children.length === 0) {
      container.innerHTML = `
        <div class="chat-empty">
          <div class="empty-icon">✉</div>
          <h3>Esta conversación está vacía</h3>
          <p>Envía el primer mensaje para comenzar.</p>
        </div>
      `;
    }

  } finally {
    sendingMessage = false;

    if (button.isConnected) {
      button.disabled = false;
    }
  }
}

// ==========================================
// 17. ESTADO VISIBLE DE REALTIME
// ==========================================

function setRealtimeStatus(state, detail = "") {
  const statusElement = document.getElementById("realtime-status");
  const textElement = document.getElementById("realtime-status-text");

  if (!statusElement || !textElement) return;

  if (realtimeStatusTimer) {
    clearTimeout(realtimeStatusTimer);
    realtimeStatusTimer = null;
  }

  statusElement.dataset.state = state;

  const labels = {
    connecting: "Conectando...",
    connected: "En tiempo real",
    event: "Mensaje detectado",
    error: "Error de conexión",
    timeout: "Tiempo agotado",
    closed: "Conexión cerrada"
  };

  textElement.textContent = detail || labels[state] || state;

  console.log("ChatG9 Realtime:", state, detail);
}

function showRealtimeEvent() {
  setRealtimeStatus("event");

  realtimeStatusTimer = setTimeout(() => {
    if (globalRealtimeChannel) {
      setRealtimeStatus("connected");
    }
  }, 2500);
}

// ==========================================
// 18. ACTUALIZACIÓN EN TIEMPO REAL
// ==========================================

function subscribeToGlobalUpdates() {
  removeRealtimeSubscription();

  if (!currentUser) return;

  setRealtimeStatus("connecting");

  console.log(
    "Iniciando Realtime para la sesión actual."
  );

  globalRealtimeChannel = supabaseClient
    .channel("chatg9-global-" + currentUser.id)

    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages"
      },
      async payload => {
        console.log(
          "ChatG9 recibió un evento de mensaje:",
          payload
        );

        const message = payload.new;

        if (!message) {
          console.warn("El evento no contiene un mensaje.");
          return;
        }

        showRealtimeEvent();

        if (
          activeConversation &&
          activeConversation.id === message.conversation_id
        ) {
          console.log(
            "El mensaje pertenece a la conversación abierta."
          );

          const loaded = await loadConversationMessages();

          if (loaded && activeConversation) {
            await markConversationRead(message.conversation_id);
          }

        } else {
          await loadUnreadCounts();
        }

        await loadConversations({ silent: true });
      }
    )

    .subscribe(status => {
      console.log("Estado de actualización:", status);

      if (status === "SUBSCRIBED") {
        setRealtimeStatus("connected");
      }

      if (status === "CHANNEL_ERROR") {
        setRealtimeStatus("error");

        console.error(
          "Error conectando con las actualizaciones en tiempo real."
        );
      }

      if (status === "TIMED_OUT") {
        setRealtimeStatus("timeout");

        console.warn(
          "La conexión de tiempo real tardó demasiado en responder."
        );
      }

      if (status === "CLOSED") {
        setRealtimeStatus("closed");
      }
    });
}

// ==========================================
// 19. RESPALDO AUTOMÁTICO DE ACTUALIZACIÓN
// ==========================================

function startActiveChatPolling() {
  stopActiveChatPolling();

  if (!activeConversation || !currentUser) return;

  console.log(
    "Comprobación automática de mensajes activada."
  );

  activeChatPollingTimer = setInterval(() => {
    checkForLatestMessage();
  }, 4000);
}

function stopActiveChatPolling() {
  if (activeChatPollingTimer) {
    clearInterval(activeChatPollingTimer);
    activeChatPollingTimer = null;
  }

  checkingLatestMessage = false;
}

async function checkForLatestMessage() {
  if (!activeConversation || !currentUser) return;
  if (checkingLatestMessage) return;

  const conversationId = activeConversation.id;

  checkingLatestMessage = true;

  try {
    const { data, error } = await supabaseClient.rpc(
      "get_conversation_messages",
      {
        p_conversation_id: conversationId,
        p_limit: 1,
        p_before: null
      }
    );

    if (error) throw error;

    if (
      !activeConversation ||
      activeConversation.id !== conversationId
    ) {
      return;
    }

    const latestMessage = data?.[0] || null;

    const latestFingerprint =
      getMessageFingerprint(latestMessage);

    if (latestFingerprint !== lastRenderedMessageId) {
      console.log(
        "ChatG9 detectó un mensaje nuevo mediante la comprobación automática."
      );

      showRealtimeEvent();

      const loaded = await loadConversationMessages();

      if (loaded && activeConversation) {
        await markConversationRead(conversationId);
      }

      await loadConversations({ silent: true });
    }

  } catch (error) {
    console.error(
      "Error en la comprobación automática de mensajes:",
      error
    );

  } finally {
    checkingLatestMessage = false;
  }
}

// ==========================================
// 20. ELIMINAR SUSCRIPCIÓN REALTIME
// ==========================================

function removeRealtimeSubscription() {
  if (realtimeStatusTimer) {
    clearTimeout(realtimeStatusTimer);
    realtimeStatusTimer = null;
  }

  if (globalRealtimeChannel) {
    supabaseClient.removeChannel(globalRealtimeChannel);
    globalRealtimeChannel = null;
  }
}

// ==========================================
// 21. FILTROS Y BÚSQUEDA
// ==========================================

function setConversationFilter(filter) {
  activeConversationFilter = filter;

  document
    .getElementById("all-conversations-button")
    ?.classList.toggle("active", filter === "all");

  document
    .getElementById("groups-button")
    ?.classList.toggle("active", filter === "groups");

  renderConversationList();
}

function handleConversationSearch(event) {
  conversationSearchTerm = event.target.value.trim();
  renderConversationList();
}

// ==========================================
// 22. FECHAS E INICIALES
// ==========================================

function getInitial(value) {
  return String(value || "U")
    .trim()
    .charAt(0)
    .toUpperCase() || "U";
}

function formatConversationDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();

  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString("es", {
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) return "Ayer";

  return date.toLocaleDateString("es", {
    day: "2-digit",
    month: "short"
  });
}

function formatMessageTime(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString("es", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

// ==========================================
// 23. MENÚ DE CUENTA Y AVISOS
// ==========================================

function toggleAccountMenu() {
  const menu = document.getElementById("account-menu");

  if (!menu) return;

  menu.hidden = !menu.hidden;
}

function showAppNotice(message) {
  const notice = document.getElementById("app-notice");

  if (!notice) return;

  notice.textContent = message;
  notice.classList.add("visible");

  if (notice._hideTimer) {
    clearTimeout(notice._hideTimer);
  }

  notice._hideTimer = setTimeout(() => {
    notice.classList.remove("visible");
  }, 3500);
}

function showNewChatNotice() {
  openUserSearch();
}

// ==========================================
// 24. CERRAR SESIÓN
// ==========================================

async function handleLogout() {
  stopActiveChatPolling();
  removeRealtimeSubscription();

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    showAppNotice(
      "No se pudo cerrar sesión. Inténtalo de nuevo."
    );

    console.error("Error al cerrar sesión:", error);
    return;
  }

  currentUser = null;
  allConversations = [];
  activeConversation = null;
  selectedUserId = null;
  lastRenderedMessageId = null;

  unreadCounts = {};
  totalUnreadCount = 0;
  unreadLoadRequest++;

  messageLoadRequest++;
  conversationLoadRequest++;

  document.body.classList.remove("chat-view-open");

  renderAuthScreen("login");
}

// ==========================================
// 25. PROTEGER TEXTO HTML
// ==========================================

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => {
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
// 26. INICIAR APLICACIÓN
// ==========================================

async function startApp() {
  const app = document.getElementById("app");

  try {
    const {
      data: { session },
      error
    } = await supabaseClient.auth.getSession();

    if (error) throw error;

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
          <p>
            Comprueba la conexión e inténtalo de nuevo.
          </p>
        </section>
      </main>
    `;
  }
}

// ==========================================
// 27. EJECUTAR
// ==========================================

document.addEventListener(
  "DOMContentLoaded",
  startApp
);


// ==========================================
// 28. SELECCIÓN MÚLTIPLE DE CONVERSACIONES
// ==========================================

let selectedConversationIds = new Set();
let conversationSelectionMode = false;

let conversationLongPressTimer = null;
let conversationLongPressTriggered = false;
let suppressNextConversationClick = false;

const CONVERSATION_LONG_PRESS_DELAY = 550;

// Guardamos las funciones originales.
const originalRenderConversationList = renderConversationList;
const originalRenderSignedInScreen = renderSignedInScreen;

// ==========================================
// 28.1. PREPARAR LA INTERFAZ DE SELECCIÓN
// ==========================================

function ensureConversationSelectionUI() {
  const list = document.getElementById("conversation-list");

  if (!list) return;

  let toolbar = document.getElementById(
    "conversation-selection-toolbar"
  );

  if (!toolbar) {
    toolbar = document.createElement("div");

    toolbar.id = "conversation-selection-toolbar";

    toolbar.style.cssText = `
      display:none;
      align-items:center;
      justify-content:space-between;
      flex-wrap:wrap;
      gap:10px;
      padding:12px;
      margin-bottom:10px;
      border-radius:12px;
      background:var(--primary-light, #EEE7FA);
      color:var(--text, #292532);
    `;

    toolbar.innerHTML = `
      <strong id="conversation-selection-count">
        0 seleccionadas
      </strong>

      <div style="
        display:flex;
        align-items:center;
        gap:8px;
      ">

        <button
          type="button"
          id="cancel-conversation-selection"
          style="
            border:0;
            background:transparent;
            color:inherit;
            padding:9px;
            cursor:pointer;
            font-weight:600;
          ">
          Cancelar
        </button>

        <button
          type="button"
          id="delete-selected-conversations"
          style="
            border:0;
            border-radius:9px;
            padding:9px 13px;
            background:var(--primary, #7952C7);
            color:white;
            cursor:pointer;
            font-weight:600;
          ">
          Eliminar
        </button>

      </div>
    `;

    list.parentNode.insertBefore(toolbar, list);

    document
      .getElementById("cancel-conversation-selection")
      .addEventListener("click", cancelConversationSelection);

    document
      .getElementById("delete-selected-conversations")
      .addEventListener("click", deleteSelectedConversations);
  }

  updateConversationSelectionUI();
}

// ==========================================
// 28.2. ACTUALIZAR LA SELECCIÓN VISUAL
// ==========================================

function updateConversationSelectionUI() {
  const toolbar = document.getElementById(
    "conversation-selection-toolbar"
  );

  const count = document.getElementById(
    "conversation-selection-count"
  );

  const deleteButton = document.getElementById(
    "delete-selected-conversations"
  );

  if (toolbar) {
    toolbar.style.display = conversationSelectionMode
      ? "flex"
      : "none";
  }

  if (count) {
    const total = selectedConversationIds.size;

    count.textContent =
      total === 1
        ? "1 conversación seleccionada"
        : total + " conversaciones seleccionadas";
  }

  if (deleteButton) {
    deleteButton.disabled = selectedConversationIds.size === 0;

    deleteButton.style.opacity =
      selectedConversationIds.size === 0 ? ".5" : "1";
  }

  document
    .querySelectorAll("#conversation-list [data-conversation-id]")
    .forEach(item => {
      const selected = selectedConversationIds.has(
        item.dataset.conversationId
      );

      item.classList.toggle("conversation-selected", selected);

      item.setAttribute(
        "aria-pressed",
        selected ? "true" : "false"
      );

      item.style.background = selected
        ? "var(--primary-light, #EEE7FA)"
        : "";

      item.style.outline = selected
        ? "2px solid var(--primary, #7952C7)"
        : "";

      item.style.outlineOffset = selected ? "-2px" : "";
    });
}

// ==========================================
// 28.3. INICIAR Y CANCELAR SELECCIÓN
// ==========================================

function startConversationSelection(conversationId) {
  if (!conversationId) return;

  conversationSelectionMode = true;
  selectedConversationIds.add(conversationId);

  updateConversationSelectionUI();
}

function toggleConversationSelection(conversationId) {
  if (!conversationId) return;

  if (selectedConversationIds.has(conversationId)) {
    selectedConversationIds.delete(conversationId);
  } else {
    selectedConversationIds.add(conversationId);
  }

  if (selectedConversationIds.size === 0) {
    conversationSelectionMode = false;
  }

  updateConversationSelectionUI();
}

function cancelConversationSelection() {
  clearTimeout(conversationLongPressTimer);

  conversationLongPressTimer = null;
  conversationLongPressTriggered = false;
  suppressNextConversationClick = false;

  selectedConversationIds.clear();
  conversationSelectionMode = false;

  updateConversationSelectionUI();
}

// ==========================================
// 28.4. DETECTAR PULSACIÓN PROLONGADA
// ==========================================

function setupConversationSelectionEvents() {
  const list = document.getElementById("conversation-list");

  if (!list || list.dataset.selectionEventsReady === "true") {
    return;
  }

  list.dataset.selectionEventsReady = "true";

  list.addEventListener("pointerdown", event => {
    if (!event.isPrimary) return;

    const item = event.target.closest(
      "[data-conversation-id]"
    );

    if (!item) return;

    if (conversationSelectionMode) return;

    conversationLongPressTriggered = false;

    clearTimeout(conversationLongPressTimer);

    const conversationId = item.dataset.conversationId;

    conversationLongPressTimer = setTimeout(() => {
      conversationLongPressTriggered = true;
      suppressNextConversationClick = true;

      startConversationSelection(conversationId);
    }, CONVERSATION_LONG_PRESS_DELAY);
  });

  document.addEventListener("pointerup", () => {
    clearTimeout(conversationLongPressTimer);
    conversationLongPressTimer = null;
  }, true);

  document.addEventListener("pointercancel", () => {
    clearTimeout(conversationLongPressTimer);
    conversationLongPressTimer = null;
  }, true);

  // Evitar que el menú contextual interfiera con
  // la pulsación prolongada en dispositivos táctiles.
  list.addEventListener("contextmenu", event => {
    if (conversationSelectionMode) {
      event.preventDefault();
    }
  });

  // Capturamos los clics antes del controlador original.
  list.addEventListener("click", event => {
    const item = event.target.closest(
      "[data-conversation-id]"
    );

    if (suppressNextConversationClick) {
      suppressNextConversationClick = false;

      event.preventDefault();
      event.stopImmediatePropagation();

      return;
    }

    if (!conversationSelectionMode || !item) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    toggleConversationSelection(
      item.dataset.conversationId
    );

  }, true);

  // Cancelar la selección con Escape.
  document.addEventListener("keydown", event => {
    if (
      event.key === "Escape" &&
      conversationSelectionMode
    ) {
      cancelConversationSelection();
    }
  });
}

// ==========================================
// 28.5. ELIMINAR VARIAS CONVERSACIONES
// ==========================================

async function deleteSelectedConversations() {
  if (!currentUser) return;

  const conversationIds = [
    ...selectedConversationIds
  ];

  if (conversationIds.length === 0) return;

  const confirmed = window.confirm(
    conversationIds.length === 1
      ? "¿Eliminar esta conversación de tu lista? No se borrará para la otra persona."
      : "¿Eliminar las " + conversationIds.length +
        " conversaciones seleccionadas de tu lista? No se borrarán para las otras personas."
  );

  if (!confirmed) return;

  const button = document.getElementById(
    "delete-selected-conversations"
  );

  if (button) {
    button.disabled = true;
    button.textContent = "Eliminando...";
  }

  const successfulIds = [];
  const failedIds = [];

  try {
    for (const conversationId of conversationIds) {
      try {
        const { error } = await supabaseClient.rpc(
          "hide_conversation",
          {
            p_conversation_id: conversationId
          }
        );

        if (error) throw error;

        successfulIds.push(conversationId);

      } catch (error) {
        console.error(
          "No se pudo ocultar la conversación:",
          conversationId,
          error
        );

        failedIds.push(conversationId);
      }
    }

    // Si el chat abierto estaba seleccionado,
    // también lo cerramos.
    if (
      activeConversation &&
      successfulIds.includes(activeConversation.id)
    ) {
      closeConversation();
    }

    // Conservamos seleccionadas las que fallaron.
    selectedConversationIds = new Set(failedIds);

    conversationSelectionMode = failedIds.length > 0;

    await loadConversations();

    if (failedIds.length === 0) {
      showAppNotice(
        successfulIds.length === 1
          ? "Conversación eliminada de tu lista."
          : successfulIds.length +
            " conversaciones eliminadas de tu lista."
      );

    } else {
      showAppNotice(
        successfulIds.length +
        " eliminadas. No se pudieron eliminar " +
        failedIds.length +
        ". Puedes volver a intentarlo."
      );
    }

  } catch (error) {
    console.error(
      "Error eliminando conversaciones seleccionadas:",
      error
    );

    showAppNotice(
      "Ocurrió un error al actualizar las conversaciones."
    );

  } finally {
    if (button && button.isConnected) {
      button.disabled = false;
      button.textContent = "Eliminar";
    }

    updateConversationSelectionUI();
  }
}

// ==========================================
// 28.6. ACTUALIZAR LA LISTA ORIGINAL
// ==========================================

renderConversationList = function() {
  originalRenderConversationList();

  ensureConversationSelectionUI();

  // Quitamos los botones individuales de tres puntos.
  document
    .querySelectorAll(
      "#conversation-list .conversation-action-button"
    )
    .forEach(button => button.remove());

  updateConversationSelectionUI();
};

// ==========================================
// 28.7. PREPARAR EVENTOS AL INICIAR SESIÓN
// ==========================================

renderSignedInScreen = async function(user) {
  cancelConversationSelection();

  await originalRenderSignedInScreen(user);

  ensureConversationSelectionUI();
  setupConversationSelectionEvents();
};

// ==========================================
// FIN DE SELECCIÓN MÚLTIPLE
// ==========================================


// ==========================================
// 29. SELECCIÓN MÚLTIPLE DE MENSAJES
// ==========================================

let selectedMessageIds = new Set();
let messageSelectionMode = false;

let messageLongPressTimer = null;
let suppressNextMessageClick = false;

const MESSAGE_LONG_PRESS_DELAY = 550;

// Guardamos las funciones originales.
const originalRenderMessages = renderMessages;
const originalOpenConversation = openConversation;

// ==========================================
// 29.1. PREPARAR LA BARRA DE SELECCIÓN
// ==========================================

function ensureMessageSelectionUI() {
  const container = document.getElementById("chat-messages");

  if (!container) return;

  let toolbar = document.getElementById(
    "message-selection-toolbar"
  );

  if (!toolbar) {
    toolbar = document.createElement("div");

    toolbar.id = "message-selection-toolbar";

    toolbar.style.cssText = `
      display:none;
      align-items:center;
      justify-content:space-between;
      flex-wrap:wrap;
      gap:10px;
      padding:12px;
      margin:10px 0;
      border-radius:12px;
      background:var(--primary-light, #EEE7FA);
      color:var(--text, #292532);
    `;

    toolbar.innerHTML = `
      <strong id="message-selection-count">
        0 mensajes seleccionados
      </strong>

      <div style="
        display:flex;
        align-items:center;
        gap:8px;
      ">

        <button
          type="button"
          id="cancel-message-selection"
          style="
            border:0;
            background:transparent;
            color:inherit;
            padding:9px;
            cursor:pointer;
            font-weight:600;
          ">
          Cancelar
        </button>

        <button
          type="button"
          id="delete-selected-messages"
          style="
            border:0;
            border-radius:9px;
            padding:9px 13px;
            background:var(--primary, #7952C7);
            color:white;
            cursor:pointer;
            font-weight:600;
          ">
          Eliminar para mí
        </button>

      </div>
    `;

    container.parentNode.insertBefore(toolbar, container);

    document
      .getElementById("cancel-message-selection")
      .addEventListener("click", cancelMessageSelection);

    document
      .getElementById("delete-selected-messages")
      .addEventListener("click", deleteSelectedMessages);
  }

  updateMessageSelectionUI();
}

// ==========================================
// 29.2. ACTUALIZAR LA SELECCIÓN VISUAL
// ==========================================

function updateMessageSelectionUI() {
  const toolbar = document.getElementById(
    "message-selection-toolbar"
  );

  const count = document.getElementById(
    "message-selection-count"
  );

  const deleteButton = document.getElementById(
    "delete-selected-messages"
  );

  if (toolbar) {
    toolbar.style.display = messageSelectionMode
      ? "flex"
      : "none";
  }

  if (count) {
    const total = selectedMessageIds.size;

    count.textContent =
      total === 1
        ? "1 mensaje seleccionado"
        : total + " mensajes seleccionados";
  }

  if (deleteButton) {
    deleteButton.disabled = selectedMessageIds.size === 0;

    deleteButton.style.opacity =
      selectedMessageIds.size === 0 ? ".5" : "1";
  }

  document
    .querySelectorAll("#chat-messages .message-row")
    .forEach(item => {
      const selected = selectedMessageIds.has(
        item.dataset.messageId
      );

      item.classList.toggle("message-selected", selected);

      item.setAttribute(
        "aria-pressed",
        selected ? "true" : "false"
      );

      item.style.outline = selected
        ? "2px solid var(--primary, #7952C7)"
        : "";

      item.style.outlineOffset = selected ? "-2px" : "";

      item.style.borderRadius = selected ? "12px" : "";
      item.style.background = selected
        ? "var(--primary-light, #EEE7FA)"
        : "";
    });
}

// ==========================================
// 29.3. SELECCIONAR Y CANCELAR
// ==========================================

function startMessageSelection(messageId) {
  if (!messageId || messageId.startsWith("pending-")) return;

  messageSelectionMode = true;
  selectedMessageIds.add(messageId);

  updateMessageSelectionUI();
}

function toggleMessageSelection(messageId) {
  if (!messageId || messageId.startsWith("pending-")) return;

  if (selectedMessageIds.has(messageId)) {
    selectedMessageIds.delete(messageId);
  } else {
    selectedMessageIds.add(messageId);
  }

  if (selectedMessageIds.size === 0) {
    messageSelectionMode = false;
  }

  updateMessageSelectionUI();
}

function cancelMessageSelection() {
  clearTimeout(messageLongPressTimer);

  messageLongPressTimer = null;
  suppressNextMessageClick = false;

  selectedMessageIds.clear();
  messageSelectionMode = false;

  updateMessageSelectionUI();
}

// ==========================================
// 29.4. DETECTAR PULSACIÓN PROLONGADA
// ==========================================

function setupMessageSelectionEvents() {
  const container = document.getElementById("chat-messages");

  if (
    !container ||
    container.dataset.selectionEventsReady === "true"
  ) {
    return;
  }

  container.dataset.selectionEventsReady = "true";

  container.addEventListener("pointerdown", event => {
    if (!event.isPrimary) return;

    const item = event.target.closest(".message-row");

    if (!item || !container.contains(item)) return;

    if (messageSelectionMode) return;

    const messageId = item.dataset.messageId;

    if (!messageId || messageId.startsWith("pending-")) return;

    clearTimeout(messageLongPressTimer);

    messageLongPressTimer = setTimeout(() => {
      suppressNextMessageClick = true;
      startMessageSelection(messageId);
    }, MESSAGE_LONG_PRESS_DELAY);
  });

  document.addEventListener("pointerup", () => {
    clearTimeout(messageLongPressTimer);
    messageLongPressTimer = null;
  }, true);

  document.addEventListener("pointercancel", () => {
    clearTimeout(messageLongPressTimer);
    messageLongPressTimer = null;
  }, true);

  container.addEventListener("contextmenu", event => {
    if (messageSelectionMode) {
      event.preventDefault();
    }
  });

  // Capturar los clics antes del controlador original.
  container.addEventListener("click", event => {
    const item = event.target.closest(".message-row");

    if (suppressNextMessageClick) {
      suppressNextMessageClick = false;

      event.preventDefault();
      event.stopImmediatePropagation();

      return;
    }

    if (!messageSelectionMode || !item) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    toggleMessageSelection(item.dataset.messageId);

  }, true);

  // Escape cancela la selección.
  document.addEventListener("keydown", event => {
    if (
      event.key === "Escape" &&
      messageSelectionMode
    ) {
      cancelMessageSelection();
    }
  });
}

// ==========================================
// 29.5. ELIMINAR MENSAJES SELECCIONADOS
// ==========================================

async function deleteSelectedMessages() {
  if (!currentUser || !activeConversation) return;

  const messageIds = [...selectedMessageIds];

  if (messageIds.length === 0) return;

  const confirmed = window.confirm(
    messageIds.length === 1
      ? "¿Eliminar este mensaje solo para ti? La otra persona seguirá viéndolo."
      : "¿Eliminar los " + messageIds.length +
        " mensajes seleccionados solo para ti? La otra persona seguirá viéndolos."
  );

  if (!confirmed) return;

  const conversationId = activeConversation.id;

  const button = document.getElementById(
    "delete-selected-messages"
  );

  if (button) {
    button.disabled = true;
    button.textContent = "Eliminando...";
  }

  const successfulIds = [];
  const failedIds = [];

  try {
    for (const messageId of messageIds) {
      try {
        const { error } = await supabaseClient.rpc(
          "delete_message_for_me",
          {
            p_message_id: messageId
          }
        );

        if (error) throw error;

        successfulIds.push(messageId);

      } catch (error) {
        console.error(
          "No se pudo eliminar el mensaje:",
          messageId,
          error
        );

        failedIds.push(messageId);
      }
    }

    selectedMessageIds = new Set(failedIds);
    messageSelectionMode = failedIds.length > 0;

    if (
      activeConversation &&
      activeConversation.id === conversationId
    ) {
      await loadConversationMessages();

      if (activeConversation) {
        await markConversationRead(conversationId);
      }

      await loadConversations({ silent: true });
    }

    if (failedIds.length === 0) {
      showAppNotice(
        successfulIds.length === 1
          ? "Mensaje eliminado para tu cuenta."
          : successfulIds.length +
            " mensajes eliminados para tu cuenta."
      );

    } else {
      showAppNotice(
        successfulIds.length +
        " eliminados. No se pudieron eliminar " +
        failedIds.length +
        ". Puedes volver a intentarlo."
      );
    }

  } catch (error) {
    console.error(
      "Error eliminando mensajes seleccionados:",
      error
    );

    showAppNotice(
      "Ocurrió un error al eliminar los mensajes."
    );

  } finally {
    if (button && button.isConnected) {
      button.disabled = false;
      button.textContent = "Eliminar para mí";
    }

    updateMessageSelectionUI();
  }
}

// ==========================================
// 29.6. ADAPTAR EL RENDERIZADO DE MENSAJES
// ==========================================

renderMessages = function(messages) {
  originalRenderMessages(messages);

  // Eliminamos los botones individuales anteriores.
  document
    .querySelectorAll(
      "#chat-messages .message-delete-button"
    )
    .forEach(button => button.remove());

  ensureMessageSelectionUI();
  updateMessageSelectionUI();
};

// ==========================================
// 29.7. PREPARAR CADA CONVERSACIÓN
// ==========================================

openConversation = async function(conversation) {
  cancelMessageSelection();

  await originalOpenConversation(conversation);

  ensureMessageSelectionUI();
  setupMessageSelectionEvents();
};

// ==========================================
// FIN DE SELECCIÓN MÚLTIPLE DE MENSAJES
// ==========================================

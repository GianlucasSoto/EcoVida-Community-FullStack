document.addEventListener("DOMContentLoaded", () => {
  const api = window.EcoVida?.apiRequest;
  const getSession = window.EcoVida?.getSession;
  if (!api || !getSession) return;

  const setStatus = (element, message, tone = "info") => {
    if (!element) return;
    element.hidden = false;
    element.textContent = message;
    element.dataset.tone = tone;
  };

  const clearStatus = (element) => {
    if (!element) return;
    element.hidden = true;
    element.textContent = "";
    element.removeAttribute("data-tone");
  };

  const create = (tag, options = {}) => {
    const element = document.createElement(tag);
    if (options.className) element.className = options.className;
    if (options.text !== undefined) element.textContent = options.text;
    if (options.attrs) {
      for (const [name, value] of Object.entries(options.attrs)) element.setAttribute(name, value);
    }
    return element;
  };

  const authPage = document.querySelector("[data-auth-page]");
  if (authPage) {
    const tabs = [...authPage.querySelectorAll("[data-auth-tab]")];
    const panels = [...authPage.querySelectorAll("[data-auth-panel]")];
    const activate = (name) => {
      tabs.forEach((tab) => {
        const active = tab.dataset.authTab === name;
        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.authPanel !== name;
      });
    };

    tabs.forEach((tab) => tab.addEventListener("click", () => activate(tab.dataset.authTab)));
    tabs.forEach((tab, index) => {
      tab.addEventListener("keydown", (event) => {
        const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        const targetIndex = event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        activate(tabs[targetIndex].dataset.authTab);
        tabs[targetIndex].focus();
      });
    });
    const requestedMode = new URLSearchParams(window.location.search).get("modo");
    activate(requestedMode === "registro" ? "register" : "login");

    getSession().then((session) => {
      const existingSession = authPage.querySelector("[data-existing-session]");
      if (session && existingSession) {
        existingSession.hidden = false;
        existingSession.textContent = `Ya tienes una sesión como ${session.user.name}. Puedes abrir tu panel.`;
      }
    }).catch(() => {});

    const handleForm = (form, endpoint) => {
      const status = form.querySelector("[data-auth-status]");
      const submit = form.querySelector('button[type="submit"]');
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        clearStatus(status);
        submit.disabled = true;
        submit.textContent = "Procesando…";
        const fields = Object.fromEntries(new FormData(form).entries());
        try {
          await api(endpoint, { method: "POST", body: JSON.stringify(fields) });
          setStatus(status, "Sesión iniciada. Abriendo tu panel…", "success");
          window.location.assign("/pages/panel.html");
        } catch (error) {
          setStatus(status, error.message, "error");
          if (error.details) {
            const firstField = Object.keys(error.details)[0];
            form.elements[firstField]?.focus();
          }
        } finally {
          submit.disabled = false;
          submit.textContent = endpoint.endsWith("register") ? "Crear mi cuenta" : "Iniciar sesión";
        }
      });
    };

    const loginForm = authPage.querySelector("[data-login-form]");
    const registerForm = authPage.querySelector("[data-register-form]");
    if (loginForm) handleForm(loginForm, "/api/auth/login");
    if (registerForm) handleForm(registerForm, "/api/auth/register");
  }

  const dashboard = document.querySelector("[data-dashboard]");
  if (!dashboard) return;

  const loading = dashboard.querySelector("[data-dashboard-loading]");
  const content = dashboard.querySelector("[data-dashboard-content]");
  const restricted = dashboard.querySelector("[data-dashboard-restricted]");
  const dashboardStatus = dashboard.querySelector("[data-dashboard-status]");
  let currentUser;

  const renderProgress = async () => {
    const payload = await api("/api/me/progress");
    const list = dashboard.querySelector("[data-panel-progress]");
    const summary = dashboard.querySelector("[data-panel-progress-summary]");
    const bar = dashboard.querySelector("[data-panel-progress-bar]");
    list.replaceChildren();

    const updateSummary = () => {
      const checked = list.querySelectorAll('input[type="checkbox"]:checked').length;
      summary.textContent = `${checked} de ${payload.items.length} acciones completadas`;
      bar.style.width = `${payload.items.length ? (checked / payload.items.length) * 100 : 0}%`;
    };

    payload.items.forEach((item) => {
      const label = create("label", { className: "habit-check dashboard-habit" });
      const input = create("input", { attrs: { type: "checkbox" } });
      input.checked = item.completed;
      input.addEventListener("change", async () => {
        input.disabled = true;
        try {
          await api(`/api/me/progress/${encodeURIComponent(item.code)}`, {
            method: "PUT",
            body: JSON.stringify({ completed: input.checked }),
          });
          updateSummary();
        } catch (error) {
          input.checked = !input.checked;
          setStatus(dashboardStatus, error.message, "error");
        } finally {
          input.disabled = false;
        }
      });
      label.append(input, document.createTextNode(item.label));
      list.append(label);
    });
    updateSummary();
  };

  const renderResources = async () => {
    const payload = await api("/api/resources?limit=50");
    const grid = dashboard.querySelector("[data-resource-library]");
    grid.replaceChildren();
    payload.resources.forEach((resource) => {
      const card = create("article", { className: "library-card" });
      const tag = create("span", { className: "card-tag", text: resource.category });
      const title = create("h3", { text: resource.title });
      const summary = create("p", { text: resource.summary });
      const button = create("button", {
        className: "button button--quiet favorite-button",
        text: resource.favorite ? "★ Guardado" : "☆ Guardar",
        attrs: { type: "button", "aria-pressed": String(resource.favorite) },
      });
      button.addEventListener("click", async () => {
        const favorite = button.getAttribute("aria-pressed") === "true";
        button.disabled = true;
        try {
          await api(`/api/me/favorites/${resource.id}`, { method: favorite ? "DELETE" : "POST" });
          button.setAttribute("aria-pressed", String(!favorite));
          button.textContent = favorite ? "☆ Guardar" : "★ Guardado";
        } catch (error) {
          setStatus(dashboardStatus, error.message, "error");
        } finally {
          button.disabled = false;
        }
      });
      card.append(tag, title, summary, button);
      grid.append(card);
    });
  };

  const renderAdminStats = async () => {
    const payload = await api("/api/admin/stats");
    const labels = {
      users: "Usuarios activos",
      resources: "Recursos",
      newMessages: "Mensajes nuevos",
      completedActions: "Acciones completadas",
    };
    const grid = dashboard.querySelector("[data-admin-stats]");
    grid.replaceChildren();
    for (const [key, value] of Object.entries(payload.stats)) {
      const item = create("div", { className: "dashboard-stat" });
      item.append(create("strong", { text: value }), create("span", { text: labels[key] || key }));
      grid.append(item);
    }
  };

  const renderAdminResources = async () => {
    const payload = await api("/api/admin/resources");
    const list = dashboard.querySelector("[data-admin-resources]");
    const form = dashboard.querySelector("[data-resource-form]");
    list.replaceChildren();
    payload.resources.forEach((resource) => {
      const item = create("div", { className: "admin-list-item" });
      const copy = create("div");
      copy.append(create("strong", { text: resource.title }), create("span", { text: `${resource.category} · ${resource.status}` }));
      const actions = create("div", { className: "admin-actions" });
      const edit = create("button", { className: "button button--quiet", text: "Editar", attrs: { type: "button" } });
      const remove = create("button", { className: "button button--quiet button--danger", text: "Eliminar", attrs: { type: "button" } });
      edit.addEventListener("click", () => {
        form.elements.id.value = resource.id;
        for (const field of ["title", "slug", "summary", "body", "category", "keywords", "status"]) {
          form.elements[field].value = resource[field] || "";
        }
        form.elements.imageUrl.value = resource.imageUrl || "";
        form.querySelector("[data-resource-submit]").textContent = "Guardar cambios";
        form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      remove.addEventListener("click", async () => {
        if (!window.confirm(`¿Eliminar “${resource.title}”? Esta acción no se puede deshacer.`)) return;
        remove.disabled = true;
        try {
          await api(`/api/admin/resources/${resource.id}`, { method: "DELETE" });
          await Promise.all([renderAdminResources(), renderAdminStats(), renderResources()]);
          setStatus(dashboardStatus, "Recurso eliminado.", "success");
        } catch (error) {
          setStatus(dashboardStatus, error.message, "error");
          remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      item.append(copy, actions);
      list.append(item);
    });
  };

  const renderMessages = async () => {
    const payload = await api("/api/admin/messages?limit=20");
    const list = dashboard.querySelector("[data-admin-messages]");
    list.replaceChildren();
    if (!payload.messages.length) {
      list.append(create("p", { className: "empty-copy", text: "Todavía no hay mensajes." }));
      return;
    }
    payload.messages.forEach((message) => {
      const item = create("article", { className: "message-card" });
      const heading = create("div", { className: "message-card__heading" });
      const identity = create("div");
      identity.append(create("strong", { text: message.name }), create("span", { text: `${message.email} · ${message.subject}` }));
      const select = create("select", { attrs: { "aria-label": `Estado del mensaje de ${message.name}` } });
      for (const value of ["new", "read", "resolved"]) {
        const option = create("option", { text: value === "new" ? "Nuevo" : value === "read" ? "Leído" : "Resuelto", attrs: { value } });
        option.selected = message.status === value;
        select.append(option);
      }
      select.addEventListener("change", async () => {
        select.disabled = true;
        try {
          await api(`/api/admin/messages/${message.id}`, { method: "PATCH", body: JSON.stringify({ status: select.value }) });
          await renderAdminStats();
        } catch (error) {
          setStatus(dashboardStatus, error.message, "error");
        } finally {
          select.disabled = false;
        }
      });
      heading.append(identity, select);
      item.append(heading, create("p", { text: message.message }));
      list.append(item);
    });
  };

  const initializeAdmin = async () => {
    const panel = dashboard.querySelector("[data-admin-panel]");
    if (currentUser.role !== "admin") return;
    panel.hidden = false;
    const form = dashboard.querySelector("[data-resource-form]");
    const cancel = form.querySelector("[data-resource-cancel]");
    const resetForm = () => {
      form.reset();
      form.elements.id.value = "";
      form.querySelector("[data-resource-submit]").textContent = "Crear recurso";
    };
    cancel.addEventListener("click", resetForm);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = form.querySelector("[data-resource-status]");
      const data = Object.fromEntries(new FormData(form).entries());
      const id = data.id;
      delete data.id;
      const submit = form.querySelector("[data-resource-submit]");
      submit.disabled = true;
      try {
        await api(id ? `/api/admin/resources/${id}` : "/api/admin/resources", {
          method: id ? "PUT" : "POST",
          body: JSON.stringify(data),
        });
        setStatus(status, id ? "Recurso actualizado." : "Recurso creado.", "success");
        resetForm();
        await Promise.all([renderAdminResources(), renderAdminStats(), renderResources()]);
      } catch (error) {
        setStatus(status, error.message, "error");
      } finally {
        submit.disabled = false;
      }
    });
    await Promise.all([renderAdminStats(), renderAdminResources(), renderMessages()]);
  };

  const initializeDashboard = async () => {
    try {
      const session = await getSession();
      loading.hidden = true;
      if (!session) {
        restricted.hidden = false;
        return;
      }
      currentUser = session.user;
      content.hidden = false;
      dashboard.querySelectorAll("[data-user-name]").forEach((element) => {
        element.textContent = currentUser.name;
      });
      dashboard.querySelector("[data-user-email]").textContent = currentUser.email;
      dashboard.querySelector("[data-user-role]").textContent = currentUser.role === "admin" ? "Administrador" : "Miembro";
      dashboard.querySelector("[data-logout]").addEventListener("click", async () => {
        await api("/api/auth/logout", { method: "POST" });
        window.location.assign("/index.html");
      });
      await Promise.all([renderProgress(), renderResources()]);
      await initializeAdmin();
    } catch (error) {
      loading.hidden = true;
      setStatus(dashboardStatus, error.message, "error");
    }
  };

  initializeDashboard();
});

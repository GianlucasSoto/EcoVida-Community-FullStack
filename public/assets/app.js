document.addEventListener("DOMContentLoaded", () => {
  const normalize = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();

  const apiRequest = async (path, options = {}) => {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { credentials: "same-origin", ...options, headers });
    const payload = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(payload?.error?.message || "No se pudo completar la solicitud.");
      error.status = response.status;
      error.code = payload?.error?.code;
      error.details = payload?.error?.details;
      throw error;
    }
    return payload;
  };

  let sessionPromise;
  const getSession = () => {
    if (!sessionPromise) {
      sessionPromise = apiRequest("/api/auth/me").catch((error) => {
        if (error.status === 401) return null;
        throw error;
      });
    }
    return sessionPromise;
  };
  window.EcoVida = { apiRequest, getSession };

  const menuButton = document.querySelector("[data-menu-toggle]");
  const navMenu = document.querySelector("[data-nav-menu]");
  const siteSearch = document.querySelector("[data-site-search]");
  const setMenuState = (open) => {
    if (!menuButton || !navMenu || !siteSearch) return;
    menuButton.setAttribute("aria-expanded", String(open));
    navMenu.dataset.open = String(open);
    siteSearch.dataset.open = String(open);
  };
  menuButton?.addEventListener("click", () => setMenuState(menuButton.getAttribute("aria-expanded") !== "true"));
  navMenu?.addEventListener("click", (event) => {
    if (event.target.closest("a")) setMenuState(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setMenuState(false);
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 1020) setMenuState(false);
  });

  document.querySelectorAll("[data-current-year]").forEach((element) => {
    element.textContent = String(new Date().getFullYear());
  });

  const accountLinks = [...document.querySelectorAll("[data-account-link]")];
  if (accountLinks.length) {
    getSession()
      .then((session) => {
        accountLinks.forEach((link) => {
          link.href = session ? "/pages/panel.html" : "/pages/acceso.html";
          link.textContent = session ? "Mi panel" : "Acceder";
          link.dataset.authenticated = String(Boolean(session));
        });
      })
      .catch(() => {
        accountLinks.forEach((link) => {
          link.href = "/pages/acceso.html";
          link.textContent = "Acceder";
        });
      });
  }

  const searchItems = [...document.querySelectorAll("[data-search-item]")];
  const searchFeedback = document.querySelector("[data-search-feedback]");
  const emptyState = document.querySelector("[data-search-empty]");
  const params = new URLSearchParams(window.location.search);
  const searchQuery = (params.get("q") || "").trim();
  document.querySelectorAll('input[name="q"]').forEach((input) => {
    input.value = searchQuery;
  });
  if (searchItems.length && searchQuery) {
    const normalizedQuery = normalize(searchQuery);
    let visibleCount = 0;
    searchItems.forEach((item) => {
      const visible = normalize(`${item.textContent} ${item.dataset.keywords || ""}`).includes(normalizedQuery);
      item.hidden = !visible;
      if (visible) visibleCount += 1;
    });
    if (searchFeedback) {
      searchFeedback.hidden = false;
      searchFeedback.textContent = visibleCount
        ? `${visibleCount} resultado${visibleCount === 1 ? "" : "s"} para “${searchQuery}”.`
        : `No encontramos resultados para “${searchQuery}”.`;
    }
    if (emptyState) emptyState.hidden = visibleCount > 0;
    document.querySelector("#explorar")?.scrollIntoView({ block: "start" });
  }

  const tracker = document.querySelector("[data-habit-tracker]");
  if (tracker) {
    const storageKey = "ecovida-habitos-semana";
    const checks = [...tracker.querySelectorAll("[data-habit-check]")];
    const progressBar = tracker.querySelector("[data-progress-bar]");
    const progressStatus = tracker.querySelector("[data-progress-status]");
    const resetButton = tracker.querySelector("[data-reset-habits]");
    let signedIn = false;
    let syncing = false;
    const readLocal = () => {
      try {
        return JSON.parse(localStorage.getItem(storageKey) || "[]");
      } catch {
        return [];
      }
    };
    const writeLocal = (selected) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(selected));
      } catch {
        // The checklist still works when browser storage is unavailable.
      }
    };
    const updateProgress = () => {
      const completed = checks.filter((check) => check.checked).length;
      const percentage = checks.length ? (completed / checks.length) * 100 : 0;
      if (progressBar) progressBar.style.width = `${percentage}%`;
      if (progressStatus) {
        progressStatus.textContent = `${completed} de ${checks.length} acciones completadas${signedIn ? " · guardado en tu cuenta" : ""}`;
      }
      writeLocal(checks.filter((check) => check.checked).map((check) => check.value));
    };
    const localSelection = readLocal();
    checks.forEach((check) => {
      check.checked = localSelection.includes(check.value);
      check.addEventListener("change", async () => {
        updateProgress();
        if (!signedIn || syncing) return;
        check.disabled = true;
        try {
          await apiRequest(`/api/me/progress/${encodeURIComponent(check.value)}`, {
            method: "PUT",
            body: JSON.stringify({ completed: check.checked }),
          });
        } catch (error) {
          check.checked = !check.checked;
          updateProgress();
          if (progressStatus) progressStatus.textContent = error.message;
        } finally {
          check.disabled = false;
        }
      });
    });
    resetButton?.addEventListener("click", async () => {
      const active = checks.filter((check) => check.checked);
      checks.forEach((check) => {
        check.checked = false;
      });
      updateProgress();
      if (signedIn) {
        await Promise.allSettled(
          active.map((check) =>
            apiRequest(`/api/me/progress/${encodeURIComponent(check.value)}`, {
              method: "PUT",
              body: JSON.stringify({ completed: false }),
            }),
          ),
        );
      }
      checks[0]?.focus();
    });
    updateProgress();
    getSession()
      .then(async (session) => {
        if (!session) return;
        signedIn = true;
        syncing = true;
        try {
          const payload = await apiRequest("/api/me/progress");
          const serverCompleted = new Set(payload.items.filter((item) => item.completed).map((item) => item.code));
          const merged = new Set([...serverCompleted, ...localSelection]);
          checks.forEach((check) => {
            check.checked = merged.has(check.value);
          });
          await Promise.allSettled(
            localSelection
              .filter((code) => !serverCompleted.has(code))
              .map((code) =>
                apiRequest(`/api/me/progress/${encodeURIComponent(code)}`, {
                  method: "PUT",
                  body: JSON.stringify({ completed: true }),
                }),
              ),
          );
        } finally {
          syncing = false;
          updateProgress();
        }
      })
      .catch(() => updateProgress());
  }

  const contactForm = document.querySelector("[data-contact-form]");
  if (contactForm) {
    const formStatus = contactForm.querySelector("[data-form-status]");
    const formFields = [...contactForm.querySelectorAll("[data-validate]")];
    const submitButton = contactForm.querySelector('button[type="submit"]');
    const setError = (field, message) => {
      const errorElement = document.getElementById(`${field.id}-error`);
      field.setAttribute("aria-invalid", String(Boolean(message)));
      if (errorElement) errorElement.textContent = message;
    };
    const validateField = (field) => {
      const value = field.type === "checkbox" ? field.checked : field.value.trim();
      let message = "";
      if (field.required && !value) {
        message = field.type === "checkbox" ? "Confirma que aceptas el uso de tus datos para responderte." : "Completa este campo.";
      } else if (field.type === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        message = "Escribe un correo electrónico válido.";
      } else if (field.id === "nombre" && String(value).length < 2) {
        message = "Escribe al menos 2 caracteres.";
      } else if (field.id === "mensaje" && String(value).length < 10) {
        message = "Cuéntanos un poco más; usa al menos 10 caracteres.";
      }
      setError(field, message);
      return !message;
    };
    formFields.forEach((field) => {
      field.addEventListener("blur", () => validateField(field));
      field.addEventListener("input", () => {
        if (field.getAttribute("aria-invalid") === "true") validateField(field);
      });
      field.addEventListener("change", () => {
        if (field.getAttribute("aria-invalid") === "true") validateField(field);
      });
    });
    contactForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const validity = formFields.map(validateField);
      const firstInvalidIndex = validity.findIndex((valid) => !valid);
      if (firstInvalidIndex !== -1) {
        formFields[firstInvalidIndex].focus();
        if (formStatus) formStatus.hidden = true;
        return;
      }
      if (submitButton) submitButton.disabled = true;
      if (formStatus) {
        formStatus.hidden = false;
        formStatus.textContent = "Enviando mensaje…";
      }
      try {
        await apiRequest("/api/contact", {
          method: "POST",
          body: JSON.stringify({
            name: contactForm.nombre.value,
            email: contactForm.email.value,
            subject: contactForm.motivo.value,
            message: contactForm.mensaje.value,
            consent: contactForm.consentimiento.checked,
          }),
        });
        if (formStatus) formStatus.textContent = "¡Gracias! Guardamos tu mensaje y podremos responderte pronto.";
        contactForm.reset();
        formFields.forEach((field) => setError(field, ""));
      } catch (error) {
        if (formStatus) formStatus.textContent = error.message;
        if (error.details) {
          for (const [name, message] of Object.entries(error.details)) {
            const mappedName = {
              name: "nombre",
              subject: "motivo",
              message: "mensaje",
              consent: "consentimiento",
            }[name] || name;
            const field = contactForm.elements[mappedName];
            if (field) setError(field, message);
          }
        }
      } finally {
        if (submitButton) submitButton.disabled = false;
      }
    });
  }
});

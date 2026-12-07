/* Shared display preference only; independent of portal authentication. */
(() => {
  const key = "ecobarangay-portal-theme";
  const root = document.documentElement;
  const valid = (value) => value === "dark" || value === "light";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let transition;

  function apply(theme) {
    root.dataset.theme = theme;
    document.querySelectorAll("[data-theme-choice]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
    });
  }

  function stopTransition() {
    const active = transition;
    transition = undefined;
    active?.skipTransition();
  }

  function changeTheme(theme) {
    if (transition) {
      stopTransition();
      apply(theme);
      return;
    }
    if (theme === root.dataset.theme) return;
    if (reducedMotion.matches || document.hidden) {
      apply(theme);
      return;
    }
    if (!document.startViewTransition) {
      apply(theme);
      document.body.animate?.([{ opacity: 0.9 }, { opacity: 1 }], {
        duration: 180,
        easing: "ease-out",
      });
      return;
    }

    const active = document.startViewTransition(() => {
      if (transition === active) apply(theme);
    });
    transition = active;
    const clear = () => {
      if (transition === active) transition = undefined;
    };
    active.finished.then(clear, clear);
  }
  let initial = "light";
  try {
    const saved = localStorage.getItem(key);
    if (valid(saved)) initial = saved;
  } catch {
    // Private/restricted storage still permits changing this page's theme.
  }
  apply(initial);
  document.addEventListener("DOMContentLoaded", () => {
    apply(root.dataset.theme);
    document.querySelectorAll("[data-theme-choice]").forEach((button) => {
      button.addEventListener("click", () => {
        const theme = button.dataset.themeChoice;
        if (!valid(theme)) return;
        changeTheme(theme);
        try {
          localStorage.setItem(key, theme);
        } catch {
          // Keep the in-memory choice when storage is unavailable.
        }
      });
    });
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== key) return;
    stopTransition();
    apply(valid(event.newValue) ? event.newValue : "light");
  });
})();

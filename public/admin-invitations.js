(function () {
  window.EBAdminInvitations = function ({ templates, labels, refresh }) {
    const el = (id) => document.getElementById(id),
      form = el("invite-form"),
      dialog = el("invite-confirm");
    const positions = {
      barangay_official: "Barangay Official",
      secretary: "Secretary",
      waste_coordinator: "Waste Coordinator",
      cctv_operator: "CCTV Operator",
      other: "Other approved position",
    };
    const roles = { official: "Barangay Official", collector: "Waste Collector" };
    let confirmed,
      busy = false,
      capabilities = null;
    const storageKey = () =>
      `eb_invitation_guard:${window.EB?.state?.session?.user?.id || "anonymous"}`;
    let uncertain = new Set(),
      sent = new Set();
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey()) || "{}");
      uncertain = new Set(saved.uncertain || []);
      sent = new Set(saved.sent || []);
    } catch {
      /* Storage may be unavailable. */
    }
    const persist = () => {
      try {
        sessionStorage.setItem(
          storageKey(),
          JSON.stringify({ uncertain: [...uncertain], sent: [...sent] }),
        );
      } catch {
        /* Backend guards remain authoritative. */
      }
    };
    const read = () => ({
      email: el("invite-email").value.trim().toLowerCase(),
      role: el("invite-role").value,
      position: el("invite-role").value === "official" ? el("invite-position").value : null,
    });
    const allowed = (object, key) => typeof key === "string" && Object.hasOwn(object, key);
    const permissions = (selection) =>
      selection.role === "collector"
        ? []
        : allowed(positions, selection.position)
          ? capabilities?.templates[selection.position] || null
          : null;
    function summary(node, selection, grants = permissions(selection)) {
      node.replaceChildren();
      for (const [label, value] of [
        ["Email", selection.email || "Enter a recipient"],
        ["Role", roles[selection.role] || "Select a supported role"],
        [
          "Position",
          selection.role === "official"
            ? positions[selection.position] || "Select a position"
            : "Not applicable",
        ],
        [
          "Initial access",
          grants
            ? `${grants.length} fixed read permissions${grants.length ? ": " + grants.map((key) => labels[key]).join(", ") : ""}`
            : "Not verified by the current invitation service. Review User Management.",
        ],
        ["Service area", "Barangay Calatagan Proper"],
      ]) {
        const dt = document.createElement("dt"),
          dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = value;
        node.append(dt, dd);
      }
    }
    function updateRole() {
      const selection = read(),
        official = selection.role === "official";
      el("invite-position-field").hidden = !official;
      el("invite-position").disabled = !official;
      el("invite-access-section").hidden = !official;
      el("invite-role-description").textContent = official
        ? "Accesses the Official Web Portal based on permissions assigned by the Administrator."
        : "Accesses the EcoBarangay mobile application to view assigned collections and perform authorized collection tasks. An invitation does not assign a collection route.";
      const grants = permissions(selection),
        recommendation = allowed(templates, selection.position)
          ? templates[selection.position]
          : [];
      el("invite-access-policy").textContent = grants
        ? "Fixed backend-defined template. These read permissions will be applied; position does not grant management access."
        : "Automatic initial access is not verified. These are suggested read permissions for review in User Management; this preview does not apply them.";
      el("invite-access-list").replaceChildren();
      for (const key of grants || recommendation) {
        const li = document.createElement("li");
        li.textContent = labels[key];
        el("invite-access-list").append(li);
      }
      if (!(grants || recommendation).length) {
        const li = document.createElement("li");
        li.textContent = "No suggested initial permissions for this position.";
        el("invite-access-list").append(li);
      }
      summary(el("invite-review-summary"), selection);
    }
    function error(field, message) {
      el(field + "-error").textContent = message;
      el(field).setAttribute("aria-invalid", String(Boolean(message)));
    }
    function validate() {
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey()) || "{}");
        for (const email of saved.uncertain || []) uncertain.add(email);
        for (const email of saved.sent || []) sent.add(email);
      } catch {
        /* Keep the in-memory guard. */
      }
      for (const field of [
        "invite-email",
        "invite-confirm-email",
        "invite-role",
        "invite-position",
      ])
        error(field, "");
      el("invite-request-error").textContent = "";
      const selection = read(),
        emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      let invalid;
      const fail = (field, message) => {
        error(field, message);
        invalid ||= field;
      };
      if (!emailPattern.test(selection.email) || selection.email.length > 254)
        fail("invite-email", "Enter a valid email address.");
      if (el("invite-confirm-email").value.trim().toLowerCase() !== selection.email)
        fail("invite-confirm-email", "The email addresses do not match.");
      if (!allowed(roles, selection.role))
        fail("invite-role", "Select Barangay Official or Waste Collector.");
      if (selection.role === "official" && !allowed(positions, selection.position))
        fail("invite-position", "Select an approved Official position.");
      if (invalid) {
        el(invalid).focus();
        return null;
      }
      if (uncertain.has(selection.email) || sent.has(selection.email)) {
        el("invite-request-error").textContent =
          "This address already has a submitted or uncertain invitation request in this session. Check User Management before retrying; no automatic resend is available.";
        el("invite-request-error").focus();
        return null;
      }
      return selection;
    }
    form.addEventListener("input", updateRole);
    form.addEventListener("change", updateRole);
    form.addEventListener("reset", () => queueMicrotask(updateRole));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (busy || dialog.open) return;
      const selection = validate();
      if (!selection) return;
      confirmed = { ...selection };
      summary(el("invite-confirm-summary"), confirmed);
      el("invite-ack").checked = false;
      el("invite-ack-field").hidden = confirmed.role !== "official";
      el("invite-confirm-error").textContent = "";
      dialog.showModal();
      (confirmed.role === "official" ? el("invite-ack") : el("invite-confirm-back")).focus();
    });
    el("invite-confirm-back").addEventListener("click", () => {
      if (!busy) {
        dialog.close();
        el("invite-submit").focus();
      }
    });
    dialog.addEventListener("cancel", (event) => {
      if (busy) event.preventDefault();
      else el("invite-submit").focus();
    });
    function safeFailure(code, status, legacyMessage = "") {
      if (code === "EMAIL_EXISTS" || /already.*(?:registered|exists|uses)/i.test(legacyMessage))
        return ["invite-email", "An account already uses this email address.", false];
      if (code === "RATE_LIMITED" || status === 429)
        return [null, "Too many invitation attempts. Please wait before trying again.", false];
      if (["AUTH_REQUIRED", "ADMIN_REQUIRED"].includes(code) || [401, 403].includes(status))
        return [null, "You are not authorized to send invitations.", false];
      if (code === "INVALID_EMAIL") return ["invite-email", "Enter a valid email address.", false];
      if (code === "INVALID_ROLE") return ["invite-role", "Select a supported role.", false];
      if (code === "INVALID_POSITION")
        return ["invite-position", "Select an approved Official position.", false];
      if (code === "INVALID_PERMISSIONS")
        return [
          "invite-position",
          "The permission template changed. Refresh and review it again.",
          false,
        ];
      if (
        code === "CONFIGURATION_FAILED" ||
        /assignment failed|could not be assigned/i.test(legacyMessage)
      )
        return [
          null,
          "The invitation request was accepted, but account configuration failed. Review the account in User Management before enabling access or retrying.",
          true,
        ];
      return [
        null,
        "The invitation could not be confirmed. Check User Management before retrying; the provider may have accepted the request.",
        true,
      ];
    }
    el("invite-confirm-send").addEventListener("click", async () => {
      if (busy || !confirmed || !dialog.open) return;
      if (confirmed.role === "official" && !el("invite-ack").checked) {
        el("invite-confirm-error").textContent =
          "Confirm that this recipient is authorized to receive Official access.";
        el("invite-ack").focus();
        return;
      }
      busy = true;
      el("invite-confirm-send").disabled = true;
      el("invite-confirm-back").disabled = true;
      el("invite-submit").disabled = true;
      el("invite-confirm-send").textContent = "Sending...";
      let submitted = false,
        timer;
      try {
        if (window.EB?.state?.role !== "admin" || window.EB.state.profile?.status !== "Active")
          throw { code: "ADMIN_REQUIRED" };
        const identity = await window.EBActivityData.authorize(window.EB.supabase);
        const rolesResult = await window.EB.supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", identity);
        if (
          rolesResult.error ||
          rolesResult.data?.length !== 1 ||
          rolesResult.data[0].role !== "admin" ||
          window.EB.state.session?.user?.id !== identity
        )
          throw { code: "ADMIN_REQUIRED" };
        const request = { ...confirmed };
        if (capabilities) request.permission_policy = capabilities.policy;
        submitted = true;
        uncertain.add(confirmed.email);
        persist();
        const outcome = await Promise.race([
          window.EB.supabase.functions.invoke("admin-invite-user", { body: request }),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject({ code: "UNCERTAIN" }), 20000);
          }),
        ]);
        if (outcome.error) {
          const context = outcome.error.context;
          const details =
            typeof context?.json === "function" ? await context.json().catch(() => null) : null;
          throw { code: details?.code, status: context?.status, legacy: details?.error };
        }
        if (!outcome.data?.ok) throw { code: outcome.data?.code, legacy: outcome.data?.error };
        uncertain.delete(confirmed.email);
        sent.add(confirmed.email);
        persist();
        dialog.close();
        const actual =
          Array.isArray(outcome.data.initial_permissions) &&
          outcome.data.initial_permissions.every((key) => allowed(labels, key))
            ? outcome.data.initial_permissions
            : confirmed.role === "collector"
              ? []
              : null;
        summary(el("invite-result-summary"), confirmed, actual);
        el("invite-result-message").textContent =
          `An account setup invitation request was accepted for ${confirmed.email}. Email delivery and setup completion are not confirmed.`;
        el("invite-user-management").href = window.EBActivityData.validId(outcome.data.account_id)
          ? `/admin.html?view=users&account=${outcome.data.account_id}`
          : "/admin.html?view=users";
        el("invite-collection-management").hidden = confirmed.role !== "collector";
        el("invite-result").hidden = false;
        form.reset();
        updateRole();
        el("invite-result").focus();
        void Promise.resolve()
          .then(refresh)
          .catch(() => {});
      } catch (failure) {
        const [field, message, ambiguous] = safeFailure(
          failure?.code,
          failure?.status,
          failure?.legacy,
        );
        if (submitted && !ambiguous) uncertain.delete(confirmed.email);
        persist();
        dialog.close();
        if (field) {
          error(field, message);
          el(field).focus();
        } else {
          el("invite-request-error").textContent = message;
          el("invite-request-error").focus();
        }
      } finally {
        clearTimeout(timer);
        busy = false;
        el("invite-confirm-send").disabled = false;
        el("invite-confirm-back").disabled = false;
        el("invite-submit").disabled = false;
        el("invite-confirm-send").textContent = "Send Invitation";
        confirmed = null;
      }
    });
    el("invite-another").addEventListener("click", () => {
      el("invite-result").hidden = true;
      form.reset();
      updateRole();
      el("invite-email").focus();
    });
    async function loadCapabilities() {
      if (
        window.EB?.state?.role !== "admin" ||
        new URLSearchParams(location.search).get("view") !== "invitations"
      )
        return;
      try {
        const result = await window.EB.supabase.functions.invoke("admin-invite-user", {
          method: "GET",
        });
        const candidate = result.data;
        if (
          !result.error &&
          candidate?.ok &&
          candidate.permission_policy === "fixed-position-v1" &&
          candidate.templates &&
          Object.keys(positions).every(
            (position) =>
              Array.isArray(candidate.templates[position]) &&
              candidate.templates[position].every(
                (key) => allowed(labels, key) && key.endsWith(".view"),
              ),
          )
        )
          capabilities = { policy: candidate.permission_policy, templates: candidate.templates };
      } catch {
        /* Legacy backend lacks a read-only preview. Never probe it with POST. */
      }
      updateRole();
    }
    updateRole();
    if (window.EB?.state?.ready) void loadCapabilities();
    else document.addEventListener("eb:ready", () => void loadCapabilities(), { once: true });
  };
})();

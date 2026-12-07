// MindCare JWTs stay in memory. A page refresh requires a new sign-in.
let token = null;
let currentUser = null;
let busy = false;
let googleEnabled = false;
let lastEmail = "";
let currentView = "login";
const cooldowns = { verify: 0, reset: 0 };

const authSection = document.querySelector("#auth-section");
const accountSection = document.querySelector("#account-section");
const messageBox = document.querySelector("#message");
const googleButton = document.querySelector("#google-button");

const views = {
  login: ["GOOD TO SEE YOU", "Welcome back.", "Sign in to your own little corner of MindCare."],
  register: ["A FRESH BEGINNING", "Make room for yourself.", "Start with a few details. We'll take it from there."],
  verify: ["ONE MORE SMALL STEP", "Check your inbox.", "Verify your email to make yourself at home."],
  forgot: ["LET'S HELP YOU BACK", "Forgot your password?", "Enter your email and we'll send a code to help you reset it."],
  reset: ["A FRESH START", "Choose a new password.", "Use the reset code from your email to get back to your space."],
};

function showMessage(message, isError = false) {
  messageBox.textContent = message;
  messageBox.classList.toggle("error", isError);
  messageBox.setAttribute("role", isError ? "alert" : "status");
  messageBox.setAttribute("aria-live", isError ? "assertive" : "polite");
  messageBox.hidden = false;
  messageBox.scrollIntoView({ block: "nearest" });
}

function rememberEmail(email) {
  lastEmail = email.trim().toLowerCase();
  for (const input of document.querySelectorAll('input[name="email"]')) {
    input.value = lastEmail;
  }
}

function refreshButtons() {
  googleButton.disabled = busy || !googleEnabled;
  const connect = document.querySelector("#connect-google");
  connect.disabled = busy || !googleEnabled;

  for (const [purpose, selector, label] of [
    ["verify", "#resend-verification", "Resend code"],
    ["reset", "#resend-reset", "Resend reset code"],
  ]) {
    const button = document.querySelector(selector);
    const seconds = Math.max(0, Math.ceil((cooldowns[purpose] - Date.now()) / 1000));
    button.disabled = busy || seconds > 0;
    button.textContent = seconds > 0 ? `Resend in ${seconds}s` : label;
  }
}

function startCooldown(purpose) {
  cooldowns[purpose] = Date.now() + 60_000;
  refreshButtons();
}

function showView(view, focus = true) {
  currentView = view;
  const [label, title, description] = views[view];
  authSection.hidden = false;
  accountSection.hidden = true;
  messageBox.hidden = true;
  document.querySelector("#step-label").textContent = label;
  document.querySelector("#auth-title").textContent = title;
  document.querySelector("#auth-description").textContent = description;
  const landing = view === "login" || view === "register";
  document.querySelector("#auth-tabs").hidden = !landing;
  document.querySelector("#google-section").hidden = !landing;

  for (const panel of document.querySelectorAll("[data-panel]")) {
    panel.hidden = panel.dataset.panel !== view;
  }
  for (const button of document.querySelectorAll("#auth-tabs button")) {
    const active = button.dataset.view === view;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  refreshButtons();
  if (focus) document.querySelector("#auth-title").focus();
}

function clearSession() {
  token = null;
  currentUser = null;
  for (const input of document.querySelectorAll('input[type="password"]')) input.value = "";
  for (const id of ["profile-name", "profile-email", "profile-role", "profile-created", "profile-avatar", "signin-methods"]) {
    document.getElementById(id).textContent = "";
  }
  showView("login");
}

function displayAccount(user) {
  currentUser = user;
  rememberEmail(user.email);
  authSection.hidden = true;
  accountSection.hidden = false;
  document.querySelector("#profile-name").textContent = user.name;
  document.querySelector("#profile-email").textContent = user.email;
  document.querySelector("#profile-role").textContent = user.role === "ADMIN" ? "Admin" : "Client";
  document.querySelector("#profile-created").textContent = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
    : "—";
  document.querySelector("#profile-avatar").textContent = Array.from(user.name.trim())[0]?.toUpperCase() || "M";
  document.querySelector("#signin-methods").textContent = [
    user.hasPassword ? "Email and password" : null,
    user.googleConnected ? "Google connected" : null,
  ].filter(Boolean).join(" · ");
  document.querySelector("#connect-google").hidden = user.googleConnected || !googleEnabled;
  document.querySelector("#account-reset").textContent = user.hasPassword ? "Reset password" : "Create a password";
  refreshButtons();
  document.querySelector("#profile-name").focus();
}

async function api(path, method = "GET", body) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: "same-origin",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not connect. Check your connection and try again.");
  }

  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && token) {
      clearSession();
      throw new Error("Your session has ended. Please sign in again.");
    }
    const error = new Error(data.message || "Something went wrong. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

async function runAction(action, button) {
  if (busy) return;
  busy = true;
  const originalContent = button ? [...button.childNodes].map((node) => node.cloneNode(true)) : null;
  const buttons = [...document.querySelectorAll("button")];
  buttons.forEach((item) => { item.disabled = true; });
  if (button) button.textContent = "Please wait…";
  document.querySelector("main").setAttribute("aria-busy", "true");
  messageBox.hidden = true;
  try {
    await action();
  } catch (error) {
    showMessage(error.message || "Something went wrong. Please try again.", true);
  } finally {
    busy = false;
    if (button) button.replaceChildren(...originalContent);
    buttons.forEach((item) => { item.disabled = false; });
    document.querySelector("main").removeAttribute("aria-busy");
    refreshButtons();
  }
}

function bindForm(id, action) {
  const form = document.getElementById(id);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    rememberEmail(values.email);
    runAction(() => action(values, form), event.submitter);
  });
}

async function finishLogin(newToken) {
  token = newToken;
  try {
    const data = await api("/me");
    displayAccount(data.user);
  } catch (error) {
    clearSession();
    throw error;
  }
}

for (const button of document.querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => {
    const emailInput = document.querySelector(`[data-panel="${currentView}"] input[name="email"]`);
    if (emailInput?.value) rememberEmail(emailInput.value);
    showView(button.dataset.view);
  });
}

bindForm("register-form", async (values, form) => {
  const data = await api("/auth/register", "POST", values);
  form.elements.namedItem("password").value = "";
  rememberEmail(data.email);
  showView("verify");
  startCooldown("verify");
  showMessage("We've sent a verification code to your email. Check your inbox and spam folder.");
});

bindForm("verify-form", async (values, form) => {
  const data = await api("/auth/verify-email", "POST", values);
  form.elements.namedItem("otp").value = "";
  showView("login");
  showMessage(data.user.hasPassword
    ? "Your email is verified. Sign in whenever you're ready."
    : "Your email is verified. Continue with Google to sign in.");
});

bindForm("login-form", async (values, form) => {
  const data = await api("/auth/login", "POST", values);
  form.elements.namedItem("password").value = "";
  await finishLogin(data.token);
  showMessage("Welcome back. It's good to have you here.");
});

bindForm("forgot-form", async (values) => {
  const data = await api("/auth/forgot-password", "POST", values);
  showView("reset");
  startCooldown("reset");
  showMessage(data.message);
});

bindForm("reset-form", async (values, form) => {
  if (values.newPassword !== values.confirmPassword) {
    throw new Error("Your new passwords don't match. Please check them.");
  }
  const data = await api("/auth/reset-password", "POST", values);
  form.reset();
  clearSession();
  rememberEmail(lastEmail);
  showMessage(data.message);
});

for (const [selector, purpose, endpoint, formId] of [
  ["#resend-verification", "verify", "/auth/resend-otp", "verify-form"],
  ["#resend-reset", "reset", "/auth/forgot-password", "reset-form"],
]) {
  document.querySelector(selector).addEventListener("click", (event) => {
    runAction(async () => {
      const input = document.getElementById(formId).elements.namedItem("email");
      if (!input.reportValidity()) return;
      rememberEmail(input.value);
      const data = await api(endpoint, "POST", { email: lastEmail });
      startCooldown(purpose);
      showMessage(data.message);
    }, event.currentTarget);
  });
}

googleButton.addEventListener("click", () => {
  if (googleEnabled && !busy) window.location.assign("/api/auth/google");
});

document.querySelector("#connect-google").addEventListener("click", (event) => {
  runAction(async () => {
    const data = await api("/auth/google/link", "POST", {});
    window.location.assign(data.url);
  }, event.currentTarget);
});

document.querySelector("#logout-button").addEventListener("click", () => {
  clearSession();
  showMessage("You've signed out. Take good care of yourself.");
});

document.querySelector("#account-reset").addEventListener("click", () => {
  rememberEmail(currentUser.email);
  showView("forgot");
});

async function initialize() {
  showView("login", false);
  const params = new URLSearchParams(window.location.search);
  const googleReturn = params.get("google");
  if (googleReturn) {
    params.delete("google");
    const search = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`);
  }

  try {
    const config = await api("/auth/google/config");
    googleEnabled = config.enabled;
  } catch {
    googleEnabled = false;
  }
  document.querySelector("#google-note").hidden = googleEnabled;
  refreshButtons();

  if (googleReturn === "complete") {
    await runAction(async () => {
      const result = await api("/auth/google/exchange", "POST", {});
      if (result.requiresVerification) {
        rememberEmail(result.email);
        showView("verify");
        showMessage("Check your email for your verification code. Use Resend code if you need a new one.");
      } else {
        await finishLogin(result.token);
        showMessage(result.linked ? "Google is now connected to your account." : "Welcome back. You're signed in with Google.");
      }
    });
  } else if (googleReturn === "error") {
    showMessage("Google sign-in could not be completed. Please try again.", true);
  }
}

setInterval(refreshButtons, 1000);
initialize();

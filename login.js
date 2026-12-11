"use strict";
document.getElementById("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.submitter;
  const status = document.getElementById("login-status");
  if (button) button.disabled = true;
  status.textContent = "";
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: document.getElementById("username").value, password: document.getElementById("password").value })
    });
    if (response.ok) location.replace("/");
    else status.textContent = response.status === 401 ? "Incorrect username or password." : "Could not sign in. Try again.";
  } catch { status.textContent = "Could not reach the server."; }
  finally { if (button) button.disabled = false; }
});

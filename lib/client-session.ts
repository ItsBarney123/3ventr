"use client";

const COOKIE_NAME = "3ventr_visitor";

export function ensureVisitorSession() {
  const existing = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`))
    ?.slice(COOKIE_NAME.length + 1);
  if (existing && /^[a-zA-Z0-9-]{16,80}$/.test(existing)) return existing;

  const id = crypto.randomUUID();
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE_NAME}=${id}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  return id;
}

"use client";

/** POST helper: sends the demo key if one is saved, and asks for it once if the server wants it. */
export async function demoFetch(url: string, init: RequestInit): Promise<Response> {
  const send = (key: string | null) =>
    fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...(key ? { "x-demo-key": key } : {}) } });
  let res = await send(localStorage.getItem("demoKey"));
  if (res.status === 401) {
    const key = window.prompt("This deployment is shared publicly. Enter the demo key to run actions that spend testnet HBAR:");
    if (key) {
      localStorage.setItem("demoKey", key.trim());
      res = await send(key.trim());
    }
  }
  return res;
}

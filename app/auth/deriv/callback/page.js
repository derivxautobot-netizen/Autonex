"use client";
import { useEffect, useState } from "react";
export default function Callback() {
  const [err, setErr] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const accounts = [];
    for (let i = 1; q.get("acct" + i); i++) accounts.push({ id: q.get("acct" + i), token: q.get("token" + i), cur: q.get("cur" + i) || "USD" });
    if (!accounts.length) return setErr("Deriv did not return an account. Try logging in again.");
    sessionStorage.setItem("autonex_accounts", JSON.stringify(accounts));
    window.location.replace("/dashboard");
  }, []);
  return (<main className="wrap"><p className="muted">{err || "Signing you in…"}</p>{err && <a className="btn" href="/">Back to login</a>}</main>);
}

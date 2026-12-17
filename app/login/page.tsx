"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import Mark from "@/app/components/Mark/Mark";
import ui from "@/app/styles/ui.module.css";
import styles from "./page.module.css";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        router.push("/");
        router.refresh();
        return;
      }
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Login failed.");
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={`${ui.sheet} ${styles.card}`}>
        <div className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className={styles.logo} />
          <h1 className={styles.title}>
            Task<span className={ui.highlight}>Planner</span>
          </h1>
          <p className={styles.subtitle}>Enter the team password to continue.</p>
        </div>
        <form onSubmit={onSubmit} className={styles.form}>
          <div className={ui.field}>
            <label htmlFor="password" className={ui.label}>
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              required
            />
          </div>
          <button type="submit" disabled={busy} className={`${ui.primary} ${ui.large}`}>
            {busy ? "Checking…" : "Enter"}
          </button>
          {error && (
            <p role="alert" className={styles.error}>
              <Mark kind="cross" />
              <span>{error}</span>
            </p>
          )}
        </form>
        <Link href="/" className={styles.back}>
          ← See the example plan without logging in
        </Link>
      </div>
    </main>
  );
}

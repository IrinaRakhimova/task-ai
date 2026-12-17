"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import ui from "@/app/styles/ui.module.css";

export default function LogoutButton() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    setError(null);
    try {
      const res = await fetch("/api/logout", { method: "POST" });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      setError("Could not log out. Check your connection and try again.");
      return;
    }
    router.push("/"); // the public home page, with the example
    router.refresh();
  }

  return (
    <div className={ui.inline}>
      {error && (
        <p role="alert" className={ui.fieldError}>
          {error}
        </p>
      )}
      <button type="button" onClick={logout} className={ui.ghost}>
        Log out
      </button>
    </div>
  );
}

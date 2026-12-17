"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={logout}>
        Log out
      </button>
      {error && (
        <p role="alert" style={{ color: "crimson" }}>
          {error}
        </p>
      )}
    </>
  );
}

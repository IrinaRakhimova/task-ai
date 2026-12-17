import Link from "next/link";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import ExampleView from "./components/ExampleView/ExampleView";
import LogoutButton from "./components/LogoutButton/LogoutButton";
import PlanRunner from "./components/PlanRunner/PlanRunner";
import ui from "./styles/ui.module.css";
import styles from "./page.module.css";

// Public: anyone can read the intro and open the example plan. Only a logged-in
// user gets the form (the pipeline API routes are gated by proxy.ts as well).
export default async function Home() {
  const loggedIn = await isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brand}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className={styles.logo} />
            <span className={styles.brandName}>TaskPlanner</span>
          </div>
          {loggedIn ? (
            <LogoutButton />
          ) : (
            <Link href="/login" className={ui.ghost}>
              Log in
            </Link>
          )}
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.intro}>
          <div className={styles.introText}>
            <p className={ui.eyebrow}>School project planner</p>
            <h1>
              Plan your <span className={ui.highlight}>school project</span>
            </h1>
            <p className={styles.lead}>
              Paste the brief and its testing checklist, add your team, and get milestones, tasks per person and a coverage table
              for every checklist item.
            </p>
          </div>
          <ExampleView />
        </div>
        {loggedIn ? (
          <PlanRunner />
        ) : (
          <section className={`${ui.margin} ${styles.loginPrompt}`}>
            <p className={ui.eyebrow}>Members only</p>
            <div className={styles.loginPromptText}>
              <h2>Plan your own project</h2>
              <p className={ui.muted}>
                Making a plan uses the AI, so it needs the team password. You can open the example above without one.
              </p>
            </div>
            <div>
              <Link href="/login" className={ui.primary}>
                Log in
              </Link>
            </div>
          </section>
        )}
      </main>
    </>
  );
}

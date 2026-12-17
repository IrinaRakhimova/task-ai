import ExampleView from "./components/ExampleView/ExampleView";
import LogoutButton from "./components/LogoutButton/LogoutButton";
import PlanRunner from "./components/PlanRunner/PlanRunner";
import ui from "./styles/ui.module.css";
import styles from "./page.module.css";

export default function Home() {
  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brand}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className={styles.logo} />
            <span className={styles.brandName}>TaskPlanner</span>
          </div>
          <LogoutButton />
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
        <PlanRunner />
      </main>
    </>
  );
}

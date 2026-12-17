import LogoutButton from "./components/LogoutButton";
import ExampleView from "./components/ExampleView";
import PlanRunner from "./components/PlanRunner";

export default function Home() {
  return (
    <main style={{ padding: 32, fontFamily: "system-ui, sans-serif", maxWidth: 720 }}>
      <h1>TaskPlanner</h1>
      <ExampleView />
      <PlanRunner />
      <LogoutButton />
    </main>
  );
}

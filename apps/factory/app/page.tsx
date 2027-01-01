import { readRegistry } from "../lib/registry";
import Dashboard from "./dashboard";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <Dashboard initialSnapshot={await readRegistry()} />;
}

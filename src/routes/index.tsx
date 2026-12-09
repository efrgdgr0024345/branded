import { createFileRoute } from "@tanstack/react-router";
import { Lens } from "@/components/lens";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <Lens />;
}

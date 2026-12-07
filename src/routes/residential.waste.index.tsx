import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/residential/waste/")({
  beforeLoad: () => {
    throw redirect({ to: "/residential/waste/record" });
  },
});

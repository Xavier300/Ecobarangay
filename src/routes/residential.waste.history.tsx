import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
export const Route = createFileRoute("/residential/waste/history")({
  head: () => ({ meta: [{ title: "Self-Compliance History | EcoBarangay" }] }),
  component: ComplianceRedirect,
});
function ComplianceRedirect() {
  useEffect(() => {
    window.location.replace("/signin.html?mobile=1");
  }, []);
  return <p>Opening Self-Compliance history…</p>;
}

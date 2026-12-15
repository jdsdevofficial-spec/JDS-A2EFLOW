import { CanvasApp } from "./CanvasApp";

/** The middleware verifies sign-in before this server route can ship the canvas. */
export default function DashboardPage() {
  return <CanvasApp />;
}

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import LiquidGlassCard from "../src/LiquidGlassCard";
import "../src/glass.css";

function App() {
  return (
    <>
      <LiquidGlassCard className="demo-card">
        <h2>Hover me</h2>
        <p>Move your cursor over this card — it dents like gel, springs back on release, and squishes slightly under a press-drag. Chrome/Firefox only (see README for the Safari story).</p>
      </LiquidGlassCard>
      <LiquidGlassCard className="demo-card">
        <h2>Press and drag</h2>
        <p>Click and drag slightly to feel the squish. Release to watch the spring settle back to rest.</p>
      </LiquidGlassCard>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

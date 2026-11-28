import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { isTauriRuntime } from "./bridge/tauri";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (!isTauriRuntime() && "serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/service-worker.js");
  });
}

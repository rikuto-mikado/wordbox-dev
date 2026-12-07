import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./index.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { initInstallPrompt } from "./services/install";
import { synthSe } from "./services/synthSe";
import { wordLoader } from "./services/wordLoader";

// Kick off the (tiny) manifest request before React even renders.
void wordLoader.getManifest().catch(() => undefined);

// Capture `beforeinstallprompt` early — it can fire before React mounts.
initInstallPrompt();

// Browsers require a user gesture before audio can start; unlock on the first one.
const unlock = () => {
  synthSe.unlock();
  window.removeEventListener("pointerdown", unlock, true);
  window.removeEventListener("keydown", unlock, true);
};
window.addEventListener("pointerdown", unlock, true);
window.addEventListener("keydown", unlock, true);

const container = document.getElementById("root");
if (!container) throw new Error("#root element missing");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  EmptyState,
  UiBridgeProvider,
  createShellUiBridge,
  isEmbeddedHash,
} from "@hikoo-core/ai-weaver-ui/react";
import { pt } from "./i18n.js";
import { IdentityApp } from "./IdentityApp.js";

function syncEmbeddedClass(): void {
  document.documentElement.classList.toggle("is-embedded", isEmbeddedHash(window.location.hash));
}

syncEmbeddedClass();
window.addEventListener("hashchange", syncEmbeddedClass);

const host = document.getElementById("app");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <UiBridgeProvider
        bridge={createShellUiBridge()}
        fallback={
          <div className="standalone-fallback">
            <EmptyState
              title={pt("path.app.noBridgeTitle")}
              text={pt("path.app.noBridgeText")}
            />
          </div>
        }
      >
        <IdentityApp />
      </UiBridgeProvider>
    </StrictMode>,
  );
}

import { installFullscreenMenus } from "../../shared/fullscreenMenu.js";
import { bakeryPath, homePath } from "./lib/utils";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import "../../shared/quietTheme.css";
import "../../shared/purchaseReveal.css";

document.body.classList.add("arcade-home");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

installFullscreenMenus({ home: homePath, app: bakeryPath });

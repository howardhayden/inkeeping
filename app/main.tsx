import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ContinuityLab } from "./continuity-lab";
import "./globals.css";
import "./system-chain.css";
import "./workspace-window.css";
import "./controls.css";
import "./services.css";
import "./archives.css";
import "./reports.css";
import "./inline-value.css";
import "./terminal.css";
import "./search-fields.css";
import "./interaction.css";
import "./conversion.css";
import "./workspace-tools.css";

const root = document.getElementById("root");
if (!root) throw new Error("IN KEEPING could not find its application root.");

createRoot(root).render(
  <StrictMode>
    <ContinuityLab />
  </StrictMode>,
);

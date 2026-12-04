import React from "react";
import ReactDOM from "react-dom/client";
import { AuthProvider, LanguageProvider } from "@wawancellcomp/shared";
import App from "./App";
import "../../../packages/shared/src/styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LanguageProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </LanguageProvider>
  </React.StrictMode>
);

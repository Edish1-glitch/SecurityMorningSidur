import React, { useState } from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/assistant";
import "./styles.css";
import App, { applyTheme, loadState } from "./App";
import { PinScreen, SESSION_KEY } from "./PinScreen";

applyTheme(loadState().theme);

function AppGate() {
  const [authed, setAuthed] = useState(() => !!sessionStorage.getItem(SESSION_KEY));
  return <><div className="safe" />{authed ? <App /> : <PinScreen onAuth={() => setAuthed(true)} />}</>;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AppGate />
  </React.StrictMode>
);

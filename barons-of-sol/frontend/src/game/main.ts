import { mount } from "svelte";
import App from "./App.svelte";
import "./app.css";

const app = mount(App, { target: document.getElementById("app")! });

// The game itself needs no network once loaded. The service worker keeps the
// shell on the device so a phone in airplane mode still gets a table.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // A blocked or unsupported worker must never break play.
    });
  });
}

export default app;

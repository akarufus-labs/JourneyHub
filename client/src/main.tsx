import { createRoot } from "react-dom/client";
import App from "./App";
import "./theme.css";
import "./index.css";
import { Toaster } from "@/components/ui/toaster";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Root element not found");

document.title = "Journey Tracker";

createRoot(rootElement).render(
  <>
    <App />
    <Toaster />
  </>
);

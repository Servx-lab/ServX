import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import "@/lib/apiClient";
import { serverWake } from "@/lib/serverWake";

// Start the API while the visitor is still reading or signing in
serverWake().wakeIfQuiet();

createRoot(document.getElementById("root")!).render(<App />);

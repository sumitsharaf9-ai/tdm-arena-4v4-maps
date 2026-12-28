import { createRoot } from "react-dom/client";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource-variable/inter/index.css";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(<App />);

import { createRoot } from "react-dom/client";
import "./fonts";
import App from "./App";
import "./styles.css";
import "./editorial.css";
import { applyComfort, loadComfort } from "./comfort";

applyComfort(loadComfort());

createRoot(document.getElementById("root")!).render(<App />);

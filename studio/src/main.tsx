import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./tokens.css";
import "./swiss.css";
import "./white.css";

const container = document.getElementById("root");
if (!container) throw new Error("#root not found");

if (!(window as any).__STUDIO_BOOT__) {
  container.innerHTML =
    '<div style="padding:40px;color:#93a097;font:13px/1.7 sans-serif">缺少 __STUDIO_BOOT__。请通过 <code>npm run studio</code> 启动本地服务，而不是直接打开静态文件。</div>';
} else {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

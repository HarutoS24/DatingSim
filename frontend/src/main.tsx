import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./index.css";
import App from "./App.tsx";
import { DevPage } from "./pages/DevPage";

// 開発者パネル `/dev` は import.meta.env.DEV が真の時だけ Route として登録する。
// 本番ビルドでは未登録になるので `/dev` に来ても "/" の <App /> へ落ちる。
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        {import.meta.env.DEV && <Route path="/dev" element={<DevPage />} />}
        {/* 未知のパスはトップへフォールバック */}
        <Route path="*" element={<App />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);

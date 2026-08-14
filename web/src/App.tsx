import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import BrandMark from "./components/BrandMark";
import HomeIcon from "./components/HomeIcon";
import PlatformMark from "./components/PlatformMark";
import UserMenu from "./components/UserMenu";
import Overview from "./pages/Overview";
import Platform from "./pages/Platform";
import AutomationDetail from "./pages/AutomationDetail";

export default function App() {
  return (
    <div className="app">
      <aside className="sidebar">
        <NavLink to="/" end className="brand">
          <BrandMark size={28} />
          <span>QuartaVia</span>
        </NavLink>
        <nav className="nav" aria-label="Principal">
          <NavLink to="/" end>
            <HomeIcon />
            Início
          </NavLink>
          <NavLink to="/platform/make">
            <PlatformMark platform="make" size={18} />
            Make
          </NavLink>
          <NavLink to="/platform/n8n">
            <PlatformMark platform="n8n" size={18} />
            n8n
          </NavLink>
        </nav>
        <div className="sidebar-spacer" aria-hidden="true" />
        <UserMenu />
      </aside>
      <main className="main">
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/platform/:platform" element={<Platform />} />
          <Route path="/automations/:id" element={<AutomationDetail />} />
          <Route path="/tags" element={<Navigate to="/" replace />} />
          <Route path="/tags/:tag" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

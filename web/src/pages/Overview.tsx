import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import BrandMark from "../components/BrandMark";
import PlatformMark from "../components/PlatformMark";
import { getAutomationStats, type AutomationStats, type PlatformStats } from "../services/automations";

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value);
}

function coverage(stats: PlatformStats) {
  if (stats.total === 0) return "Nenhum fluxo sincronizado";
  if (stats.documented === stats.total) return "Documentação completa";
  return `${formatNumber(stats.documented)} de ${formatNumber(stats.total)} documentados`;
}

export default function Overview() {
  const [stats, setStats] = useState<AutomationStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAutomationStats().then(setStats).catch((err: Error) => setError(err.message));
  }, []);

  if (error) {
    return (
      <div className="notice notice--error" role="alert">
        {error}
      </div>
    );
  }

  if (!stats) return <div className="state">Carregando início…</div>;

  return (
    <div className="home">
      <header className="home-hero">
        <div className="home-brand">
          <BrandMark size={40} />
          <span>QuartaVia</span>
        </div>
        <h1 className="page-title">Documentação de ferramentas</h1>
        <p className="lede">
          Um lugar para navegar pelas principais ferramentas internas, consultar a documentação
          gerada automaticamente e entender rapidamente como cada fluxo se conecta.
        </p>
      </header>

      <section className="home-about" aria-label="Sobre o sistema">
        <h2 className="section-label">O que este sistema faz</h2>
        <ul className="home-points">
          <li>Centraliza ferramentas e fluxos internos em um só lugar.</li>
          <li>Permite navegar pela documentação das principais ferramentas usadas pela empresa.</li>
          <li>Mostra status, pastas, projetos e integrações com a mesma leitura.</li>
          <li>Ajuda a entender entradas, saídas e conexões principais de cada fluxo.</li>
        </ul>
      </section>

      <section className="home-platforms" aria-label="Ferramentas">
        <h2 className="section-label">Comece por uma ferramenta</h2>
        <div className="platform-grid">
          <PlatformCard
            platform="make"
            name="Make"
            stats={stats.make}
            href="/platform/make"
            action="Abrir Make"
          />
          <PlatformCard
            platform="n8n"
            name="n8n"
            stats={stats.n8n}
            href="/platform/n8n"
            action="Abrir n8n"
          />
        </div>
      </section>

      <section className="home-stats" aria-label="Números gerais">
        <Stat label="Total" value={stats.total} />
        <Stat label="Documentadas" value={stats.documented} />
        <Stat label="Ativas" value={stats.active} />
        <Stat label="Inativas" value={stats.inactive} />
      </section>
    </div>
  );
}

function PlatformCard({
  platform,
  name,
  stats,
  href,
  action,
}: {
  platform: "make" | "n8n";
  name: string;
  stats: PlatformStats;
  href: string;
  action: string;
}) {
  return (
    <Link className="platform-card" to={href}>
      <div className="platform-card__head">
        <PlatformMark platform={platform} size={48} />
        <div>
          <h3>{name}</h3>
          <p>{coverage(stats)}</p>
        </div>
      </div>
      <dl className="platform-card__meta">
        <div>
          <dt>Fluxos</dt>
          <dd>{formatNumber(stats.total)}</dd>
        </div>
        <div>
          <dt>Documentados</dt>
          <dd>{formatNumber(stats.documented)}</dd>
        </div>
      </dl>
      <span className="qv-btn qv-btn--primary">{action}</span>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="quiet-stat">
      <span className="quiet-stat__label">{label}</span>
      <span className="quiet-stat__value">{formatNumber(value)}</span>
    </div>
  );
}

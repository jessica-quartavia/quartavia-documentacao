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
  return `${formatNumber(stats.total)} automações`;
}

function documentedPct(stats: AutomationStats) {
  if (stats.total === 0) return "—";
  return `${Math.round((stats.documented / stats.total) * 100)}%`;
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

  if (!stats) {
    return (
      <div className="skeleton" aria-busy="true" aria-label="Carregando início">
        <div className="skeleton-line skeleton-line--lg" />
        <div className="skeleton-line skeleton-line--md" />
        <div className="platform-grid">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      </div>
    );
  }

  return (
    <div className="home">
      <header className="home-hero">
        <div className="home-brand">
          <BrandMark size={28} />
          <span>QuartaVia</span>
        </div>
        <h1 className="page-title">Documentação de ferramentas</h1>
        <p className="lede">
          Navegue pelas ferramentas internas, consulte a documentação gerada automaticamente
          e entenda como cada fluxo se conecta.
        </p>
      </header>

      <section className="home-platforms" aria-label="Ferramentas">
        <h2 className="section-label">Ferramentas</h2>
        <div className="platform-grid">
          <PlatformCard
            platform="make"
            name="Make"
            stats={stats.make}
            href="/platform/make"
          />
          <PlatformCard
            platform="n8n"
            name="n8n"
            stats={stats.n8n}
            href="/platform/n8n"
          />
        </div>
      </section>

      <section className="home-stats" aria-label="Números gerais">
        <Stat label="Ferramentas documentadas" value={formatNumber(stats.documented)} />
        <Stat label="Ativas" value={formatNumber(stats.active)} />
        <Stat label="Inativas" value={formatNumber(stats.inactive)} />
        <Stat label="Documentadas" value={documentedPct(stats)} />
      </section>
    </div>
  );
}

function PlatformCard({
  platform,
  name,
  stats,
  href,
}: {
  platform: "make" | "n8n";
  name: string;
  stats: PlatformStats;
  href: string;
}) {
  return (
    <Link className="platform-card" to={href}>
      <div className="platform-card__head">
        <PlatformMark platform={platform} size={56} />
        <div>
          <h3>{name}</h3>
          <p>{coverage(stats)}</p>
        </div>
      </div>
      <dl className="platform-card__meta">
        <div>
          <dt>Ativas</dt>
          <dd>{formatNumber(stats.active)} ativas · {formatNumber(stats.inactive)} inativas</dd>
        </div>
      </dl>
      <span className="platform-card__cta">Explorar →</span>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="quiet-stat">
      <span className="quiet-stat__value">{value}</span>
      <span className="quiet-stat__label">{label}</span>
    </div>
  );
}

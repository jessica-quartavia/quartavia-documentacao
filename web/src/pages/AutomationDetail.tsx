import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import BackButton from "../components/BackButton";
import { displayName, displayTags, folderLabel, MARKETING_TAG } from "../lib/display";
import { getAutomationById, type AutomationDetail } from "../services/automations";

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string" && item.trim()) : [];
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR");
}

export default function AutomationDetail() {
  const { id } = useParams();
  const [item, setItem] = useState<AutomationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!id) return;
    getAutomationById(id).then(setItem).catch((err: Error) => setError(err.message));
  }, [id]);

  if (error) {
    return (
      <div>
        <BackButton fallback="/" />
        <div className="notice notice--error" role="alert">{error}</div>
      </div>
    );
  }
  if (!item) {
    return (
      <div>
        <BackButton fallback="/" />
        <div className="skeleton" aria-busy="true" aria-label="Carregando automação">
          <div className="skeleton-line skeleton-line--lg" />
          <div className="skeleton-line skeleton-line--md" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      </div>
    );
  }

  const doc = item.documentation;
  const inputs = asList(doc?.inputs);
  const outputs = asList(doc?.outputs);
  const observations = asList(doc?.observations);
  const integrations = asList(doc?.integrations);
  const connections = item.connections?.length ? item.connections : integrations;
  const folder = folderLabel(item.folder_name, item.platform);
  const tags = displayTags(item.platform, item.tags);
  const title = displayName(item.name) || item.name;

  async function handleExportPdf() {
    if (!item) return;
    setPdfError(null);
    setExportingPdf(true);
    try {
      const { exportAutomationPdf } = await import("../pdf/exportAutomationPdf");
      await exportAutomationPdf(item);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : "Não foi possível gerar o PDF.");
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="doc-page">
      <BackButton fallback={`/platform/${item.platform}`} />
      <header className="doc-header">
        <div className="header-block">
          <h1>{title}</h1>
          <div className="chips">
            <span className="badge">{item.platform === "make" ? "Make" : "n8n"}</span>
            <span className="badge">
              <span className={`dot ${item.active ? "on" : ""}`} />
              {item.active ? "Ativa" : "Inativa"}
            </span>
            {tags.map((tag) => (
              <span className={`badge ${tag === MARKETING_TAG ? "badge--marketing" : ""}`} key={tag}>
                {tag}
              </span>
            ))}
            {item.documentation_status === "pending" ? <span className="badge">Documentação pendente</span> : null}
            {item.documentation_status === "error" ? <span className="badge">Erro na documentação</span> : null}
          </div>
        </div>
        <div className="header-actions">
          {item.source_url ? (
            <a className="open-btn" href={item.source_url} target="_blank" rel="noopener noreferrer">
              {item.platform === "make" ? "Abrir no Make" : "Abrir no n8n"}
            </a>
          ) : null}
          <button type="button" className="ghost-btn" onClick={() => void handleExportPdf()} disabled={exportingPdf}>
            <DownloadIcon />
            {exportingPdf ? "Gerando PDF…" : "Exportar PDF"}
          </button>
        </div>
        {pdfError ? (
          <div className="notice notice--error" role="alert">
            {pdfError}
          </div>
        ) : null}
      </header>

      <div className="section">
        <div className="meta">
          <span>{item.platform === "n8n" ? "Projeto" : "Pasta"} {folder}</span>
          <span>Criada em {formatDate(item.created_at_source)}</span>
          <span>Atualização {formatDate(item.updated_at_source)}</span>
        </div>
      </div>

      {!doc ? (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true"><EmptyDocIcon /></span>
          <p className="empty-state__title">
            {item.documentation_status === "error" ? "Documentação indisponível" : "Documentação ausente"}
          </p>
          <p className="empty-state__sub">
            {item.documentation_status === "error"
              ? "A documentação desta automação falhou. O restante do catálogo permanece disponível."
              : "A documentação ainda não foi gerada para este fluxo."}
          </p>
        </div>
      ) : (
        <>
          {doc.summary ? (
            <section className="doc-lead">
              <h2>O que essa automação faz</h2>
              <p>{doc.summary}</p>
            </section>
          ) : null}
          {doc.purpose ? (
            <section className="section doc-block">
              <h2>Objetivo</h2>
              <p>{doc.purpose}</p>
            </section>
          ) : null}
          {doc.trigger_description ? (
            <section className="section doc-block">
              <h2>Como ela começa</h2>
              <p>{doc.trigger_description}</p>
            </section>
          ) : null}
          {doc.flow_description ? (
            <section className="section doc-block">
              <h2>Como funciona</h2>
              <p>{doc.flow_description}</p>
            </section>
          ) : null}
          {connections.length ? (
            <section className="section doc-block">
              <h2>Conexões principais</h2>
              <div className="flow">
                {connections.map((name, index) => (
                  <span className="flow-item" key={`${name}-${index}`}>
                    {index > 0 ? <span className="arrow">→</span> : null}
                    <span className="flow-node">{name}</span>
                  </span>
                ))}
              </div>
            </section>
          ) : null}
          {inputs.length || outputs.length ? (
            <div className="doc-io">
              {inputs.length ? (
                <section className="section doc-block">
                  <h2>Principais informações utilizadas</h2>
                  <div className="stack">
                    {inputs.map((entry) => (
                      <div className="flow-card" key={entry}>
                        {entry}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
              {outputs.length ? (
                <section className="section doc-block">
                  <h2>O que ela produz</h2>
                  <div className="stack">
                    {outputs.map((entry) => (
                      <div className="flow-card" key={entry}>
                        {entry}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}
          {integrations.length ? (
            <section className="section doc-block">
              <h2>Integrações</h2>
              <div className="chips">
                {integrations.map((entry) => (
                  <span className="badge" key={entry}>
                    {entry}
                  </span>
                ))}
              </div>
            </section>
          ) : null}
          {observations.length ? (
            <section className="section doc-block">
              <h2>Informações importantes</h2>
              <div className="callout">
                <div className="stack">
                  {observations.map((entry) => (
                    <p key={entry}>{entry}</p>
                  ))}
                </div>
              </div>
            </section>
          ) : null}
        </>
      )}

      <details className="tech">
        <summary>Ver detalhes técnicos</summary>
        <pre>{JSON.stringify(item.technical, null, 2)}</pre>
      </details>
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 2.5v7.2M8 9.7 5.4 7.1M8 9.7l2.6-2.6M3 12.5h10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EmptyDocIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.5 2.5h5.2L12.5 5.3V13a.5.5 0 0 1-.5.5H4.5A.5.5 0 0 1 4 13V3a.5.5 0 0 1 .5-.5Z" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9.5 2.6V5.5H12" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

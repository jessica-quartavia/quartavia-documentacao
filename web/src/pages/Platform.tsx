import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import BackButton from "../components/BackButton";
import PlatformMark from "../components/PlatformMark";
import {
  displayName,
  displayTags,
  folderLabel,
  hasDisplayTag,
  isFallbackFolder,
  isMarketingFolder,
  MARKETING_TAG,
  matchesPeriod,
  PERIOD_OPTIONS,
  type PeriodFilter,
} from "../lib/display";
import { rankGroups } from "../lib/search";
import {
  getAutomationsByPlatform,
  getN8nFolders,
  type AutomationListItem,
  type N8nFolder,
  type Platform,
} from "../services/automations";

function formatShortDate(value: string) {
  return new Date(value).toLocaleDateString("pt-BR");
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.2 10.2 13 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function EmptyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5 7.5h6M5 10h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg className="group-folder-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M10.4 4.5H4.75A1.75 1.75 0 0 0 3 6.25v11.5A1.75 1.75 0 0 0 4.75 19.5h14.5A1.75 1.75 0 0 0 21 17.75V8.75A1.75 1.75 0 0 0 19.25 7h-6.1L11.7 4.95a1.75 1.75 0 0 0-1.3-.45Z"
      />
    </svg>
  );
}

function sortRows(rows: AutomationListItem[]) {
  return [...rows].sort((a, b) => {
    const aTime = a.updated_at_source ? new Date(a.updated_at_source).getTime() : 0;
    const bTime = b.updated_at_source ? new Date(b.updated_at_source).getTime() : 0;
    if (aTime !== bTime) return bTime - aTime;
    return (a.name || "").localeCompare(b.name || "", "pt-BR");
  });
}

export default function Platform() {
  const { platform } = useParams();
  const [params, setParams] = useSearchParams();
  const current = platform === "n8n" ? "n8n" : "make";
  const q = params.get("q") || "";
  const status = params.get("status") || "all";
  const tag = params.get("tag") || "";
  const period = (PERIOD_OPTIONS.some((item) => item.value === params.get("period"))
    ? params.get("period")
    : "all") as PeriodFilter;

  const [items, setItems] = useState<AutomationListItem[] | null>(null);
  const [n8nFolders, setN8nFolders] = useState<N8nFolder[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAutomationsByPlatform(current as Platform, { status })
      .then((res) => setItems(res.automations))
      .catch((err: Error) => setError(err.message));
  }, [current, status]);

  useEffect(() => {
    if (current !== "n8n") return;
    getN8nFolders()
      .then((res) => setN8nFolders(res.folders || []))
      .catch(() => setN8nFolders([]));
  }, [current]);

  const grouped = useMemo(() => {
    const rows = (items || []).filter((item) => matchesPeriod(item.updated_at_source, period));
    const map = new Map<string, AutomationListItem[]>();
    for (const item of rows) {
      const key = folderLabel(item.folder_name, current);
      const list = map.get(key) || [];
      list.push(item);
      map.set(key, list);
    }

    const folderOrder = new Map<string, number>();
    n8nFolders.forEach((folder, index) => {
      if (!folder.name) return;
      folderOrder.set(folder.name, folder.sortIndex ?? index);
    });

    const filtered = [...map.entries()]
      .map(([folder, groupRows]) => {
        const folderIsMarketing = isMarketingFolder(current, folder, groupRows);
        if (tag && !groupRows.some((item) => hasDisplayTag(item.platform, item.tags, tag))) {
          return null;
        }
        const visibleRows = tag
          ? groupRows.filter((item) => hasDisplayTag(item.platform, item.tags, tag))
          : groupRows;
        if (visibleRows.length === 0) return null;
        return { folder, rows: sortRows(visibleRows), folderIsMarketing };
      })
      .filter((group): group is { folder: string; rows: AutomationListItem[]; folderIsMarketing: boolean } => Boolean(group));

    return rankGroups(filtered, q, current, folderOrder).map((group) => ({
      ...group,
      folderIsMarketing: isMarketingFolder(current, group.folder, group.rows),
    }));
  }, [items, current, n8nFolders, period, tag, q]);

  function update(next: Record<string, string>) {
    const copy = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (!value || value === "all") copy.delete(key);
      else copy.set(key, value);
    }
    setParams(copy);
  }

  if (error) {
    return (
      <div>
        <BackButton fallback="/" />
        <div className="notice notice--error" role="alert">{error}</div>
      </div>
    );
  }

  const groupNoun = current === "n8n" ? "projeto" : "pasta";
  const hasFilters = Boolean(q || tag || period !== "all" || status !== "all");
  const visibleCount = grouped.reduce((total, group) => total + group.rows.length, 0);

  return (
    <div>
      <BackButton fallback="/" />
      <header className="page-header">
        <div className="page-heading">
          <PlatformMark platform={current} size={40} />
          <div>
            <h1 className="page-title">{current === "make" ? "Make" : "n8n"}</h1>
            <p className="lede">
              {current === "n8n"
                ? "Navegue pelos projetos e abra a documentação de cada fluxo."
                : "Busque, filtre e abra a documentação de cada fluxo."}
            </p>
          </div>
        </div>
        {current === "make" ? (
          <p className="info-note">Ferramenta mais utilizada pela equipe de Marketing.</p>
        ) : null}
      </header>

      <div className="toolbar">
        <label className="search-field">
          <SearchIcon />
          <input
            className="search"
            placeholder="Buscar por nome, pasta ou tag"
            value={q}
            onChange={(event) => update({ q: event.target.value })}
            aria-label="Buscar"
          />
        </label>
        <select className="select" value={status} onChange={(event) => update({ status: event.target.value })} aria-label="Status">
          <option value="all">Todas</option>
          <option value="active">Ativas</option>
          <option value="inactive">Inativas</option>
        </select>
        <select
          className={`select${tag === MARKETING_TAG ? " select--marketing" : ""}`}
          value={tag}
          onChange={(event) => update({ tag: event.target.value })}
          aria-label="Filtrar por tag"
        >
          <option value="">Todas as tags</option>
          <option value={MARKETING_TAG}>{MARKETING_TAG}</option>
        </select>
        <select
          className="select"
          value={period}
          onChange={(event) => update({ period: event.target.value })}
          aria-label="Filtrar por período"
        >
          {PERIOD_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {!items ? (
        <div className="skeleton" aria-busy="true" aria-label="Carregando fluxos">
          <div className="skeleton-line skeleton-line--md" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      ) : visibleCount === 0 ? (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true"><EmptyIcon /></span>
          <p className="empty-state__title">{hasFilters ? "Nenhum resultado" : "Nenhuma automação"}</p>
          <p className="empty-state__sub">
            {hasFilters ? "Ajuste a busca ou os filtros para ver outros fluxos." : "Nenhum fluxo nesta ferramenta."}
          </p>
        </div>
      ) : (
        grouped.map((group) => (
          <section className="group" key={group.folder}>
            <header className="group-head">
              <div className="group-head-main">
                <FolderIcon />
                <div>
                  <p className="group-kicker">
                    {isFallbackFolder(group.folder) ? groupNoun : current === "n8n" ? "Projeto" : "Pasta"}
                  </p>
                  <div className="group-title-row">
                    <h2>{group.folder}</h2>
                    {current === "n8n" && group.folderIsMarketing ? (
                      <span className="badge badge--marketing">{MARKETING_TAG}</span>
                    ) : null}
                  </div>
                </div>
              </div>
              <span className="group-count">
                {group.rows.length} {group.rows.length === 1 ? "fluxo" : "fluxos"}
              </span>
            </header>
            <div className="list">
              {group.rows.map((item) => {
                const tags = displayTags(item.platform, item.tags);
                const caption = [folderLabel(item.folder_name, item.platform), item.updated_at_source ? formatShortDate(item.updated_at_source) : null]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <Link className="row" key={item.id} to={`/automations/${item.id}`}>
                    <div>
                      <h3>{displayName(item.name) || item.name}</h3>
                      <div className="chips">
                        <span className="badge">{item.platform === "make" ? "Make" : "n8n"}</span>
                        <span className="badge">
                          <span className={`dot ${item.active ? "on" : ""}`} />
                          {item.active ? "Ativa" : "Inativa"}
                        </span>
                        {tags.map((name) => (
                          <span className={`badge ${name === MARKETING_TAG ? "badge--marketing" : ""}`} key={name}>
                            {name}
                          </span>
                        ))}
                      </div>
                      {caption ? <p className="row-caption">{caption}</p> : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

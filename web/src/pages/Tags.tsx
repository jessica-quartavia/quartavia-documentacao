import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getTags } from "../services/automations";

export default function Tags() {
  const { tag } = useParams();
  const navigate = useNavigate();
  const [tags, setTags] = useState<Array<{ name: string; count: number }> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getTags().then((res) => setTags(res.tags)).catch((err: Error) => setError(err.message));
  }, []);

  if (error) return <div className="state error">{error}</div>;
  if (!tags) return <div className="state">Carregando tags…</div>;

  return (
    <div>
      <h1 className="page-title">Tags</h1>
      <p className="lede">As tags vêm da origem. Não há classificação automática por área.</p>
      {tags.length === 0 ? (
        <div className="state">Nenhuma tag cadastrada ainda.</div>
      ) : (
        <div className="list">
          {tags.map((item) => (
            <button
              key={item.name}
              className="row"
              onClick={() => navigate(`/platform/make?tag=${encodeURIComponent(item.name)}`)}
            >
              <div>
                <h3>{item.name}</h3>
                <div className="meta">{item.count} automações</div>
              </div>
            </button>
          ))}
        </div>
      )}
      {tag ? (
        <p className="lede" style={{ marginTop: 24 }}>
          Filtrar Make por <strong>{tag}</strong>. Também é possível abrir{" "}
          <Link to={`/platform/n8n?tag=${encodeURIComponent(tag)}`}>n8n</Link>.
        </p>
      ) : null}
    </div>
  );
}

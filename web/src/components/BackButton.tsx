import { useLocation, useNavigate } from "react-router-dom";

type BackButtonProps = {
  fallback: string;
};

export default function BackButton({ fallback }: BackButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();

  function handleBack() {
    const index = window.history.state?.idx;
    if (typeof index === "number" && index > 0) {
      navigate(-1);
      return;
    }

    const referrer = document.referrer;
    if (referrer) {
      try {
        const url = new URL(referrer);
        if (url.origin === window.location.origin && url.pathname !== location.pathname) {
          navigate(-1);
          return;
        }
      } catch {
        // ignore invalid referrer
      }
    }

    navigate(fallback);
  }

  return (
    <button type="button" className="back-btn" onClick={handleBack}>
      <span aria-hidden="true">←</span>
      Voltar
    </button>
  );
}

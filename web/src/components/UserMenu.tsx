import { useAuth } from "../contexts/AuthContext";

export default function UserMenu() {
  const { user, signOut } = useAuth();
  if (!user) return null;

  const metadata = user.user_metadata || {};
  const name =
    (typeof metadata.full_name === "string" && metadata.full_name.trim()) ||
    (typeof metadata.name === "string" && metadata.name.trim()) ||
    (user.email ? user.email.split("@")[0] : "Usuário");

  return (
    <div className="user-menu">
      <div className="user-menu__identity">
        <strong>{name}</strong>
        <span>{user.email}</span>
      </div>
      <button type="button" className="user-menu__logout" onClick={() => void signOut()}>
        Sair
      </button>
    </div>
  );
}

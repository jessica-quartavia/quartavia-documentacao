import type { Platform } from "../services/automations";

type PlatformMarkProps = {
  platform: Platform;
  size?: number;
};

export default function PlatformMark({ platform, size = 40 }: PlatformMarkProps) {
  const isMake = platform === "make";

  return (
    <img
      className="platform-mark"
      src={isMake ? "/make-icon.png" : "/n8n-logo.webp"}
      alt={isMake ? "Make" : "n8n"}
      width={size}
      height={size}
    />
  );
}

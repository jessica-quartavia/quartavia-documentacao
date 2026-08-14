type BrandMarkProps = {
  size?: number;
};

export default function BrandMark({ size = 32 }: BrandMarkProps) {
  return (
    <img
      className="brand-mark"
      src="/favicon.ico"
      alt="QuartaVia"
      width={size}
      height={size}
    />
  );
}

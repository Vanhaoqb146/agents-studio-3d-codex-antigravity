export function StudioLogo({ size = 34 }: { readonly size?: number }) {
  return (
    <img
      src="/logo.svg"
      alt="Agent Studio 3D"
      width={size}
      height={size}
      className="shrink-0 rounded-xl shadow-sm"
    />
  );
}

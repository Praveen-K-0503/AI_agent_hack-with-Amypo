interface AuraLogoProps {
  size?: number;
  withWordmark?: boolean;
  inverted?: boolean;
  subtitle?: string;
  className?: string;
}

/**
 * Official AMYPO brand logo component.
 * Uses the authentic /amypo-logo.png mark with seamless background blending
 * on light surfaces and a clean alabaster pill frame on dark surfaces.
 */
export function AuraLogo({
  size = 34,
  withWordmark = false,
  inverted = false,
  subtitle,
  className = "",
}: AuraLogoProps) {
  const height = withWordmark ? Math.max(26, Math.round(size * 0.92)) : Math.max(24, Math.round(size * 0.85));
  const subColor = inverted ? "text-[#9EB3AC]" : "text-[#5E706A]";
  const campusColor = inverted ? "text-[#F4F1EA]/85" : "text-[#122620]/75";

  return (
    <span className={`inline-flex items-center gap-2 select-none group ${className}`}>
      <span
        className={`inline-flex items-center transition-transform duration-300 group-hover:scale-[1.03] ${
          inverted ? "bg-[#F4F1EA] rounded-lg px-2 py-1 shadow-sm" : ""
        }`}
      >
        <img
          src="/amypo-logo.png"
          alt="Amypo"
          style={{ height: `${height}px`, width: "auto" }}
          className={`object-contain ${inverted ? "" : "mix-blend-multiply"}`}
          draggable={false}
        />
      </span>

      {withWordmark && (
        <span className="flex flex-col leading-none">
          <span className={`text-[10px] font-bold tracking-[0.16em] uppercase ${campusColor}`}>
            Campus
          </span>
          {subtitle && (
            <span className={`text-[9px] font-medium tracking-[0.04em] mt-0.5 ${subColor}`}>
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

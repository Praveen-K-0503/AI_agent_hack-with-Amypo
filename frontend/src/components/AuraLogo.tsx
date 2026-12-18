interface AuraLogoProps {
  size?: number;
  withWordmark?: boolean;
  inverted?: boolean;
  subtitle?: string;
  className?: string;
}

/**
 * Bespoke geometric monogram for AURA.
 * Dual interlocking cobalt orbit arcs frame a precision 'A' apex with a
 * burnt-vermilion focal oversight node.
 */
export function AuraLogo({
  size = 34,
  withWordmark = false,
  inverted = false,
  subtitle,
  className = "",
}: AuraLogoProps) {
  const tileBg = inverted ? "#F4F1EA" : "#122620";
  const primaryStroke = inverted ? "#122620" : "#F4F1EA";
  const accentCobalt = inverted ? "#0F6B5B" : "#34C38F";
  const accentVermilion = "#B4690E";
  const wordmarkColor = inverted ? "text-[#F4F1EA]" : "text-[#122620]";
  const subColor = inverted ? "text-[#9EB3AC]" : "text-[#5E706A]";

  return (
    <span className={`inline-flex items-center gap-2.5 select-none group ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="AURA logo"
        className="flex-shrink-0 transition-transform duration-300 group-hover:scale-[1.05]"
      >
        <rect width="40" height="40" rx="11" fill={tileBg} />
        <rect
          x="1"
          y="1"
          width="38"
          height="38"
          rx="10"
          stroke={inverted ? "rgba(18,38,32,0.08)" : "rgba(244,241,234,0.14)"}
          strokeWidth="1"
        />
        <path
          d="M10.5 23.5C11.8 14.8 19.6 9.2 27.6 11.4"
          stroke={accentCobalt}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M29.5 16.5C28.2 25.2 20.4 30.8 12.4 28.6"
          stroke={accentCobalt}
          strokeWidth="1.9"
          strokeLinecap="round"
          opacity="0.55"
        />
        <path
          d="M12.6 28.5L20 10.6L27.4 28.5"
          stroke={primaryStroke}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15.8 22.8C18.2 21.3 21.8 21.3 24.2 22.8"
          stroke={primaryStroke}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="20" cy="18.2" r="2.2" fill={accentVermilion} />
      </svg>

      {withWordmark && (
        <span className="flex flex-col leading-none">
          <span className={`text-[15px] font-bold tracking-[0.2em] uppercase ${wordmarkColor}`}>
            Aura
          </span>
          {subtitle && (
            <span className={`text-[9.5px] font-medium tracking-[0.06em] mt-1 ${subColor}`}>
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

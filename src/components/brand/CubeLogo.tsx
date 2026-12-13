type CubeLogoProps = {
  className?: string;
};

export function CubeLogo({ className }: CubeLogoProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <g fill="currentColor" stroke="rgba(0, 0, 0, 0.55)" strokeWidth="0.9" strokeLinejoin="round">
        <path d="M16 3 27.5 9.5 16 16 4.5 9.5Z" fillOpacity="0.95" />
        <path d="M4.5 9.5 16 16v13L4.5 22.5Z" fillOpacity="0.62" />
        <path d="M16 16 27.5 9.5v13L16 29Z" fillOpacity="0.8" />
        <path
          d="M12.17 5.17 23.67 11.67M8.33 7.33l11.5 6.5M19.83 5.17 8.33 11.67M23.67 7.33 12.17 13.83M4.5 13.83 16 20.33M4.5 18.17 16 24.67M8.33 11.67v13M12.17 13.83v13M16 20.33 27.5 13.83M16 24.67l11.5-6.5M19.83 13.83v13M23.67 11.67v13"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

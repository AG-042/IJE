export default function IjeCompanion({ expression = "curious", className = "" }) {
  return (
    <div
      className={`companion companion-${expression} ${className}`.trim()}
      aria-hidden="true"
    >
      <svg viewBox="0 0 180 180" role="img">
        <g className="companion-spark">
          <path d="M144 24v18M135 33h18" />
          <circle cx="157" cy="53" r="4" />
        </g>
        <path
          className="companion-body"
          d="M91 25c35-2 62 20 66 54 5 42-16 73-55 79-40 6-73-13-79-50-7-40 19-80 68-83Z"
        />
        <path className="companion-accent" d="M43 43c-8-13 0-25 13-24 10 1 15 8 14 18-10-1-19 1-27 6Z" />
        <g className="companion-face">
          <g className="companion-eyes">
            <ellipse cx="68" cy="80" rx="8" ry="10" />
            <ellipse cx="112" cy="80" rx="8" ry="10" />
            <circle className="companion-eye-light" cx="71" cy="76" r="2.5" />
            <circle className="companion-eye-light" cx="115" cy="76" r="2.5" />
          </g>
          <path className="companion-mouth companion-mouth-soft" d="M78 108q12 9 24 0" />
          <path className="companion-mouth companion-mouth-happy" d="M73 105q17 23 34 0" />
          <ellipse className="companion-mouth companion-mouth-thinking" cx="91" cy="109" rx="6" ry="5" />
        </g>
        <path className="companion-arm companion-arm-left" d="M32 102q-16 4-19 18" />
        <path className="companion-arm companion-arm-right" d="M149 102q15 2 19 14" />
      </svg>
    </div>
  );
}

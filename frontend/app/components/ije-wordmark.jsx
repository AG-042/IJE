import Image from "next/image";
import Link from "next/link";

export default function IjeWordmark({ href = "/", label = "IJE home", className = "", caption, onClick }) {
  return (
    <Link className={`wordmark ${className}`.trim()} href={href} aria-label={label} onClick={onClick}>
      <span className="wordmark-lockup">
        <Image className="wordmark-symbol" src="/icon.png" alt="" width={36} height={36} unoptimized />
        <span>IJE<span className="wordmark-dot">.</span></span>
      </span>
      {caption ? <span className="dashboard-brand-caption">{caption}</span> : null}
    </Link>
  );
}

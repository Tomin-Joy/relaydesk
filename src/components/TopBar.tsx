import type { ReactNode } from "react";

export default function TopBar({
  title,
  subtitle,
  left,
  right,
  onTitleClick,
}: {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
  onTitleClick?: () => void;
}) {
  return (
    <header className="topbar">
      {left}
      <div
        className="topbar-title"
        onClick={onTitleClick}
        role={onTitleClick ? "button" : undefined}
        title={onTitleClick ? "Rename" : undefined}
      >
        {title}
        {subtitle ? <span className="topbar-sub">{subtitle}</span> : null}
      </div>
      {right}
    </header>
  );
}

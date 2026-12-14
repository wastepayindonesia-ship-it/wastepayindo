import type React from "react";

export interface EmbrixModuleHeaderProps {
  stage?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

/**
 * Header standar Embrix (.em-phead) yang dipakai seragam oleh seluruh modul
 * Backoffice Mitra maupun SaaS Control Tower.
 */
export default function EmbrixModuleHeader({
  stage,
  title,
  subtitle,
  actions,
}: EmbrixModuleHeaderProps) {
  return (
    <div className="em-phead">
      <div className="em-phead-text">
        {stage && (
          <span className="em-pill">
            <span className="em-pill-dot" />
            {stage}
          </span>
        )}
        <h1 className={stage ? "mt-2" : ""}>{title}</h1>
        {subtitle && <p className="mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="em-phead-actions">{actions}</div>}
    </div>
  );
}

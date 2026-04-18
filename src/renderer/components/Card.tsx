import React from "react";
import "./Card.css";

export interface CardProps {
  /** Short, all-lowercase eyebrow label. */
  eyebrow?: string;
  /** Display title. */
  title: React.ReactNode;
  /** Optional right-aligned metadata (counts, timestamps). */
  meta?: React.ReactNode;
  /** Optional bottom action row (buttons, links). */
  footer?: React.ReactNode;
  tone?: "default" | "warm" | "muted";
  dense?: boolean;
  children?: React.ReactNode;
  onClick?: () => void;
}

export const Card: React.FC<CardProps> = ({
  eyebrow,
  title,
  meta,
  footer,
  tone = "default",
  dense = false,
  children,
  onClick,
}) => {
  return (
    <section
      className={`card card--${tone}${dense ? " card--dense" : ""}${onClick ? " card--clickable" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <header className="card__head">
        <div className="card__titles">
          {eyebrow && <span className="card__eyebrow">{eyebrow}</span>}
          <h3 className="card__title">{title}</h3>
        </div>
        {meta && <div className="card__meta">{meta}</div>}
      </header>
      {children && <div className="card__body">{children}</div>}
      {footer && <footer className="card__foot">{footer}</footer>}
    </section>
  );
};

import { useState } from "react";
import { useOutsideClick } from "../../hooks/useOutsideClick";
import { Button } from "../Buttons/Button";
import { ReaderSelect } from "../Reader/ReaderSelect";
import { priorities, statuses } from "./fromMarkdown";

export type BoardFilters = Partial<Record<"project" | "status" | "priority", string>>;

export function TicketFilters({ filters, projects, onChange }: {
  filters: BoardFilters;
  projects: string[];
  onChange: (filters: BoardFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const { outsideClickRef } = useOutsideClick<HTMLDivElement>(() => setOpen(false));
  const count = Object.values(filters).filter(Boolean).length;
  const fields = [
    { key: "project", label: "Project", values: projects },
    { key: "status", label: "Status", values: statuses },
    { key: "priority", label: "Priority", values: priorities },
  ] as const;

  function close() {
    outsideClickRef.current?.querySelector("button")?.focus();
    setOpen(false);
  }

  return (
    <div className="ticketFilters" ref={outsideClickRef}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => { if (open && event.key === "Escape") close(); }}>
      <Button isSmall addedClassName={count ? "is-active" : ""} aria-expanded={open}
        aria-controls={open ? "ticket-filters" : undefined} onClick={() => setOpen(!open)}>
        {count ? `Filter · ${count}` : "Filter"}
      </Button>
      {open && <div id="ticket-filters" className="ui-panel filterPanel" role="group" aria-label="Ticket filters">
        {fields.map(({ key, label, values }) => (
          <div className="ui-field" key={key}>
            <span className="ui-label" id={`filter-${key}-label`}>{label}</span>
            <ReaderSelect id={`filter-${key}`} labelId={`filter-${key}-label`} value={filters[key] || ""}
              options={[{ value: "", label: "All" }, ...values.map(value => ({ value, label: value }))]}
              onChange={value => onChange({ ...filters, [key]: value })} />
          </div>
        ))}
        <Button isSmall variant="ghost" onClick={() => { onChange({}); close(); }}>Clear</Button>
      </div>}
    </div>
  );
}

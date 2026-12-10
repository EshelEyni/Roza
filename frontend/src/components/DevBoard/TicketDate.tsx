import { Button } from "../Buttons/Button";

const relativeTime = new Intl.RelativeTimeFormat("en");
const dayMs = 86_400_000;

function calendarDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs;
}

function relativeLabel(added: Date, now: number) {
  const minutes = Math.floor((now - added.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return relativeTime.format(-minutes, "minute");

  const hours = Math.floor(minutes / 60);
  const today = new Date(now);
  const days = calendarDay(today) - calendarDay(added);
  if (hours < 24 || days === 0) return relativeTime.format(-hours, "hour");
  if (days === 1) return "yesterday";
  if (days < 7) return relativeTime.format(-days, "day");

  // Count completed calendar months, including shorter months such as February.
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const anniversaryDay = Math.min(added.getDate(), lastDay);
  const months = (today.getFullYear() - added.getFullYear()) * 12
    + today.getMonth() - added.getMonth() - Number(today.getDate() < anniversaryDay);
  if (months < 1) return relativeTime.format(-Math.floor(days / 7), "week");
  if (months < 12) return relativeTime.format(-months, "month");
  return relativeTime.format(-Math.floor(months / 12), "year");
}

export function TicketDate({ createdAt, now, full, onToggle }: {
  createdAt: string | null;
  now: number;
  full: boolean;
  onToggle: () => void;
}) {
  if (!createdAt) return null;
  const added = new Date(createdAt);
  if (!Number.isFinite(added.getTime())) return null;
  const absolute = `${added.getDate()}.${added.getMonth() + 1}.${added.getFullYear()}`;
  const relative = relativeLabel(added, now);
  const label = full ? absolute : relative;

  return (
    <Button isSmall variant="ghost" addedClassName="ticketDate" title={full ? relative : absolute}
      ariaLabel={`Added ${label}. Show ${full ? "relative" : "full"} dates for all tickets`} onClick={onToggle}>
      <time dateTime={createdAt}>{label}</time>
    </Button>
  );
}

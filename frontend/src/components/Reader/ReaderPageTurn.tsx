import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
type Props = {
  direction: "previous" | "next";
  label: string;
  disabled: boolean;
  onTurn: () => void;
};
/** The arrow beside the text. The whole margin around it is clickable too. */
export function ReaderPageTurn({ direction, label, disabled, onTurn }: Props) {
  const Icon = direction === "previous" ? FiChevronLeft : FiChevronRight;
  return (
    <div
      className={"reader-page-turn-area" + (disabled ? " is-disabled" : "")}
      data-reader-page-turn
      onPointerDown={event => event.preventDefault()}
      onClick={() => {
        if (!disabled) onTurn();
      }}
    >
      <button
        className={"reader-page-turn reader-page-turn-" + direction}
        disabled={disabled}
        aria-label={label}
        title={label}
      >
        <Icon aria-hidden="true" />
      </button>
    </div>
  );
}

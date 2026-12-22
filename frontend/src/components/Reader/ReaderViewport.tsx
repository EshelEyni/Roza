import { useTranslation } from "react-i18next";
import type { ReaderPreferences } from "../../../../shared/types/reader";
import type { EpubReaderController } from "../../hooks/reader/useEpubReader";
import { ReaderPageTurn } from "./ReaderPageTurn";
type Props = Pick<
  EpubReaderController,
  "loading" | "error" | "retry" | "move" | "atStart" | "atEnd" | "host"
> & { width: ReaderPreferences["width"]; rsvpActive?: boolean };
export function ReaderViewport({
  width,
  rsvpActive = false,
  loading,
  error,
  retry,
  move,
  atStart,
  atEnd,
  host,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className={"reader-paper reader-width-" + width} aria-hidden={rsvpActive || undefined} {...(rsvpActive ? { inert: "" } : {})}>
      {loading && (
        <div className="reader-overlay" role="status">
          {t("reader.opening")}
        </div>
      )}
      {error && (
        <div className="reader-overlay reader-error" role="alert">
          <p>{error}</p>
          <button className="reader-button" onClick={retry}>
            {t("reader.retry")}
          </button>
        </div>
      )}
      <ReaderPageTurn
        direction="previous"
        label={t("reader.previous")}
        disabled={loading || !!error || atStart}
        onTurn={() => move("prev")}
      />
      <div className="reader-viewport" ref={host} dir="ltr" />
      <ReaderPageTurn
        direction="next"
        label={t("reader.next")}
        disabled={loading || !!error || atEnd}
        onTurn={() => move("next")}
      />
    </div>
  );
}

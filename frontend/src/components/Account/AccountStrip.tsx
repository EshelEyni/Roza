import { FC, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiSettings } from "react-icons/fi";
import { useLoginWithToken } from "../../hooks/reactQuery/get/useLoginWithToken";
import { useGetWritingStats } from "../../hooks/reactQuery/get/useGetWritingStats";
import { AccountDialog } from "./AccountDialog";
import "./account.css";

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase();
}

/** The top of Home: who is signed in, their writing totals, and the Account dialog. */
export const AccountStrip: FC<{ showWritingStats: boolean }> = ({ showWritingStats }) => {
  const { t, i18n } = useTranslation();
  const { loggedInUser } = useLoginWithToken();
  const { writingStats } = useGetWritingStats(showWritingStats);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const accountButton = useRef<HTMLButtonElement>(null);
  const wasAccountOpen = useRef(false);

  // Return focus to the settings button once the modal dialog has closed. While it is open,
  // the rest of the page is inert and cannot take focus.
  useEffect(() => {
    if (wasAccountOpen.current && !isAccountOpen) accountButton.current?.focus();
    wasAccountOpen.current = isAccountOpen;
  }, [isAccountOpen]);

  function closeAccount() {
    setIsAccountOpen(false);
  }

  if (!loggedInUser) return null;
  const name = loggedInUser.fullname || loggedInUser.username;
  const words = writingStats?.words ?? 0;

  return (
    <section className="app-account-strip">
      <span className="app-account-avatar" aria-hidden="true">
        {initialsOf(name)}
      </span>
      <div className="app-account-who">
        <h1 className="app-account-name">{name}</h1>
        {showWritingStats && writingStats && (
          <p className="app-account-stats">
            {t("account.books", { count: writingStats.books })}
            {" · "}
            {t("account.words", { count: words, value: words.toLocaleString(i18n.language) })}
          </p>
        )}
      </div>
      <button
        ref={accountButton}
        type="button"
        className="ui-icon-btn"
        aria-label={t("account.open")}
        title={t("account.open")}
        aria-haspopup="dialog"
        onClick={() => setIsAccountOpen(true)}
      >
        <FiSettings />
      </button>
      {isAccountOpen && <AccountDialog onClose={closeAccount} />}
    </section>
  );
};

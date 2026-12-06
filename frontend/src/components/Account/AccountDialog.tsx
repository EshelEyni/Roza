import { FC, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiX } from "react-icons/fi";
import { Tab } from "../../../../shared/types/system";
import { useLogout } from "../../hooks/reactQuery/update/useLogout";
import { Button } from "../Buttons/Button";
import { AccountDetails } from "./AccountDetails";
import { AccountEdit } from "./AccountEdit";
import { PasswordEdit } from "./PasswordEdit";
import "../Modals/confirmDialog.css";
import "./account.css";

/** Account details, editing, password change and log out. It replaces the old Profile page. */
export const AccountDialog: FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  const { logout, isPendingLogout } = useLogout();
  const [tab, setTab] = useState<Tab>("display");
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  const tabs: { value: Tab; label: string }[] = [
    { value: "display", label: t("account.details") },
    { value: "edit", label: t("btnEdit") },
    { value: "password", label: t("btnPassword") },
  ];

  return (
    <dialog
      ref={dialog}
      className="app-account-dialog"
      aria-labelledby={headingId}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={event => event.stopPropagation()}
    >
      <div className="app-account-dialog-head">
        <h2 id={headingId}>{t("account.title")}</h2>
        <button type="button" className="ui-icon-btn" aria-label={t("account.close")} onClick={onClose}>
          <FiX />
        </button>
      </div>
      <div className="ui-segmented" role="group" aria-label={t("account.title")}>
        {tabs.map(({ value, label }) => (
          <Button key={value} className="" isActive={tab === value} onClick={() => setTab(value)}>
            {label}
          </Button>
        ))}
      </div>
      {tab === "display" && <AccountDetails />}
      {tab === "edit" && <AccountEdit />}
      {tab === "password" && <PasswordEdit />}
      <div className="app-account-dialog-foot">
        <Button disabled={isPendingLogout} onClick={() => logout()}>
          {t("btnLogout")}
        </Button>
      </div>
    </dialog>
  );
};

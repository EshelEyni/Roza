import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { FiX } from "react-icons/fi";
import { useLoginWithToken } from "../../hooks/reactQuery/get/useLoginWithToken";
import httpService from "../../services/httpService";
import { handleServerResponseData } from "../../services/utilService";
import { JsendResponse } from "../../../../shared/types/system";

type AiQuota = { limit: number; remaining: number } | null;

/** A small corner note for demo guests: time left and AI requests left today. */
export function DemoBanner() {
  const { t } = useTranslation();
  const { loggedInUser } = useLoginWithToken();
  const [hidden, setHidden] = useState(false);
  const isDemo = !!loggedInUser?.roles?.includes("demo");
  const { data: quota } = useQuery({
    queryKey: ["aiQuota", loggedInUser?.id],
    queryFn: async () =>
      handleServerResponseData<AiQuota>((await httpService.get("reader/ai-quota")) as unknown as JsendResponse),
    enabled: isDemo && !hidden,
    refetchInterval: 30_000,
  });
  if (!isDemo || hidden) return null;
  const expiresAt = loggedInUser?.demoExpiresAt ? new Date(loggedInUser.demoExpiresAt).getTime() : 0;
  const hours = Math.max(1, Math.ceil((expiresAt - Date.now()) / 3_600_000));
  return (
    <aside
      role="status"
      className="fixed bottom-3 start-3 z-[1000] flex items-center gap-2 rounded-full border border-[color:var(--roza-line,#d9cfc4)] bg-[var(--roza-bg)] px-3 py-1.5 text-xs text-[color:var(--roza-ink-2)] shadow-md"
    >
      <span className="font-semibold text-[color:var(--roza-brand)]">{t("demo.badge")}</span>
      <span>{t("demo.resetsIn", { count: hours })}</span>
      {quota && <span>· {t("demo.aiLeft", { remaining: quota.remaining, limit: quota.limit })}</span>}
      <button type="button" onClick={() => setHidden(true)} aria-label={t("demo.hide")} className="ui-clickable">
        <FiX aria-hidden="true" />
      </button>
    </aside>
  );
}

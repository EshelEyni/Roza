import { FC, cloneElement, useEffect, useLayoutEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiChevronDown, FiChevronUp } from "react-icons/fi";
import { Logo } from "./Logo";
import { mainSectionOf, useMainNavLinks } from "./useMainNavLinks";
import {
  AppHeaderScreen,
  getAppHeaderNavigationGuard,
  isAppHeaderShortcut,
  setAppHeaderHidden,
  useAppHeaderHidden,
} from "./appHeaderVisibility";

type AppHeaderProps = {
  /** Set on screens where the author may hide the header (Writing Studio and the Book Reader). */
  screen?: AppHeaderScreen;
};

export const AppHeader: FC<AppHeaderProps> = ({ screen }) => {
  const { t } = useTranslation();
  const navLinks = useMainNavLinks();
  const { pathname } = useLocation();
  const current = mainSectionOf(pathname);
  const hidden = useAppHeaderHidden(screen);
  const chrome = useRef<HTMLDivElement>(null);
  const shortcut = navigator.platform.startsWith("Mac") ? "⌘⇧H" : "Ctrl+Shift+H";

  // Full-height screens size themselves below the header, so they need its current height.
  useLayoutEffect(() => {
    const element = chrome.current;
    if (!screen || !element) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--app-chrome-height", `${element.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--app-chrome-height");
    };
  }, [screen, hidden]);

  useEffect(() => {
    if (!screen) return;
    const toggle = (event: KeyboardEvent) => {
      if (!isAppHeaderShortcut(event)) return;
      event.preventDefault();
      setAppHeaderHidden(screen, !hidden);
    };
    document.addEventListener("keydown", toggle);
    return () => document.removeEventListener("keydown", toggle);
  }, [screen, hidden]);

  if (screen && hidden) {
    return (
      <div className="app-workspace-chrome" ref={chrome}>
        <button
          type="button"
          className="app-header-restore"
          onClick={() => setAppHeaderHidden(screen, false)}
          aria-label={t("appHeader.show")}
          title={`${t("appHeader.show")} (${shortcut})`}
        >
          <FiChevronDown aria-hidden="true" />
        </button>
      </div>
    );
  }

  const header = (
    <header className={"app-main-header" + (screen ? " is-workspace" : "")}>
      <span className="app-header-status-surface" aria-hidden="true" />
      <nav className="app-main-nav" aria-label="Main navigation">
        {navLinks.map(({ name, icon, link }) => {
          const isActive = link === current;
          return (
            <Link
              key={link}
              to={link}
              aria-label={name}
              aria-current={isActive ? "page" : undefined}
              className={"app-main-tab" + (isActive ? " is-active" : "")}
              onClick={event => {
                const guard = getAppHeaderNavigationGuard();
                if (!guard || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                event.preventDefault();
                guard(link);
              }}
            >
              {cloneElement(icon, { className: "app-main-tab-icon" })}
              <span className="app-main-tab-label">{name}</span>
            </Link>
          );
        })}
      </nav>
      <div className="app-main-header-end">
        {screen && (
          <button
            type="button"
            className="app-main-header-hide"
            onClick={() => setAppHeaderHidden(screen, true)}
            aria-label={t("appHeader.hide")}
            title={`${t("appHeader.hide")} (${shortcut})`}
          >
            <FiChevronUp aria-hidden="true" />
          </button>
        )}
        <div
          className="app-main-logo-wrap"
          onClickCapture={event => {
            const guard = getAppHeaderNavigationGuard();
            if (!guard) return;
            event.stopPropagation();
            guard("/home");
          }}
        >
          <Logo className="app-main-logo" isLink={true} />
        </div>
      </div>
    </header>
  );

  return screen ? <div className="app-workspace-chrome" ref={chrome}>{header}</div> : header;
};

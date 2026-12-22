import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Loader } from "./components/Loaders/Loader";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useMatch,
  useNavigate,
} from "react-router-dom";
import { routes } from "./routes";
import { useTranslation } from "react-i18next";
import { useLoginWithToken } from "./hooks/reactQuery/get/useLoginWithToken";
import { useOfflineBooks } from "./hooks/useOfflineBooks";
import { AuthGuard } from "./guards/AuthGuard";
import { Route as TypeOfRoute } from "./types/app";
import { AppHeader } from "./components/App/AppHeader";
import { DemoBanner } from "./components/App/DemoBanner";
import { useUpdateUser } from "./hooks/reactQuery/update/useUpdateUser";
import { safeReturnPath } from "./services/readerMode";
import { DEFAULT_FAVICON, READER_FAVICON, useFavicon } from "./hooks/useFavicon";

const PageNotFound = lazy(() => import("./pages/PageNotFound"));
const StoryMapPanelWindow = lazy(() => import("./components/WritingStudio/StoryMapPanelWindow"));
const DraftWindow = lazy(() => import("./components/WritingStudio/DraftWindow"));
const ReaderChatWindow = lazy(() => import("./components/Reader/ReaderChatWindow"));
/** The Story Map details panel, opened in its own window. It shows no app chrome. */
const storyMapPanelPath = "/story-map-panel/:id";
const draftWindowPath = "/draft-window/:id";
/** The reader's AI conversations, opened in their own window. */
const readerChatWindowPath = "/ai-window/:id";

/** The app's default entry pages, where restoring the last visited page applies. */
function isLandingPath(pathname: string) {
  return pathname === "/" || pathname === "/home";
}

function readTabPage(key: string) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function getRoutes() {
  return routes.map(route => (
    <Route key={route.path} path={route.path} element={geRouteElement(route)}>
      {getNestedRoutes(route)}
    </Route>
  ));
}

function getNestedRoutes(route: TypeOfRoute) {
  if (!route.nestedRoutes) return null;
  return route.nestedRoutes.map(r => (
    <Route key={r.path} path={r.path} element={geRouteElement(r)} />
  ));
}

function geRouteElement(route: TypeOfRoute) {
  const component = route.provider ? (
    <route.provider>
      <route.component />
    </route.provider>
  ) : (
    <route.component />
  );

  return route.authRequired ? <AuthGuard component={component} feature={route.feature} /> : component;
}

function App() {
  const { i18n } = useTranslation();
  const { loggedInUser, isFetchedLoggedInUser } = useLoginWithToken();
  const location = useLocation();
  // A second window of an open studio or reader: it is not a page the user visits.
  const isReaderChatWindow = !!useMatch(readerChatWindowPath);
  const isPopout = [useMatch(storyMapPanelPath), useMatch(draftWindowPath), isReaderChatWindow].some(Boolean);
  useOfflineBooks(isPopout ? null : loggedInUser);
  const { updateUser } = useUpdateUser();
  const [restoredAccountKey, setRestoredAccountKey] = useState<string | null>(null);
  const lastProfilePage = useRef<{ key: string; pathname: string } | null>(null);
  const navigate = useNavigate();
  const currentPage = `${location.pathname}${location.search}${location.hash}`;
  const accountKey = loggedInUser ? `lastVisitedPage:${loggedInUser.id}` : null;
  const isReaderOpen = !!useMatch("/reader/:id");
  const isStudioOpen = location.pathname.startsWith("/book-edit/");
  const isReadingRoom =
    isReaderChatWindow || location.pathname === "/reader" || location.pathname.startsWith("/reader/");
  useFavicon(isReadingRoom ? READER_FAVICON : DEFAULT_FAVICON);
  const isWritingArea = isStudioOpen || location.pathname === "/books";

  useEffect(() => {
    document.documentElement.classList.toggle(
      "writing-studio-open",
      isStudioOpen,
    );
    return () =>
      document.documentElement.classList.remove("writing-studio-open");
  }, [isStudioOpen]);

  useEffect(() => {
    if (loggedInUser && loggedInUser.language && isFetchedLoggedInUser) {
      i18n.changeLanguage(loggedInUser.language);
    } else i18n.changeLanguage(i18n.options.fallbackLng as string);
  }, [i18n, loggedInUser, isFetchedLoggedInUser]);

  useEffect(() => {
    const direction = i18n.language === "he" ? "rtl" : "ltr";
    document.documentElement.setAttribute("dir", direction);
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  const authReturnPath = safeReturnPath(
    (location.state as { from?: unknown } | null)?.from,
  );
  useEffect(() => {
    if (isPopout) return;
    if (!accountKey) {
      setRestoredAccountKey(null);
      lastProfilePage.current = null;
      return;
    }
    // Demo guests start in the Reading Room, the part of Roza they came to see.
    // A page remembered by the auth guard belonged to an earlier account, so guests skip it.
    const isDemo = !!loggedInUser?.roles?.includes("demo");
    if (authReturnPath) {
      navigate(isDemo ? "/reader" : authReturnPath, { replace: true });
      setRestoredAccountKey(accountKey);
      return;
    }
    if (restoredAccountKey === accountKey) return;
    // A link opened on a specific page keeps that page. Chrome copies session
    // storage into tabs opened from links, so restoring here would replace it.
    if (!isLandingPath(location.pathname)) {
      setRestoredAccountKey(accountKey);
      return;
    }

    const tabPage = safeReturnPath(readTabPage(accountKey));
    const profilePage = safeReturnPath(loggedInUser?.lastVisitedPage);
    const startPage = isDemo ? "/reader" : null;
    const savedPage =
      tabPage ?? (profilePage === location.pathname ? null : profilePage) ?? startPage;
    if (savedPage && savedPage !== currentPage) {
      navigate(savedPage, { replace: true });
    }
    setRestoredAccountKey(accountKey);
  }, [
    accountKey,
    authReturnPath,
    currentPage,
    isPopout,
    location.pathname,
    loggedInUser?.lastVisitedPage,
    loggedInUser?.roles,
    navigate,
    restoredAccountKey,
  ]);

  useEffect(() => {
    if (isPopout || authReturnPath || !accountKey || restoredAccountKey !== accountKey) return;
    try {
      window.sessionStorage.setItem(accountKey, currentPage);
    } catch {
      // The profile remains available when browser storage is blocked.
    }
  }, [accountKey, authReturnPath, currentPage, isPopout, restoredAccountKey]);

  useEffect(() => {
    if (isPopout || authReturnPath || !loggedInUser || !accountKey || restoredAccountKey !== accountKey)
      return;
    const pathname = location.pathname;
    const previousPage = lastProfilePage.current;
    if (previousPage?.key === accountKey && previousPage.pathname === pathname)
      return;

    lastProfilePage.current = { key: accountKey, pathname };
    if (loggedInUser.lastVisitedPage !== pathname) {
      updateUser({ ...loggedInUser, lastVisitedPage: pathname });
    }
  }, [accountKey, authReturnPath, isPopout, location.pathname, loggedInUser, restoredAccountKey, updateUser]);

  if (isPopout)
    return (
      <Suspense fallback={<Loader isPageLoader={true} />}>
        <Routes>
          <Route path={storyMapPanelPath} element={<StoryMapPanelWindow />} />
          <Route path={draftWindowPath} element={<DraftWindow />} />
          <Route path={readerChatWindowPath} element={<ReaderChatWindow />} />
        </Routes>
      </Suspense>
    );

  return (
    <div
      className={
        isStudioOpen
          ? "app-writing-shell bg-[var(--roza-bg)] text-[color:var(--roza-ink)]"
          : `flex min-h-screen flex-col items-center bg-[var(--roza-bg)] text-[color:var(--roza-ink)] ${isWritingArea ? "" : "overflow-y-scroll"}`
      }
    >
      <AppHeader screen={isStudioOpen ? "studio" : isReaderOpen ? "reader" : undefined} />
      <DemoBanner />
      <Suspense fallback={<Loader isPageLoader={true} />}>
        <Routes>
          <Route index element={<Navigate replace to="/home" />} />
          <Route
            path="/publishing"
            element={<Navigate replace to={{ pathname: "/staging-room", search: location.search, hash: location.hash }} />}
          />
          {/* The Profile page moved into Home's profile strip and Account dialog. */}
          <Route path="/profile/*" element={<Navigate replace to="/home" />} />
          {getRoutes()}
          <Route path="*" element={<PageNotFound />} />
        </Routes>
      </Suspense>
    </div>
  );
}

export default App;

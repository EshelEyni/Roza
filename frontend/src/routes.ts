import { lazy } from "react";
import { Route } from "./types/app";
import { ProfileProvider } from "./contexts/ProfileContext";
import { BookReviewsProvider } from "./contexts/BookReviewsContext";
import { BookReviewProvider } from "./contexts/BookReviewContext";
const HomePage = lazy(() => import("./pages/HomePage/HomePage"));
const ProfileDetails = lazy(
  () => import("./pages/ProfileDetails/ProfileDetails"),
);
const BooksPage = lazy(() => import("./pages/Books/BooksPage"));
const BookReviewsPage = lazy(
  () => import("./pages/BookReviewsPage/BookReviewsPage"),
);
const BookReviewDetails = lazy(
  () => import("./pages/BookReviewDetails/BookReviewDetails"),
);
const BookEdit = lazy(() => import("./pages/BookEdit/BookEdit"));
const BookReviewEdit = lazy(
  () => import("./pages/BookReviewEdit/BookReviewEdit"),
);

const DevBoardPage = lazy(() => import("./pages/DevBoardPage"));
const StagingRoomPage = lazy(() => import("./pages/StagingRoomPage"));
const ReaderPage = lazy(() => import("./pages/Reader/ReaderPage"));
const ReaderDetails = lazy(() => import("./pages/ReaderDetails/ReaderDetails"));

const routes: Route[] = [
  { path: "/dev-board", component: DevBoardPage, authRequired: true, feature: "devBoard" },
  { path: "/staging-room", component: StagingRoomPage, authRequired: true, feature: "stagingRoom" },
  { path: "/reader", component: ReaderPage, authRequired: true, feature: "reader" },
  { path: "/reader/:id", component: ReaderDetails, authRequired: true, feature: "reader" },
  {
    path: "/home",
    component: HomePage,
    authRequired: false,
  },
  {
    path: "/profile",
    component: ProfileDetails,
    authRequired: true,
    provider: ProfileProvider,
  },
  {
    path: "/books",
    component: BooksPage,
    feature: "writingStudio",
    authRequired: true,
  },
  {
    path: "/reviews",
    feature: "bookReviews",
    component: BookReviewsPage,
    authRequired: true,
    provider: BookReviewsProvider,
  },
  {
    path: "book-edit/:id/:dataItemType?/:dataItemId?",
    component: BookEdit,
    feature: "writingStudio",
    authRequired: true,
  },
  {
    path: "review/:id",
    feature: "bookReviews",
    component: BookReviewDetails,
    authRequired: true,
    provider: BookReviewProvider,
  },
  {
    path: "review-edit/:id",
    feature: "bookReviews",
    component: BookReviewEdit,
    authRequired: true,
    provider: BookReviewProvider,
  },
];

export { routes };

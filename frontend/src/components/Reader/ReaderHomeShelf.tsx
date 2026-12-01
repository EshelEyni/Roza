import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useGetReaderBooks } from "../../hooks/reactQuery/get/useGetReaderBooks";
import { ReaderBookPreview } from "./ReaderBookPreview";
import { EntityListTitleContainer } from "../App/EntityListTitleContainer";
import { H2 } from "../App/H2";
import { Button } from "../Buttons/Button";
import { EmptyMsg } from "../Msg/EmptyMsg";
import { ErrorMsg } from "../Msg/ErrorMsg";
import { BookLoader } from "../Loaders/BookLoader/BookLoader";
import "../../styles/app/_reader.scss";

const shelfSize = 6;

/** The most recently read Reading Room books, shown on the home page. */
export function ReaderHomeShelf() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const query = useGetReaderBooks(true, "all", "recent", "");
  const books = query.data?.pages[0]?.books.slice(0, shelfSize) ?? [];

  return (
    <section className="w-full">
      <EntityListTitleContainer>
        <H2>{t("reader.nav")}</H2>
      </EntityListTitleContainer>
      {query.isError && <ErrorMsg msg={query.error instanceof Error ? query.error.message : ""} />}
      {query.isSuccess && !books.length && <EmptyMsg msg={t("EmptyMsg.readingRoom")} />}
      {query.isLoading && <BookLoader />}
      {!!books.length && (
        <div className="reader-book-grid">
          {books.map(book => (
            <div key={book.id} className="reader-book-item" data-book-id={book.id}>
              <ReaderBookPreview book={book} />
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center justify-end">
        <Button onClick={() => navigate("/reader")}>{t("seeAll.readingRoom")}</Button>
      </div>
    </section>
  );
}

import express from "express";
import { checkUserAuthentication } from "../../middlewares/authGuards/authGuardsMiddleware";
import { requireFeature } from "../../middlewares/authGuards/featureAccessMiddleware";
import { editChapterText } from "../../controllers/book/writingAiController";
import { aiQuota } from "../../middlewares/aiQuota/aiQuotaMiddleware";
import { addBook, getBookById, getBookVersion, getBooks, getManuscripts, getWritingStats, updateBook } from "../../controllers/book/bookController";

import { saveBookChanges } from "../../controllers/book/bookChangesController";
import { loadStudioNarrator, saveStudioNarrator } from "../../controllers/book/studioNarratorController";

const router = express.Router();
router.use(checkUserAuthentication, requireFeature("writingStudio"));

router.get("/", getBooks);
router.get("/manuscripts", getManuscripts);
router.get("/stats", getWritingStats);
router.get("/:id([a-fA-F0-9]{24})", getBookById);
router.get("/:id([a-fA-F0-9]{24})/version", getBookVersion);
router.post("/:id([a-fA-F0-9]{24})/chapters/:chapterId([a-fA-F0-9]{24})/ai-edit", aiQuota, editChapterText);
router.get("/:id([a-fA-F0-9]{24})/audiobook/narrator", loadStudioNarrator);
router.patch("/:id([a-fA-F0-9]{24})/audiobook/narrator", saveStudioNarrator);
router.post("/", addBook);
router.patch("/:id([a-fA-F0-9]{24})/changes", saveBookChanges);
router.patch("/:id", updateBook);

export default router;

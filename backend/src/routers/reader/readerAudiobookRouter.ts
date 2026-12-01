import express from "express";
import { requireFeature } from "../../middlewares/authGuards/featureAccessMiddleware";
import {
  getAudiobookConfig,
  createAudiobookChunk,
  getAudiobookAudio,
  cancelAudiobookRequest,
  createAudiobookPreview,
  saveAudiobookNarrator,
} from "../../controllers/reader/readerAudiobookController";

// Parent readerRouter applies authentication and the Reader feature gate.
const router = express.Router({ mergeParams: true });
router.get("/config", getAudiobookConfig);
router.patch("/narrator", saveAudiobookNarrator);
// OpenAI speech is costly, so only admins can generate it.
router.post("/preview", requireFeature("aiNarration"), createAudiobookPreview);
router.post("/chunks", requireFeature("aiNarration"), createAudiobookChunk);
router.get("/chunks/:chunkId", getAudiobookAudio);
router.delete("/requests/:requestId", cancelAudiobookRequest);
export default router;

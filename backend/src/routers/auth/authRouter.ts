import express from "express";
import rateLimit from "express-rate-limit";
import { requireFeature } from "../../middlewares/authGuards/featureAccessMiddleware";
import {
  login,
  loginWithToken,
  signup,
  startDemo,
  logout,
  resetPassword,
  updatePassword,
} from "../../controllers/auth/authController";
import { checkUserAuthentication } from "../../middlewares/authGuards/authGuardsMiddleware";
import { authRequestLimiter } from "../../services/rateLimiterService";
import { updateLoggedInUser } from "../../controllers/user/userController";

const router = express.Router();
// Each guest copies the demo content, so cap how many one IP can start per day.
const demoLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: Number(process.env.DEMO_STARTS_PER_IP_PER_DAY) || 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many demo sessions from this network today. Please try again tomorrow." },
});

router.get("/login/with-token", loginWithToken);
router.get("/features/staging-room", checkUserAuthentication, requireFeature("stagingRoom"), featureAvailable);
router.get("/features/local-audiobooks", checkUserAuthentication, requireFeature("localAudiobooks"), featureAvailable);
router.patch("/update", checkUserAuthentication, updateLoggedInUser);

router.use(authRequestLimiter);
router.post("/login", login);
router.post("/signup", signup);
router.post("/demo", demoLimiter, startDemo);
router.post("/logout", logout);
router.patch("/updatePassword", checkUserAuthentication, updatePassword);
router.patch("/resetPassword/:token", resetPassword);

function featureAvailable(_req: express.Request, res: express.Response) {
  res.set("Cache-Control", "private, no-store").sendStatus(204);
}

export default router;

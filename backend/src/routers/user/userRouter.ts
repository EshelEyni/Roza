import express from "express";
import {
  getUserById,
  getUserByUsername,
  getUsers,
  removeUser,
  updateUser,
  addUser,
  updateLoggedInUser,
  removeLoggedInUser,
} from "../../controllers/user/userController";
import {
  checkUserAuthentication,
  checkAdminAuthorization,
} from "../../middlewares/authGuards/authGuardsMiddleware";

const router = express.Router();

router.use(checkUserAuthentication);
router.patch("/loggedInUser", updateLoggedInUser);
router.delete("/loggedInUser", removeLoggedInUser);

// User lookups expose emails, so only admins may use them.
router.use(checkAdminAuthorization);
router.get("/", getUsers);
router.get("/:id([a-fA-F0-9]{24})", getUserById);
router.get("/username/:username", getUserByUsername);
router.post("/", addUser);
router.patch("/:id", updateUser);
router.delete("/:id", removeUser);

export default router;

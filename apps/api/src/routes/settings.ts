import { Router } from "express";
import { z } from "zod";
import { User } from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const patchSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    theme: z.enum(["light", "dark"]).optional(),
    reminders: z
      .object({
        pendingEntries: z.boolean().optional(),
        upcomingPayments: z.boolean().optional(),
      })
      .strict()
      .refine(
        (value) => Object.keys(value).length > 0,
        "Provide a reminder preference to update",
      )
      .optional(),
  })
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide a setting to update",
  );

function presentSettings(user: any) {
  return {
    name: user.name,
    email: user.email,
    householdId: String(user.householdId),
    theme: user.theme || "light",
    reminders: {
      pendingEntries: user.reminders?.pendingEntries ?? true,
      upcomingPayments: user.reminders?.upcomingPayments ?? true,
    },
  };
}

router.use(requireAuth);
router.get("/", async (req, res, next) => {
  try {
    const user = await User.findOne({
      _id: req.auth!.userId,
      householdId: req.auth!.householdId,
      isActive: true,
    }).select("name email householdId theme reminders");
    if (!user)
      return res.status(404).json({
        error: { code: "USER_NOT_FOUND", message: "Account unavailable" },
      });
    res.json({ data: presentSettings(user) });
  } catch (error) {
    next(error);
  }
});

router.patch("/", async (req, res, next) => {
  try {
    const input = patchSchema.parse(req.body);
    const update: Record<string, unknown> = {};
    if (input.name !== undefined) update.name = input.name;
    if (input.theme !== undefined) update.theme = input.theme;
    if (input.reminders?.pendingEntries !== undefined)
      update["reminders.pendingEntries"] = input.reminders.pendingEntries;
    if (input.reminders?.upcomingPayments !== undefined)
      update["reminders.upcomingPayments"] = input.reminders.upcomingPayments;
    const user = await User.findOneAndUpdate(
      {
        _id: req.auth!.userId,
        householdId: req.auth!.householdId,
        isActive: true,
      },
      { $set: update },
      { new: true, runValidators: true },
    ).select("name email householdId theme reminders");
    if (!user)
      return res.status(404).json({
        error: { code: "USER_NOT_FOUND", message: "Account unavailable" },
      });
    res.json({ data: presentSettings(user) });
  } catch (error) {
    next(error);
  }
});

export default router;

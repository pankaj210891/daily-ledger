import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { sendVendorDeliveryReportEmail } from "../email.js";
import { requireAuth } from "../middleware/auth.js";
import {
  deliveryMessageMode,
  isDeliveryMessageConfigured,
} from "../messaging.js";
import { Product } from "../models/Product.js";
import { ScheduledDelivery } from "../models/ScheduledDelivery.js";
import { Vendor } from "../models/Vendor.js";
import { buildVendorDeliveryReportPdf } from "../reports/vendorDeliveryReportPdf.js";

const router = Router();
const phoneSchema = z
  .string()
  .trim()
  .max(16)
  .refine(
    (value) => value === "" || /^\+[1-9]\d{7,14}$/.test(value),
    "Use an international phone number, for example +919876543210",
  )
  .optional();
const emailSchema = z
  .string()
  .trim()
  .max(254)
  .email()
  .or(z.literal(""))
  .optional();
const vendorFields = {
  name: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  email: emailSchema,
  autoDeliveryMessages: z.boolean(),
  deliveryMessageChannel: z.enum(["whatsapp", "sms"]),
};
const createSchema = z
  .object({
    ...vendorFields,
    phone: phoneSchema.default(""),
    email: emailSchema.default(""),
    autoDeliveryMessages: z.boolean().default(false),
    deliveryMessageChannel: z.enum(["whatsapp", "sms"]).default("whatsapp"),
  })
  .strict();
const patchSchema = z
  .object({
    name: vendorFields.name.optional(),
    phone: phoneSchema,
    email: emailSchema,
    autoDeliveryMessages: vendorFields.autoDeliveryMessages.optional(),
    deliveryMessageChannel: vendorFields.deliveryMessageChannel.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide a vendor field to update",
  );
const monthlyReportSchema = z
  .object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  })
  .strict();

function validId(id: string) {
  return mongoose.isValidObjectId(id);
}

function presentVendor(vendor: any) {
  return {
    _id: String(vendor._id),
    name: vendor.name,
    phone: vendor.phone || "",
    email: vendor.email || "",
    autoDeliveryMessages: Boolean(vendor.autoDeliveryMessages),
    deliveryMessageChannel: vendor.deliveryMessageChannel || "whatsapp",
    isActive: vendor.isActive !== false,
  };
}

router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    const vendors = await Vendor.find({ householdId: req.auth!.householdId })
      .sort({ isActive: -1, name: 1 })
      .lean();
    res.json({
      data: vendors.map(presentVendor),
      messaging: {
        mode: deliveryMessageMode(),
        smsConfigured: isDeliveryMessageConfigured("sms"),
        whatsappConfigured: isDeliveryMessageConfigured("whatsapp"),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body);
    if (input.autoDeliveryMessages && !input.phone)
      return res.status(400).json({
        error: {
          code: "VENDOR_PHONE_REQUIRED",
          message:
            "Add the vendor’s phone number before enabling automatic messages",
        },
      });
    const nameKey = input.name.toLowerCase();
    if (await Vendor.exists({ householdId: req.auth!.householdId, nameKey }))
      return res.status(409).json({
        error: {
          code: "VENDOR_EXISTS",
          message: "A vendor with this name already exists",
        },
      });
    const vendor = await Vendor.create({
      ...input,
      nameKey,
      householdId: req.auth!.householdId,
    });
    res.status(201).json({ data: presentVendor(vendor) });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/monthly-report", async (req, res, next) => {
  try {
    if (!validId(req.params.id))
      return res.status(400).json({
        error: { code: "INVALID_ID", message: "Invalid vendor id" },
      });
    const { month } = monthlyReportSchema.parse(req.body);
    const vendor = await Vendor.findOne({
      _id: req.params.id,
      householdId: req.auth!.householdId,
    }).select("name email");
    if (!vendor)
      return res.status(404).json({
        error: { code: "NOT_FOUND", message: "Vendor not found" },
      });
    if (!vendor.email)
      return res.status(400).json({
        error: {
          code: "VENDOR_EMAIL_REQUIRED",
          message: "Add an email address to send this report",
        },
      });

    const from = `${month}-01`;
    const [year, monthNumber] = month.split("-").map(Number);
    const to = new Date(Date.UTC(year, monthNumber, 0))
      .toISOString()
      .slice(0, 10);
    const deliveries = await ScheduledDelivery.find({
      householdId: req.auth!.householdId,
      deliveryRecords: {
        $elemMatch: {
          vendorId: vendor._id,
          actualDate: { $gte: from, $lte: to },
        },
      },
    })
      .select("productName unit scheduledDate timeSlot deliveryRecords")
      .lean();
    const rows = deliveries.flatMap((delivery: any) =>
      delivery.deliveryRecords
        .filter(
          (record: any) =>
            String(record.vendorId) === String(vendor._id) &&
            record.actualDate >= from &&
            record.actualDate <= to,
        )
        .map((record: any) => ({
          actualDate: record.actualDate,
          scheduledDate: delivery.scheduledDate,
          productName: delivery.productName,
          timeSlot: delivery.timeSlot,
          quantity: record.quantity,
          unit: delivery.unit,
        })),
    );
    const pdf = buildVendorDeliveryReportPdf({
      vendorName: vendor.name,
      month,
      rows,
    });
    try {
      const status = await sendVendorDeliveryReportEmail({
        email: vendor.email,
        vendorName: vendor.name,
        month,
        recordCount: rows.length,
        pdf,
      });
      res.json({
        data: {
          sent: status === "sent",
          simulated: status === "simulated",
          recordCount: rows.length,
        },
      });
    } catch (error) {
      console.error("Vendor delivery report email could not be sent.", error);
      res.status(503).json({
        error: {
          code: "REPORT_EMAIL_UNAVAILABLE",
          message:
            "Email sending is not configured or the provider is unavailable",
        },
      });
    }
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    if (!validId(req.params.id))
      return res.status(400).json({
        error: { code: "INVALID_ID", message: "Invalid vendor id" },
      });
    const input = patchSchema.parse(req.body);
    const existing = await Vendor.findOne({
      _id: req.params.id,
      householdId: req.auth!.householdId,
    });
    if (!existing)
      return res.status(404).json({
        error: { code: "NOT_FOUND", message: "Vendor not found" },
      });
    const nextPhone = input.phone ?? existing.phone;
    const nextAutoMessages =
      input.autoDeliveryMessages ?? existing.autoDeliveryMessages;
    if (nextAutoMessages && !nextPhone)
      return res.status(400).json({
        error: {
          code: "VENDOR_PHONE_REQUIRED",
          message:
            "Add the vendor’s phone number before enabling automatic messages",
        },
      });
    if (input.name) {
      const nameKey = input.name.toLowerCase();
      if (
        await Vendor.exists({
          householdId: req.auth!.householdId,
          nameKey,
          _id: { $ne: existing._id },
        })
      )
        return res.status(409).json({
          error: {
            code: "VENDOR_EXISTS",
            message: "A vendor with this name already exists",
          },
        });
      existing.name = input.name;
      existing.nameKey = nameKey;
    }
    if (input.phone !== undefined) existing.phone = input.phone;
    if (input.email !== undefined) existing.email = input.email;
    if (input.autoDeliveryMessages !== undefined)
      existing.autoDeliveryMessages = input.autoDeliveryMessages;
    if (input.deliveryMessageChannel !== undefined)
      existing.deliveryMessageChannel = input.deliveryMessageChannel;
    if (input.isActive !== undefined) existing.isActive = input.isActive;
    await existing.save();
    if (input.isActive === false)
      await Product.updateMany(
        { householdId: req.auth!.householdId, defaultVendorId: existing._id },
        { $set: { defaultVendorId: null } },
      );
    if (input.isActive === false)
      await ScheduledDelivery.updateMany(
        {
          householdId: req.auth!.householdId,
          vendorId: existing._id,
          status: "pending",
          deliveryRecords: { $size: 0 },
        },
        { $set: { vendorId: null, vendorName: "" } },
      );
    res.json({ data: presentVendor(existing) });
  } catch (error) {
    next(error);
  }
});

export default router;

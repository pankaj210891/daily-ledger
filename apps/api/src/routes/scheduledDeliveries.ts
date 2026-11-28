import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { Product } from "../models/Product.js";
import { ScheduledDelivery } from "../models/ScheduledDelivery.js";
import { Vendor } from "../models/Vendor.js";
import { requireAuth } from "../middleware/auth.js";
import { sendDeliveryMessage } from "../messaging.js";
import { addDays, daysBetween, isDateKey } from "../lib/dateKeys.js";

const router = Router();
const dateKey = z.string().refine(isDateKey, "Use a valid YYYY-MM-DD date");
const rangeSchema = z
  .object({ from: dateKey, to: dateKey })
  .refine(
    (value) => value.from <= value.to,
    "Start date must be on or before end date",
  );
const vendorIdSchema = z
  .string()
  .refine(mongoose.isValidObjectId)
  .nullable()
  .optional();
const recordSchema = z
  .object({
    quantity: z.number().positive().max(1000000),
    actualDate: dateKey,
    notes: z.string().trim().max(1000).optional(),
    vendorId: vendorIdSchema,
  })
  .strict();
const patchRecordSchema = z
  .object({
    quantity: z.number().positive().max(1000000).optional(),
    actualDate: dateKey.optional(),
    notes: z.string().trim().max(1000).optional(),
    vendorId: vendorIdSchema,
  })
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide a delivery field to update",
  );
const closeSchema = z
  .object({ reason: z.string().trim().max(500).optional() })
  .strict()
  .default({});
function validId(id: string) {
  return mongoose.isValidObjectId(id);
}
function scheduledOn(schedule: any, date: string) {
  if (date < schedule.startsOn || (schedule.endsOn && date > schedule.endsOn))
    return false;
  if (schedule.frequency === "daily") return true;
  if (schedule.frequency === "selected_weekdays")
    return schedule.weekdays.includes(
      new Date(`${date}T00:00:00.000Z`).getUTCDay(),
    );
  const anchor = schedule.anchorDate || schedule.startsOn;
  const offset = daysBetween(anchor, date);
  return offset >= 0 && offset % schedule.everyDays === 0;
}

export async function generateScheduledDeliveries(
  householdId: string,
  from: string,
  to: string,
) {
  const productList = await Product.find({
    householdId,
    isActive: true,
  }).lean();
  const vendorIds = [
    ...new Set(
      productList
        .map((product: any) => String(product.defaultVendorId || ""))
        .filter(Boolean),
    ),
  ];
  const vendors = vendorIds.length
    ? await Vendor.find({
        householdId,
        _id: { $in: vendorIds },
        isActive: true,
      })
        .select("_id name")
        .lean()
    : [];
  const vendorById = new Map(
    vendors.map((vendor: any) => [String(vendor._id), vendor]),
  );
  const operations: mongoose.AnyBulkWriteOperation[] = [];
  for (const product of productList) {
    for (const schedule of product.schedules) {
      for (let date = from; date <= to; date = addDays(date, 1)) {
        if (date < product.activeSince || !scheduledOn(schedule, date))
          continue;
        const defaultVendor = product.defaultVendorId
          ? vendorById.get(String(product.defaultVendorId))
          : undefined;
        operations.push({
          updateOne: {
            filter: {
              householdId,
              productId: product._id,
              scheduledDate: date,
              timeSlot: schedule.timeSlot,
            },
            update: {
              $setOnInsert: {
                householdId,
                productId: product._id,
                scheduleId: schedule._id,
                scheduledDate: date,
                timeSlot: schedule.timeSlot,
                productName: product.name,
                unit: product.unit,
                expectedQuantity: schedule.expectedQuantity,
                deliveredQuantity: 0,
                status: "pending",
                deliveryRecords: [],
                vendorId: defaultVendor?._id || null,
                vendorName: defaultVendor?.name || "",
              },
            },
            upsert: true,
          },
        });
      }
    }
  }
  if (operations.length)
    await ScheduledDelivery.bulkWrite(operations, { ordered: false });
  return ScheduledDelivery.find({
    householdId,
    scheduledDate: { $gte: from, $lte: to },
  })
    .sort({ scheduledDate: 1, timeSlot: 1, productName: 1 })
    .lean();
}

async function selectVendor(
  householdId: string,
  vendorId: string | null | undefined,
) {
  if (!vendorId) return null;
  return Vendor.findOne({ _id: vendorId, householdId, isActive: true }).select(
    "_id name phone autoDeliveryMessages deliveryMessageChannel",
  );
}

async function notifyVendor(entry: any, record: any, householdId: string) {
  if (!record.vendorId) return "not_sent";
  const vendor = await selectVendor(householdId, String(record.vendorId));
  if (!vendor || !vendor.autoDeliveryMessages) return "not_sent";
  if (!vendor.phone) {
    record.messageStatus = "failed";
    await entry.save();
    return "failed";
  }
  const message = `Delivery recorded for ${entry.productName}: ${record.quantity} ${entry.unit} on ${record.actualDate} (${entry.timeSlot}).`;
  const result = await sendDeliveryMessage({
    channel: vendor.deliveryMessageChannel,
    phone: vendor.phone,
    message,
    templateVariables: {
      "1": entry.productName,
      "2": String(record.quantity),
      "3": entry.unit,
      "4": record.actualDate,
      "5": entry.timeSlot,
    },
  });
  record.messageStatus = result.status;
  record.messageSentAt = result.status === "sent" ? new Date() : null;
  await entry.save();
  return result.status;
}

function updateStatus(entry: any) {
  entry.deliveredQuantity = entry.deliveryRecords.reduce(
    (sum: number, record: any) => sum + record.quantity,
    0,
  );
  if (["cancelled", "skipped", "zero_consumption"].includes(entry.status))
    return;
  if (entry.deliveredQuantity <= 0) entry.status = "pending";
  else if (entry.deliveredQuantity + 1e-9 >= entry.expectedQuantity)
    entry.status = "fully_delivered";
  else entry.status = "partially_delivered";
}
function versionConflict(error: unknown) {
  return error instanceof mongoose.Error.VersionError;
}

router.use(requireAuth);
router.post("/generate", async (req, res, next) => {
  try {
    const { from, to } = rangeSchema.parse(req.body);
    if (daysBetween(from, to) > 92)
      return res
        .status(400)
        .json({
          error: {
            code: "DATE_RANGE_TOO_LARGE",
            message: "Generate no more than 93 days at a time",
          },
        });
    const items = await generateScheduledDeliveries(
      req.auth!.householdId,
      from,
      to,
    );
    res.json({ data: { items, count: items.length } });
  } catch (error) {
    next(error);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const { from, to } = rangeSchema.parse({
      from: req.query.from,
      to: req.query.to,
    });
    if (daysBetween(from, to) > 92)
      return res
        .status(400)
        .json({
          error: {
            code: "DATE_RANGE_TOO_LARGE",
            message: "List no more than 93 days at a time",
          },
        });
    const items = await ScheduledDelivery.find({
      householdId: req.auth!.householdId,
      scheduledDate: { $gte: from, $lte: to },
    })
      .sort({ scheduledDate: 1, timeSlot: 1, productName: 1 })
      .lean();
    res.json({ data: items });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/deliveries", async (req, res, next) => {
  try {
    if (!validId(req.params.id))
      return res
        .status(400)
        .json({
          error: {
            code: "INVALID_ID",
            message: "Invalid scheduled delivery id",
          },
        });
    const input = recordSchema.parse(req.body);
    const entry = await ScheduledDelivery.findOne({
      _id: req.params.id,
      householdId: req.auth!.householdId,
    });
    if (!entry)
      return res
        .status(404)
        .json({
          error: { code: "NOT_FOUND", message: "Scheduled delivery not found" },
        });
    if (!["pending", "partially_delivered"].includes(entry.status))
      return res
        .status(409)
        .json({
          error: {
            code: "DELIVERY_CLOSED",
            message: "This scheduled delivery is already closed",
          },
        });
    const vendorId =
      input.vendorId === undefined
        ? String(entry.vendorId || "") || null
        : input.vendorId;
    const vendor = await selectVendor(req.auth!.householdId, vendorId);
    if (vendorId && !vendor)
      return res
        .status(400)
        .json({
          error: {
            code: "INVALID_VENDOR",
            message: "Choose an active household vendor",
          },
        });
    const record = entry.deliveryRecords.create({
      ...input,
      notes: input.notes || "",
      vendorId: vendor?._id || null,
      vendorName: vendor?.name || "",
    });
    entry.deliveryRecords.push(record);
    updateStatus(entry);
    await entry.save();
    const messageStatus = await notifyVendor(
      entry,
      record,
      req.auth!.householdId,
    );
    res.status(201).json({ data: entry, messageStatus });
  } catch (error) {
    if (versionConflict(error))
      return res
        .status(409)
        .json({
          error: {
            code: "DELIVERY_CHANGED",
            message:
              "This delivery changed in another request. Reload it and try again.",
          },
        });
    next(error);
  }
});

router.patch("/:id/deliveries/:recordId", async (req, res, next) => {
  try {
    if (!validId(req.params.id) || !validId(req.params.recordId))
      return res
        .status(400)
        .json({
          error: { code: "INVALID_ID", message: "Invalid delivery id" },
        });
    const input = patchRecordSchema.parse(req.body);
    const entry = await ScheduledDelivery.findOne({
      _id: req.params.id,
      householdId: req.auth!.householdId,
    });
    if (!entry)
      return res
        .status(404)
        .json({
          error: { code: "NOT_FOUND", message: "Scheduled delivery not found" },
        });
    const record = entry.deliveryRecords.id(req.params.recordId);
    if (!record)
      return res
        .status(404)
        .json({
          error: { code: "NOT_FOUND", message: "Delivery record not found" },
        });
    const vendorId =
      input.vendorId === undefined
        ? String(record.vendorId || "") || null
        : input.vendorId;
    const vendor = await selectVendor(req.auth!.householdId, vendorId);
    if (vendorId && !vendor)
      return res
        .status(400)
        .json({
          error: {
            code: "INVALID_VENDOR",
            message: "Choose an active household vendor",
          },
        });
    if (input.quantity !== undefined) record.quantity = input.quantity;
    if (input.actualDate !== undefined) record.actualDate = input.actualDate;
    if (input.notes !== undefined) record.notes = input.notes;
    if (input.vendorId !== undefined) {
      record.vendorId = vendor?._id || null;
      record.vendorName = vendor?.name || "";
    }
    updateStatus(entry);
    await entry.save();
    const messageStatus = await notifyVendor(
      entry,
      record,
      req.auth!.householdId,
    );
    res.json({ data: entry, messageStatus });
  } catch (error) {
    if (versionConflict(error))
      return res
        .status(409)
        .json({
          error: {
            code: "DELIVERY_CHANGED",
            message:
              "This delivery changed in another request. Reload it and try again.",
          },
        });
    next(error);
  }
});

router.delete("/:id/deliveries/:recordId", async (req, res, next) => {
  try {
    if (!validId(req.params.id) || !validId(req.params.recordId))
      return res
        .status(400)
        .json({
          error: { code: "INVALID_ID", message: "Invalid delivery id" },
        });
    const entry = await ScheduledDelivery.findOne({
      _id: req.params.id,
      householdId: req.auth!.householdId,
    });
    if (!entry)
      return res
        .status(404)
        .json({
          error: { code: "NOT_FOUND", message: "Scheduled delivery not found" },
        });
    const record = entry.deliveryRecords.id(req.params.recordId);
    if (!record)
      return res
        .status(404)
        .json({
          error: { code: "NOT_FOUND", message: "Delivery record not found" },
        });
    record.deleteOne();
    updateStatus(entry);
    await entry.save();
    res.json({ data: entry });
  } catch (error) {
    if (versionConflict(error))
      return res
        .status(409)
        .json({
          error: {
            code: "DELIVERY_CHANGED",
            message:
              "This delivery changed in another request. Reload it and try again.",
          },
        });
    next(error);
  }
});

router.post("/:id/:action", async (req, res, next) => {
  try {
    if (!validId(req.params.id))
      return res
        .status(400)
        .json({
          error: {
            code: "INVALID_ID",
            message: "Invalid scheduled delivery id",
          },
        });
    if (
      !["zero-consumption", "skip", "cancel", "reopen"].includes(
        req.params.action,
      )
    )
      return res
        .status(404)
        .json({ error: { code: "NOT_FOUND", message: "Route not found" } });
    const { reason } = closeSchema.parse(req.body ?? {});
    const entry = await ScheduledDelivery.findOne({
      _id: req.params.id,
      householdId: req.auth!.householdId,
    });
    if (!entry)
      return res
        .status(404)
        .json({
          error: { code: "NOT_FOUND", message: "Scheduled delivery not found" },
        });
    if (req.params.action === "reopen") {
      if (entry.status !== "skipped")
        return res
          .status(409)
          .json({
            error: {
              code: "DELIVERY_NOT_SKIPPED",
              message: "Only a skipped delivery can be reopened",
            },
          });
      entry.status = "pending";
      entry.closeReason = "";
      updateStatus(entry);
    } else if (req.params.action === "zero-consumption") {
      if (entry.status !== "pending" || entry.deliveryRecords.length)
        return res
          .status(409)
          .json({
            error: {
              code: "DELIVERY_ALREADY_STARTED",
              message:
                "Zero consumption can only be recorded before any quantity is delivered",
            },
          });
      entry.status = "zero_consumption";
    } else {
      if (!["pending", "partially_delivered"].includes(entry.status))
        return res
          .status(409)
          .json({
            error: {
              code: "DELIVERY_ALREADY_CLOSED",
              message: "This scheduled delivery is already closed",
            },
          });
      entry.status = req.params.action === "skip" ? "skipped" : "cancelled";
    }
    entry.closeReason = reason || "";
    await entry.save();
    res.json({ data: entry });
  } catch (error) {
    if (versionConflict(error))
      return res
        .status(409)
        .json({
          error: {
            code: "DELIVERY_CHANGED",
            message:
              "This delivery changed in another request. Reload it and try again.",
          },
        });
    next(error);
  }
});

export default router;

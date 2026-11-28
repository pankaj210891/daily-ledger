import mongoose, { Schema } from "mongoose";

const vendorSchema = new Schema(
  {
    householdId: {
      type: Schema.Types.ObjectId,
      ref: "Household",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    nameKey: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, trim: true, maxlength: 16, default: "" },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      maxlength: 254,
      default: "",
    },
    autoDeliveryMessages: { type: Boolean, default: false },
    deliveryMessageChannel: {
      type: String,
      enum: ["whatsapp", "sms"],
      default: "whatsapp",
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

vendorSchema.index({ householdId: 1, nameKey: 1 }, { unique: true });

export const Vendor =
  mongoose.models.Vendor || mongoose.model("Vendor", vendorSchema);

import mongoose from "mongoose";

const messageSchema = new mongoose.Schema({
  phoneNumber: String,
  message: String,
  sendAt: Date,
  sent: { type: Boolean, default: false },
});

export default mongoose.model("Message", messageSchema);
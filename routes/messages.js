import express from "express";
import Message from "../models/Message.js ";
const router = express.Router();

router.post("/", async (req, res) => {
  try {
    const { phoneNumber, message, sendAt } = req.body;
    const newMessage = new Message({ phoneNumber, message, sendAt });
    await newMessage.save();
    res.status(201).json({ message: "✅ Guardado correctamente" });
  } catch (err) {
    res.status(500).json({ error: "Error al guardar el mensaje" });
  }
});

export default router;
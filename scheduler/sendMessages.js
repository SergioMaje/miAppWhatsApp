import cron from "node-cron";
import fetch from "node-fetch";
import Message from "../scheduler/sendMessages.js ";
import dotenv from "dotenv";

dotenv.config();

const WHATSAPP_URL = `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`;

cron.schedule("* * * * *", async () => {
  // Se ejecuta cada minuto
  const now = new Date();
  const messages = await Message.find({ sendAt: { $lte: now }, sent: false });

  for (const msg of messages) {
    try {
      const res = await fetch(WHATSAPP_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.META_TOKEN}`,
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: msg.phoneNumber,
          type: "text",
          text: { body: msg.message },
        }),
      });

      if (res.ok) {
        msg.sent = true;
        await msg.save();
        console.log(`📤 Mensaje enviado a ${msg.phoneNumber}`);
      } else {
        const data = await res.text();
        console.error("❌ Error enviando mensaje:", data);
      }
    } catch (err) {
      console.error("❌ Error en envío:", err.message);
    }
  }
});
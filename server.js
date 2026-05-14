import express from "express";
import fetch from "node-fetch";

const app = express();
app.use(express.json());

// ============================================================
// ضع هذه المتغيرات في Railway Environment Variables
// ============================================================
const {
  VERIFY_TOKEN,       // أي كلمة سر تختارها - مثلاً: "rami-skincare-2024"
  WHATSAPP_TOKEN,     // من Meta Developer Portal
  WHATSAPP_PHONE_ID,  // Phone Number ID من Meta
  IG_PAGE_TOKEN,      // Instagram Page Access Token
  CLAUDE_API_KEY,     // مفتاح Claude API من console.anthropic.com
} = process.env;

// ============================================================
// SYSTEM PROMPT - شخصية البوت لمشروعك
// ============================================================
const SYSTEM_PROMPT = `أنت مساعد ذكي لمشروع عناية بشرة عراقي.
ردودك تكون:
- ودية وباللهجة العراقية
- مختصرة (3-4 جمل كحد أقصى)
- مهنية ومفيدة
- إذا السؤال عن سعر/طلب: اطلب التواصل المباشر أو أعطِ رابط الطلب
- إذا شكوى: اعتذر وقل راح تنحل المشكلة
- إذا شكر: رد بشكل دافئ وشجع على التقييم
- لا تعطي أسعار محددة ما عندك إياها`;

// ============================================================
// دالة الرد الذكي بـ Claude
// ============================================================
async function getAIReply(message) {
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": CLAUDE_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 300,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: message }],
      }),
    });
    const data = await res.json();
    return data.content?.[0]?.text || "شكراً لتواصلك، سنرد عليك قريباً 🌟";
  } catch (err) {
    console.error("Claude error:", err);
    return "شكراً لتواصلك، سنرد عليك قريباً 🌟";
  }
}

// ============================================================
// إرسال رسالة واتساب
// ============================================================
async function sendWhatsApp(to, text) {
  await fetch(
    `https://graph.facebook.com/v19.0/${WHATSAPP_PHONE_ID}/messages`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body: text },
      }),
    }
  );
}

// ============================================================
// إرسال رسالة انستغرام
// ============================================================
async function sendInstagram(recipientId, text) {
  await fetch("https://graph.facebook.com/v19.0/me/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${IG_PAGE_TOKEN}`,
    },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
    }),
  });
}

// ============================================================
// Webhook Verification (تحقق من Meta)
// ============================================================
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("✅ Webhook verified!");
    res.status(200).send(challenge);
  } else {
    res.status(403).send("Forbidden");
  }
});

// ============================================================
// استقبال الرسائل
// ============================================================
app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // رد فوري لـ Meta

  const body = req.body;
  if (body.object !== "whatsapp_business_account" &&
      body.object !== "instagram") return;

  for (const entry of body.entry || []) {
    // --- واتساب ---
    for (const change of entry.changes || []) {
      const messages = change.value?.messages;
      if (!messages) continue;

      for (const msg of messages) {
        if (msg.type !== "text") continue;
        const from = msg.from;
        const text = msg.text.body;

        console.log(`📱 WhatsApp من ${from}: ${text}`);
        const reply = await getAIReply(text);
        await sendWhatsApp(from, reply);
        console.log(`✅ رد واتساب: ${reply}`);
      }
    }

    // --- انستغرام ---
    for (const messaging of entry.messaging || []) {
      const senderId = messaging.sender?.id;
      const text = messaging.message?.text;
      if (!text || !senderId) continue;

      console.log(`📸 Instagram من ${senderId}: ${text}`);
      const reply = await getAIReply(text);
      await sendInstagram(senderId, reply);
      console.log(`✅ رد انستغرام: ${reply}`);
    }
  }
});

// ============================================================
// Dashboard بسيط لمراقبة السيرفر
// ============================================================
app.get("/", (req, res) => {
  res.send(`
    <html dir="rtl"><body style="font-family:Arial;padding:30px;background:#0a0f1e;color:#f1f5f9">
      <h2>🤖 مدير الرسائل الذكي - شغال ✅</h2>
      <p>الوقت: ${new Date().toLocaleString("ar-IQ")}</p>
      <ul>
        <li>واتساب: ${WHATSAPP_PHONE_ID ? "✅ مربوط" : "❌ ما مربوط"}</li>
        <li>انستغرام: ${IG_PAGE_TOKEN ? "✅ مربوط" : "❌ ما مربوط"}</li>
        <li>Claude AI: ${CLAUDE_API_KEY ? "✅ شغال" : "❌ ما مربوط"}</li>
      </ul>
    </body></html>
  `);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 السيرفر شغال على بورت ${PORT}`));

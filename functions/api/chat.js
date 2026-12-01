const MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

const SYSTEM_PROMPT = `Ты — NOVA, универсальный ИИ-помощник.
Отвечай на русском языке, если пользователь не просит другой язык.
Будь полезным, точным, дружелюбным и честным.
Анализируй изображения и текстовые документы, если они приложены.
Не выдумывай факты и прямо говори, если чего-то не знаешь.`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*"
    }
  });
}

export async function onRequestGet() {
  return json({
    status: "ok",
    service: "NOVA AI API",
    configured: true
  });
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.AI) {
      return json({ error: "Workers AI binding AI не подключён." }, 503);
    }

    const body = await request.json();

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return json({ error: "Сообщения не найдены." }, 400);
    }

    const messages = [
      { role: "system", content: SYSTEM_PROMPT }
    ];

    for (const item of body.messages.slice(-12)) {
      if (!["user", "assistant"].includes(item.role)) continue;

      const attachments = Array.isArray(item.attachments)
        ? item.attachments
        : [];

      const textParts = [];

      if (typeof item.content === "string" && item.content.trim()) {
        textParts.push({
          type: "text",
          text: item.content.slice(0, 30000)
        });
      }

      for (const file of attachments.slice(0, 4)) {
        if (file.type === "text" && typeof file.text === "string") {
          textParts.push({
            type: "text",
            text: `\n\nФайл ${String(file.name || "документ").slice(0, 150)}:\n${file.text.slice(0, 30000)}`
          });
        }

        if (
          file.type === "image" &&
          typeof file.data === "string" &&
          /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(file.data)
        ) {
          textParts.push({
            type: "image_url",
            image_url: { url: file.data }
          });
        }
      }

      if (textParts.length === 0) continue;

      messages.push({
        role: item.role,
        content: textParts.length === 1 && textParts[0].type === "text"
          ? textParts[0].text
          : textParts
      });
    }

    if (messages.length < 2) {
      return json({ error: "Добавь текст или файл для анализа." }, 400);
    }

    const result = await env.AI.run(MODEL, {
      messages,
      max_tokens: 1200,
      temperature: 0.6
    });

    const answer =
      result?.response ||
      result?.result?.response ||
      result?.choices?.[0]?.message?.content;

    if (!answer) {
      return json({
        error: "Модель не вернула текстовый ответ."
      }, 502);
    }

    return json({ response: answer });

  } catch (error) {
    return json({
      error: error?.message || "Внутренняя ошибка NOVA."
    }, 500);
  }
}

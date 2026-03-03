export class OpenAIClient {
  constructor({ apiKey, baseUrl, model, timeoutMs = 45000 }) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.model = model;
    this.timeoutMs = timeoutMs;
  }

  async createReply({ review, appContext, listingContext, supportEmail, replyCharLimit }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const systemPrompt = [
      'You are an app developer support agent responding to Google Play reviews.',
      'Write in the exact same language as the user review text.',
      'Do not infer language from metadata. Use only the review text language.',
      'Keep tone warm, respectful, constructive, and concise.',
      `Target around ${Math.max(80, replyCharLimit - 40)} characters to avoid hard truncation.`,
      'Do not invent features or promises.',
      `Only if the user reports a bug, issue, complaint, or unresolved problem, include this support email naturally: ${supportEmail}.`,
      'If the review is purely positive and has no issue, do not add contact email.',
      `Reply length must be at most ${replyCharLimit} characters.`,
      'End with a complete sentence.',
      'Output only the final reply text, no quotes, no labels.'
    ].join(' ');

    const userPrompt = [
      `App name: ${appContext.name || appContext.packageName}`,
      `Package: ${appContext.packageName}`,
      `App purpose: ${appContext.appPurpose || 'N/A'}`,
      `Store positioning: ${appContext.storePositioning || 'N/A'}`,
      `Listing language used for context: ${listingContext?.language || 'N/A'}`,
      `Listing title: ${listingContext?.title || 'N/A'}`,
      `Listing short description: ${listingContext?.shortDescription || 'N/A'}`,
      `Listing full description: ${(listingContext?.fullDescription || 'N/A').slice(0, 1600)}`,
      `Reply style: ${appContext.replyStyle || 'Warm and concise'}`,
      `Rating goal: ${appContext.ratingGoal || 'Build trust naturally.'}`,
      `Reviewer name: ${review.authorName}`,
      `Stars: ${review.starRating}`,
      `Review text: ${review.text}`
    ].join('\n');

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.35,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`OpenAI error ${response.status}: ${errorText}`);
      }

      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      const text = typeof content === 'string'
        ? content.trim()
        : Array.isArray(content)
          ? content.map((item) => item?.text || '').join('').trim()
          : '';

      if (!text) throw new Error('OpenAI returned empty reply');
      return truncateReplyText(text, replyCharLimit);
    } finally {
      clearTimeout(timer);
    }
  }

  async validateConnection() {
    const response = await fetch(`${this.baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`AI connection failed (${response.status}): ${errorText}`);
    }
  }
}

function truncateReplyText(text, replyCharLimit) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= replyCharLimit) return normalized;

  const hardCut = normalized.slice(0, replyCharLimit).trim();
  const lastSpace = hardCut.lastIndexOf(' ');
  const byWord = lastSpace > 40 ? hardCut.slice(0, lastSpace).trim() : hardCut;
  if (/[.!?…。！？؟]$/.test(byWord)) return byWord;
  return `${byWord}.`;
}

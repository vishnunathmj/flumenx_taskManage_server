const assistTask = async (req, res) => {
  const { title, description = '' } = req.body;
  if (!title?.trim()) {
    return res.status(400).json({ success: false, message: 'Task title is required' });
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.GEMINI_API;
  if (!apiKey) {
    return res.status(503).json({ success: false, message: 'Gemini API key is not configured on the server' });
  }

  try {
    const prompt = `Help plan this task. Return only a JSON object with keys description, subtasks, priority, reason. The description must be 2 to 4 sentences. subtasks must contain exactly 3 short strings. priority must be Low, Medium, or High. reason must be one sentence.\n\nTask title: ${title.trim()}\nCurrent description: ${description.trim()}`;
    const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
    const requestGemini = () => fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
        }),
      }
    );

    let response = await requestGemini();
    // Gemini can briefly return UNAVAILABLE during demand spikes. Retry that transient case once.
    if (response.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      response = await requestGemini();
    }

    const responseText = await response.text();
    let providerData;
    try {
      providerData = JSON.parse(responseText);
    } catch (parseError) {
      console.error('[AI task-assist] Gemini returned a non-JSON HTTP response', {
        model,
        httpStatus: response.status,
      });
      return res.status(502).json({
        success: false,
        message: 'Gemini returned an unreadable response. Please try again.',
      });
    }

    if (!response.ok) {
      const providerError = providerData.error || {};
      console.error('[AI task-assist] Gemini request failed', {
        model,
        httpStatus: response.status,
        status: providerError.status || 'UNKNOWN',
        message: (providerError.message || 'No provider message').slice(0, 300),
      });

      let message = `Gemini request failed (HTTP ${response.status}). Please try again.`;
      if (response.status === 401 || response.status === 403) {
        message = 'Gemini rejected the server API key. Check the Gemini key configured in backend/.env.';
      } else if (response.status === 404) {
        message = `Gemini model "${model}" was not found or is not available to this API key.`;
      } else if (response.status === 429) {
        message = 'Gemini usage is currently rate limited. Please wait a moment and try again.';
      } else if (response.status === 503) {
        message = 'Gemini is temporarily busy. Please try again in a moment.';
      }

      return res.status(502).json({ success: false, message });
    }

    const text = providerData.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim();
    if (!text) {
      const blockReason = providerData.promptFeedback?.blockReason || providerData.candidates?.[0]?.finishReason;
      console.error('[AI task-assist] Gemini response did not contain generated text', {
        model,
        blockReason: blockReason || 'not provided',
      });
      return res.status(502).json({
        success: false,
        message: blockReason
          ? 'Gemini could not generate suggestions for this task text. Try rephrasing the title or description.'
          : 'Gemini returned an empty response. Please try again.',
      });
    }

    let suggestion;
    try {
      suggestion = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch (parseError) {
      console.error('[AI task-assist] Gemini response text was not valid JSON', { model });
      return res.status(502).json({
        success: false,
        message: 'Gemini returned suggestions in an unexpected format. Please try again.',
      });
    }

    if (!suggestion || typeof suggestion !== 'object' || Array.isArray(suggestion)) {
      console.error('[AI task-assist] Gemini JSON value was not an object', { model });
      return res.status(502).json({
        success: false,
        message: 'Gemini returned an unexpected suggestion format. Please try again.',
      });
    }

    const validPriority = ['Low', 'Medium', 'High'].includes(suggestion.priority);
    const sentenceCount = (suggestion.description?.match(/[.!?](?:\s|$)/g) || []).length;
    const reasonSentenceCount = (suggestion.reason?.match(/[.!?](?:\s|$)/g) || []).length;
    if (
      typeof suggestion.description !== 'string' || sentenceCount < 2 || sentenceCount > 4 ||
      !Array.isArray(suggestion.subtasks) || suggestion.subtasks.length !== 3 ||
      suggestion.subtasks.some((item) => typeof item !== 'string' || !item.trim()) ||
      !validPriority || typeof suggestion.reason !== 'string' || !suggestion.reason.trim() || reasonSentenceCount !== 1
    ) {
      console.error('[AI task-assist] Gemini response failed output validation', {
        model,
        descriptionSentenceCount: sentenceCount,
        subtaskCount: Array.isArray(suggestion.subtasks) ? suggestion.subtasks.length : null,
        validPriority,
        reasonSentenceCount,
      });
      return res.status(502).json({
        success: false,
        message: 'Gemini returned suggestions that did not match the required format. Please try again.',
      });
    }

    return res.json({ success: true, data: { ...suggestion, subtasks: suggestion.subtasks.map((item) => item.trim()) } });
  } catch (error) {
    console.error('[AI task-assist] Unexpected Gemini integration error', {
      name: error.name,
      message: error.message,
    });
    return res.status(502).json({
      success: false,
      message: 'The Gemini request could not be completed. Check the backend connection and try again.',
    });
  }
};

module.exports = { assistTask };

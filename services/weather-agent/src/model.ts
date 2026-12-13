import { z } from 'zod';
export const mode = () => (process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL ? 'GEMINI' : 'SIMULATION');
type Declaration = { name: string; description: string; parameters: object };
export async function runModel(
  prompt: string,
  tools: Declaration[],
  execute: (name: string, args: unknown) => Promise<unknown>,
) {
  const key = process.env.GEMINI_API_KEY,
    model = process.env.GEMINI_MODEL;
  if (!key || !model) throw new Error('SIMULATION');
  const contents: object[] = [{ role: 'user', parts: [{ text: prompt }] }];
  const signal = AbortSignal.timeout(11000);
  for (let step = 0; step < 5; step++) {
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
      {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          contents,
          tools: [{ functionDeclarations: tools }],
          generationConfig: { temperature: 0 },
        }),
        signal,
      },
    );
    if (!response.ok) throw new Error('MODEL_UNAVAILABLE');
    const content = z
      .object({
        candidates: z
          .array(
            z.object({
              content: z
                .object({
                  parts: z.array(
                    z
                      .object({
                        functionCall: z
                          .object({ name: z.string(), args: z.unknown(), id: z.string().optional() })
                          .optional(),
                        text: z.string().optional(),
                      })
                      .passthrough(),
                  ),
                })
                .passthrough(),
            }),
          )
          .min(1),
      })
      .parse(await response.json()).candidates[0].content;
    contents.push(content);
    const parts: object[] = [];
    for (const part of content.parts) {
      const call = part.functionCall;
      if (!call) continue;
      if (!tools.some((t) => t.name === call.name)) throw new Error('TOOL_DENIED');
      const result = await execute(call.name, call.args);
      parts.push({ functionResponse: { name: call.name, id: call.id, response: { result } } });
    }
    if (!parts.length)
      return JSON.parse(
        content.parts
          .map((p) => p.text ?? '')
          .join('')
          .replace(/^```(?:json)?\s*|\s*```$/g, ''),
      ) as unknown;
    contents.push({ role: 'user', parts });
  }
  throw new Error('TOOL_LIMIT');
}

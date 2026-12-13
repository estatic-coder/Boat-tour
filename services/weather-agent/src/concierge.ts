import { Body, Controller, Headers, Post, HttpCode } from '@nestjs/common';
import { z } from 'zod';
import { authorize, failure } from './decisions.js';
import { mode, runModel } from './model.js';
import { HealthService } from './health.js';
const language = z.enum(['en', 'ml', 'fr', 'hi']);
const filters = z
  .object({
    category: z.enum(['BOAT', 'HIKE', 'CITY_WALK']).optional(),
    language: language.optional(),
    date: z.string().date().optional(),
    maxPriceInr: z.number().int().positive().optional(),
    q: z.string().max(100).optional(),
  })
  .strict();
export const readOnly = z.discriminatedUnion('tool', [
  z.object({ tool: z.literal('search_tours'), input: filters }).strict(),
  z
    .object({ tool: z.literal('get_health_score'), input: z.object({ departureId: z.string().uuid() }).strict() })
    .strict(),
]);
const tours = z.array(
  z
    .object({
      id: z.string().uuid(),
      priceInr: z.number(),
      departures: z.array(z.object({ id: z.string().uuid() }).passthrough()),
    })
    .passthrough(),
);
export function parseQuery(query: string, lang?: z.infer<typeof language>) {
  const category = /boat|cruise|bateau|croisière|बोट|नाव|नौका|വള്ള|ബോട്ട്/iu.test(query)
    ? 'BOAT'
    : /hike|trek|randonn|ट्रेक|പദയാത്ര|ട്രെക്ക/iu.test(query)
      ? 'HIKE'
      : /walk|city|ville|promenade|शहर|പട്ടണ|നഗര/iu.test(query)
        ? 'CITY_WALK'
        : undefined;
  const selected = /english|anglais|अंग्रेज़ी|ഇംഗ്ലീഷ്/iu.test(query)
    ? 'en'
    : /malayalam|മലയാള/iu.test(query)
      ? 'ml'
      : /french|français/iu.test(query)
        ? 'fr'
        : /hindi|हिन्दी|हिंदी/iu.test(query)
          ? 'hi'
          : lang;
  const tomorrow = /tomorrow|demain|कल|നാളെ/iu.test(query);
  const date = new Date(Date.now() + 19800000 + (tomorrow ? 86400000 : 0)).toISOString().slice(0, 10);
  const price = query.match(/[0-9]{3,6}/)?.[0];
  return filters.parse({
    category,
    language: selected,
    date,
    maxPriceInr: price ? Number(price) : undefined,
    q: query.match(/alleppey|munnar|trivandrum/i)?.[0],
  });
}
export function checkIds(ids: string[], found: { id: string }[]) {
  if (!ids.every((id) => found.some((t) => t.id === id))) throw new Error('UNKNOWN_TOUR');
  return found.filter((t) => ids.includes(t.id));
}
@Controller('api/v1/concierge')
export class Concierge {
  constructor(private health: HealthService) {}
  @Post('query')
  @HttpCode(200)
  async query(@Headers('authorization') auth: string, @Body() body: unknown) {
    authorize(auth);
    const request = z
      .object({ query: z.string().trim().min(1).max(500), language: language.optional() })
      .strict()
      .safeParse(body);
    if (!request.success) throw failure('INVALID_QUERY', 400);
    const toolCalls: { tool: string; input: unknown; output: object }[] = [];
    let structuredFilters = parseQuery(request.data.query, request.data.language);
    let found: z.infer<typeof tours> = [];
    let agentMode = 'SIMULATION';
    const execute = async (tool: string, input: unknown) => {
      const action = readOnly.parse({ tool, input });
      if (action.tool === 'search_tours') {
        if (toolCalls.length) throw new Error('LIMIT');
        structuredFilters = action.input;
        const url = new URL('/api/v1/tours', process.env.TOUR_URL);
        for (const [key, v] of Object.entries(action.input))
          if (v !== undefined && key !== 'maxPriceInr') url.searchParams.set(key, String(v));
        const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
        if (!r.ok) throw failure('SEARCH_UNAVAILABLE', 503);
        found = tours
          .parse(await r.json())
          .filter((t) => t.priceInr <= (structuredFilters.maxPriceInr ?? Infinity))
          .slice(0, 5);
        const output = {
          tourIds: found.map((t) => t.id),
          departureIds: found.flatMap((t) => t.departures.map((d) => d.id)),
        };
        toolCalls.push({ tool, input, output });
        return output;
      }
      const id = action.input.departureId;
      if (!found.some((t) => t.departures.some((d) => d.id === id)) || toolCalls.length > 5)
        throw new Error('UNKNOWN_DEPARTURE');
      const { level, score, source } = await this.health.get(id);
      const output = { level, score, source };
      toolCalls.push({ tool, input, output });
      return output;
    };
    if (mode() === 'GEMINI')
      try {
        const out = await runModel(
          'Call search_tours once. Optionally get_health_score for returned departures. Output JSON {"tourIds":[]} with matching returned IDs only. Query: ' +
            JSON.stringify(request.data),
          [
            {
              name: 'search_tours',
              description: 'Find tours',
              parameters: {
                type: 'OBJECT',
                properties: {
                  category: { type: 'STRING', enum: ['BOAT', 'HIKE', 'CITY_WALK'] },
                  language: { type: 'STRING' },
                  date: { type: 'STRING' },
                  maxPriceInr: { type: 'INTEGER' },
                  q: { type: 'STRING' },
                },
              },
            },
            {
              name: 'get_health_score',
              description: 'Read weather score',
              parameters: {
                type: 'OBJECT',
                properties: { departureId: { type: 'STRING' } },
                required: ['departureId'],
              },
            },
          ],
          execute,
        );
        const { tourIds } = z
          .object({ tourIds: z.array(z.string().uuid()) })
          .strict()
          .parse(out);
        if (!toolCalls.length) throw new Error('NO_EVIDENCE');
        checkIds(tourIds, found);
        found = found.filter((t) => tourIds.includes(t.id));
        agentMode = 'GEMINI';
      } catch {
        toolCalls.length = 0;
        structuredFilters = parseQuery(request.data.query, request.data.language);
      }
    if (!toolCalls.length) await execute('search_tours', structuredFilters);
    if (toolCalls.length === 1 && found[0]?.departures[0])
      await execute('get_health_score', { departureId: found[0].departures[0].id });
    return {
      agentMode,
      modelName: agentMode === 'GEMINI' ? process.env.GEMINI_MODEL : null,
      structuredFilters,
      recommendedTours: found,
      toolCalls,
      reply: agentMode + ' · ' + found.length + ' matching tours. No booking made.',
      explanation:
        'Applied ' +
        Object.entries(structuredFilters)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => k + '=' + v)
          .join(', ') +
        ' ' +
        toolCalls
          .slice(1)
          .map((t) => Object.values(t.output).join(' '))
          .join(', '),
    };
  }
}

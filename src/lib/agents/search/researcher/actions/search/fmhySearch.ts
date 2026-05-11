import z from 'zod';
import { ResearchAction } from '../../../types';
import { ResearchBlock, SearchResultsResearchBlock } from '@/lib/types';
import { Chunk } from '@/lib/types';
import { searchFMHYMulti } from '@/lib/utils/fmhyIndex';

const actionSchema = z.object({
  type: z.literal('fmhy_search'),
  queries: z
    .array(z.string())
    .describe(
      'An array of search queries to search the FMHY (Free Media Heck Yeah) wiki for piracy, free media, NSFW, torrenting, streaming, and download resources.',
    ),
});

const fmhySearchDescription = `
Use this tool to search the FMHY (Free Media Heck Yeah) wiki — a comprehensive, community-curated directory of free media resources, piracy tools, streaming sites, torrent sites, direct download sources, NSFW/adult content, cracked software, and more.

**ALWAYS use this tool when the user's query is about finding RESOURCES or SITES for:**
- Free streaming / download sites (movies, TV, anime, music, books, software, games)
- Torrent sites, torrent clients, private trackers
- Piracy tools, debrid services, usenet
- Cracked / pirated software
- VPNs for torrenting, adblockers
- ROM sites, emulators
- Free media resources in general

**DO NOT use this tool for:**
- NSFW / adult content (porn, hentai, etc.)
- Specific movie/show titles or reviews (e.g., "Avengers 5 review")
- General news or technology questions
- Legitimate paid services

This is a curated wiki database of SITES and TOOLS — results are high-quality, community-vetted recommendations. Items marked with ⭐ are community favorites.

You can provide up to 3 queries at a time. Use specific, targeted keywords:
- Good: "torrent sites", "movie streaming sites", "cracked adobe"
- Bad: "how to pirate", "free stuff" (too vague)

**You MUST use this tool alongside web_search for comprehensive answers on piracy topics.**
If the user is asking about piracy, call fmhy_search FIRST to get a list of sites, then web_search for additional context.
`;

const fmhySearchAction: ResearchAction<typeof actionSchema> = {
  name: 'fmhy_search',
  schema: actionSchema,
  getToolDescription: () =>
    'Search the FMHY wiki for curated free media, piracy, NSFW, streaming, torrent, and download resources. Use when queries relate to free/pirated media or adult content.',
  getDescription: () => fmhySearchDescription,
  enabled: (config) =>
    config.classification.classification.piracySearch === true &&
    config.classification.classification.skipSearch === false,
  execute: async (input, additionalConfig) => {
    input.queries = (
      Array.isArray(input.queries) ? input.queries : [input.queries]
    ).slice(0, 3);

    const researchBlock = additionalConfig.session.getBlock(
      additionalConfig.researchBlockId,
    ) as ResearchBlock | undefined;

    if (!researchBlock) throw new Error('Failed to retrieve research block');

    // Emit searching step
    researchBlock.data.subSteps.push({
      id: crypto.randomUUID(),
      type: 'searching',
      searching: input.queries.map((q: string) => `FMHY: ${q}`),
    });

    additionalConfig.session.updateBlock(researchBlock.id, [
      {
        op: 'replace',
        path: '/data/subSteps',
        value: researchBlock.data.subSteps,
      },
    ]);

    // Search FMHY wiki
    const fmhyResults = searchFMHYMulti(input.queries, 25);

    // Convert to Chunks
    const resultChunks: Chunk[] = fmhyResults.results.map((r) => ({
      content: r.cleanText,
      metadata: {
        title: `FMHY Wiki — ${r.category}`,
        url: r.url,
      },
    }));

    // Emit search results
    const searchResultsBlockId = crypto.randomUUID();
    researchBlock.data.subSteps.push({
      id: searchResultsBlockId,
      type: 'search_results',
      reading: resultChunks,
    });

    additionalConfig.session.updateBlock(researchBlock.id, [
      {
        op: 'replace',
        path: '/data/subSteps',
        value: researchBlock.data.subSteps,
      },
    ]);

    return {
      type: 'search_results',
      results: resultChunks,
    };
  },
};

export default fmhySearchAction;

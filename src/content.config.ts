import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { STAR_NAMES } from './lib/stars';

const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      titleAr: z.string().optional(),
      summary: z.string(),
      kind: z.string(),
      year: z.number().int(),
      yearEnd: z.number().int().optional(),
      inProgress: z.boolean().default(false),
      stack: z.array(z.string()).default([]),
      /** Only links that work for a signed-out visitor. */
      links: z
        .object({ live: z.url(), code: z.url(), android: z.url(), download: z.url() })
        .partial()
        .default({}),
      cover: image().optional(),
      coverAlt: z.string().optional(),
      /** Order on the front page. Leave out to list the project in the index only. */
      featured: z.number().int().min(1).optional(),
      /** Order in the short list of projects without a star. Those left out come last, by file name. */
      more: z.number().int().min(1).optional(),
      /** The star that opens this project on the astrolabe. Every featured project needs its own. */
      star: z.enum(STAR_NAMES).optional(),
      /** Puts the project in a list of its own on the front page, under the others. */
      group: z.enum(['decomp']).optional(),
      /** Short lines on the project's own page about what it does now. */
      today: z.array(z.string()).default([]),
      /** What its own page is built around. A page also needs no more than this: the story can come later. */
      piece: z.enum(['ayah', 'isnad']).optional(),
      draft: z.boolean().default(false),
    }),
});

/** The Arabic words about a project, and the story for its own page. The file has the same name as the project's. */
const projectsAr = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects-ar' }),
  schema: z.object({ title: z.string(), summary: z.string(), kind: z.string(), today: z.array(z.string()).default([]) }),
});

export const collections = { projects, projectsAr };

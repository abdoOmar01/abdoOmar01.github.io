import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { pathTo } from '../i18n/paths';
import type { Lang } from './figures';
import type { StarName } from './stars';

export type Project = CollectionEntry<'projects'>;

/** Drafts show in the dev server and are left out of production builds. */
export const getProjects = () =>
  getCollection('projects', ({ data }) => import.meta.env.DEV || !data.draft);

export type FeaturedProject = Project & { data: { star: StarName } };

export async function getFeatured(): Promise<FeaturedProject[]> {
  const featured = (await getProjects())
    .filter((p) => p.data.featured !== undefined)
    .sort((a, b) => a.data.featured! - b.data.featured!);
  const stars = featured.map((p) => p.data.star);
  if (stars.includes(undefined) || new Set(stars).size < stars.length) {
    throw new Error('Every featured project needs a star of its own. Set `star` in its file in src/content/projects.');
  }
  return featured as FeaturedProject[];
}

const byId = (a: Project, b: Project) => a.id.localeCompare(b.id);

/** The projects without a star or a group, for the short list under the main one. */
export const getMore = async () =>
  (await getProjects())
    .filter((p) => p.data.featured === undefined && !p.data.group)
    .sort((a, b) => (a.data.more ?? 1000) - (b.data.more ?? 1000) || byId(a, b));

/** Old games turned back into code. They have a list of their own. */
export const getDecomps = async () => (await getProjects()).filter((p) => p.data.group === 'decomp').sort(byId);

/** A project has a page of its own once there is a story to tell, or something to build the page around. */
export const hasPage = (p: Project, story?: string) => !!(story?.trim() || p.data.piece);

/** The words about a project in one language, and its name in the other script where it has one. */
export async function wordsOf(p: Project, lang: Lang) {
  if (lang === 'en') return { ...p.data, beside: p.data.titleAr, story: !!p.body?.trim(), page: hasPage(p, p.body) ? pathTo(lang, `projects/${p.id}/`) : undefined };
  const text = await getEntry('projectsAr', p.id);
  if (!text) throw new Error(`"${p.data.title}" has no Arabic text. Add src/content/projects-ar/${p.id}.md with its title, summary and kind.`);
  return { ...text.data, beside: p.data.titleAr && p.data.title, story: !!text.body?.trim(), page: hasPage(p, text.body) ? pathTo(lang, `projects/${p.id}/`) : undefined };
}
export type ProjectWords = Awaited<ReturnType<typeof wordsOf>>;

export const years = ({ data }: Project) =>
  data.yearEnd ? `${data.year}–${data.yearEnd}` : `${data.year}`;

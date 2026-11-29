/**
 * The outside sites ByteStreams follows, shown on the /news page.
 *
 * The live list is the `news_sources` table, edited from the page's Sources section.
 * DEFAULT_NEWS_SOURCES is what that table was seeded with (developer/migrations/025_create_news_sources.sql).
 * The page falls back to it, read-only, whenever the table cannot be read.
 */

export const NEWS_CATEGORIES = [
	{ id: 'healthcare', label: 'Healthcare' },
	{ id: 'ai', label: 'AI & Agents' },
	{ id: 'data', label: 'Data & Cloud' },
	{ id: 'voice', label: 'Voice & Restaurants' }
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number]['id'];

/** A refresh makes one outbound request per feed, and a Worker request is limited in how many it can make. */
export const MAX_NEWS_FEEDS = 45;

export interface NewsSource {
	/** The news_sources row id. The built-in defaults have none. */
	id?: string;
	name: string;
	/** The page a person opens. */
	url: string;
	/** RSS or Atom feed. Null when the site has no usable one, so its headlines are not listed. */
	feedUrl: string | null;
	category: NewsCategory;
}

export interface NewsItem {
	title: string;
	url: string;
	/** ISO timestamp, or null when the feed's date could not be read. */
	publishedAt: string | null;
	source: string;
	category: NewsCategory;
}

export interface NewsResult {
	generatedAt: string;
	items: NewsItem[];
	/** Names of sources whose feed could not be loaded on this refresh. */
	failed: string[];
}

export function isNewsCategory(value: unknown): value is NewsCategory {
	return NEWS_CATEGORIES.some((category) => category.id === value);
}

export const DEFAULT_NEWS_SOURCES: NewsSource[] = [
	// Healthcare
	{ name: 'KFF Health News Morning Briefing', url: 'https://kffhealthnews.org/morning-breakout/', feedUrl: 'https://kffhealthnews.org/morning-breakout/feed/', category: 'healthcare' },
	{ name: 'CMS Newsroom', url: 'https://www.cms.gov/newsroom', feedUrl: 'https://www.cms.gov/newsroom/rss-feeds', category: 'healthcare' },
	{ name: 'Federal Register: CMS rules', url: 'https://www.federalregister.gov/agencies/centers-for-medicare-medicaid-services', feedUrl: 'https://www.federalregister.gov/api/v1/documents.rss?conditions%5Bagencies%5D%5B%5D=centers-for-medicare-medicaid-services&conditions%5Btype%5D%5B%5D=RULE&conditions%5Btype%5D%5B%5D=PRORULE', category: 'healthcare' },
	{ name: 'HealthIT.gov', url: 'https://healthit.gov/blog/', feedUrl: 'https://healthit.gov/blog/feed/', category: 'healthcare' },
	{ name: 'Health API Guy', url: 'https://healthapiguy.substack.com/', feedUrl: 'https://healthapiguy.substack.com/feed', category: 'healthcare' },
	{ name: 'Drug Channels', url: 'https://www.drugchannels.net/', feedUrl: 'https://feeds.feedblitz.com/drugchannels', category: 'healthcare' },
	{ name: 'HFMA', url: 'https://www.hfma.org/', feedUrl: 'https://www.hfma.org/feed/', category: 'healthcare' },
	{ name: 'Healthcare Dive', url: 'https://www.healthcaredive.com/', feedUrl: 'https://www.healthcaredive.com/feeds/news/', category: 'healthcare' },
	{ name: 'Fierce Healthcare', url: 'https://www.fiercehealthcare.com/', feedUrl: 'https://www.fiercehealthcare.com/rss/xml', category: 'healthcare' },
	{ name: 'HIStalk', url: 'https://histalk2.com/', feedUrl: 'https://histalk2.com/feed/', category: 'healthcare' },
	{ name: "Becker's Payer", url: 'https://www.beckerspayer.com/', feedUrl: 'https://www.beckerspayer.com/feed/', category: 'healthcare' },
	{ name: 'KFF', url: 'https://www.kff.org/', feedUrl: 'https://www.kff.org/feed/', category: 'healthcare' },
	{ name: 'STAT', url: 'https://www.statnews.com/', feedUrl: 'https://www.statnews.com/feed/', category: 'healthcare' },
	{ name: 'Epic Research', url: 'https://www.epicresearch.org/', feedUrl: 'https://www.epicresearch.org/feed/', category: 'healthcare' },

	// AI & agents
	{ name: 'Simon Willison', url: 'https://simonwillison.net/', feedUrl: 'https://simonwillison.net/atom/everything/', category: 'ai' },
	{ name: 'TLDR AI', url: 'https://tldr.tech/ai', feedUrl: 'https://tldr.tech/api/rss/ai', category: 'ai' },
	{ name: 'Latent Space', url: 'https://www.latent.space/', feedUrl: 'https://latent.space/feed', category: 'ai' },
	{ name: 'Model Context Protocol blog', url: 'https://blog.modelcontextprotocol.io/', feedUrl: 'https://blog.modelcontextprotocol.io/index.xml', category: 'ai' },
	{ name: 'OpenAI News', url: 'https://openai.com/news/', feedUrl: 'https://openai.com/news/rss.xml', category: 'ai' },
	{ name: 'AWS Machine Learning Blog', url: 'https://aws.amazon.com/blogs/machine-learning/', feedUrl: 'https://aws.amazon.com/blogs/machine-learning/feed/', category: 'ai' },
	{ name: 'The Pragmatic Engineer', url: 'https://newsletter.pragmaticengineer.com/', feedUrl: 'https://newsletter.pragmaticengineer.com/feed', category: 'ai' },
	{ name: 'Claude Code releases', url: 'https://github.com/anthropics/claude-code/releases', feedUrl: 'https://github.com/anthropics/claude-code/releases.atom', category: 'ai' },

	// Data & cloud
	{ name: 'Data Engineering Weekly', url: 'https://www.dataengineeringweekly.com/', feedUrl: 'https://www.dataengineeringweekly.com/feed', category: 'data' },
	{ name: 'Seattle Data Guy', url: 'https://seattledataguy.substack.com/', feedUrl: 'https://seattledataguy.substack.com/feed', category: 'data' },
	{ name: 'Joe Reis', url: 'https://joereis.substack.com/', feedUrl: 'https://joereis.substack.com/feed', category: 'data' },
	{ name: 'Benn Stancil', url: 'https://benn.substack.com/', feedUrl: 'https://benn.substack.com/feed', category: 'data' },
	{ name: 'Data Engineering Podcast', url: 'https://www.dataengineeringpodcast.com/', feedUrl: 'https://serve.podhome.fm/rss/1c0357c0-6aba-5766-a2d5-2090d8dab6bc', category: 'data' },
	{ name: "AWS What's New", url: 'https://aws.amazon.com/new/', feedUrl: 'https://aws.amazon.com/about-aws/whats-new/recent/feed/', category: 'data' },
	{ name: 'AWS Big Data Blog', url: 'https://aws.amazon.com/blogs/big-data/', feedUrl: 'https://aws.amazon.com/blogs/big-data/feed/', category: 'data' },
	{ name: 'Databricks blog', url: 'https://www.databricks.com/blog', feedUrl: 'https://www.databricks.com/feed', category: 'data' },
	{ name: 'dbt Developer Blog', url: 'https://docs.getdbt.com/blog', feedUrl: 'https://docs.getdbt.com/blog/rss.xml', category: 'data' },
	{ name: 'Monte Carlo blog', url: 'https://www.montecarlodata.com/blog/', feedUrl: 'https://montecarlo.ai/feed', category: 'data' },
	{ name: 'Cloudflare blog', url: 'https://blog.cloudflare.com/', feedUrl: 'https://blog.cloudflare.com/rss/', category: 'data' },
	{ name: 'Supabase blog', url: 'https://supabase.com/blog', feedUrl: 'https://supabase.com/rss.xml', category: 'data' },

	// Voice & restaurants
	{ name: 'ElevenLabs blog', url: 'https://elevenlabs.io/blog', feedUrl: 'https://elevenlabs.io/blog/rss.xml', category: 'voice' },
	{ name: 'Telnyx release notes', url: 'https://telnyx.com/release-notes', feedUrl: 'https://telnyx.com/rss.xml', category: 'voice' },
	{ name: 'Expedite', url: 'https://www.expedite.news/', feedUrl: 'https://www.expedite.news/feed', category: 'voice' },
	{ name: 'Restaurant Dive', url: 'https://www.restaurantdive.com/', feedUrl: 'https://www.restaurantdive.com/feeds/news/', category: 'voice' },
	{ name: "Nation's Restaurant News", url: 'https://www.nrn.com/', feedUrl: 'https://www.nrn.com/rss.xml', category: 'voice' },

	// No usable feed: listed as links only
	{ name: 'MLN Connects (CMS weekly email)', url: 'https://www.cms.gov/training-education/medicare-learning-network/newsletter', feedUrl: null, category: 'healthcare' },
	{ name: 'Out-Of-Pocket', url: 'https://www.outofpocket.health/', feedUrl: null, category: 'healthcare' },
	{ name: 'HHS privacy and security email lists', url: 'https://www.hhs.gov/hipaa/for-professionals/list-serve/index.html', feedUrl: null, category: 'healthcare' },
	{ name: 'Healthcare IT News', url: 'https://www.healthcareitnews.com/', feedUrl: null, category: 'healthcare' },
	{ name: 'Anthropic News', url: 'https://www.anthropic.com/news', feedUrl: null, category: 'ai' },
	{ name: 'Anthropic Engineering', url: 'https://www.anthropic.com/engineering', feedUrl: null, category: 'ai' },
	{ name: 'Last Week in AWS (weekly email)', url: 'https://www.lastweekinaws.com/newsletter/', feedUrl: null, category: 'data' },
	{ name: 'Vapi release notes', url: 'https://docs.vapi.ai/whats-new', feedUrl: null, category: 'voice' },
	{ name: 'Voice AI & Voice Agents primer', url: 'https://voiceaiandvoiceagents.com/', feedUrl: null, category: 'voice' }
];

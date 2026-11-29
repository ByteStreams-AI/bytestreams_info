-- Sites shown on the intranet's /news page, so the list can be edited from the page itself.
-- Run this in the hltmzafywzqajjzjpqva Supabase SQL Editor. Safe to run more than once.
--
-- Until it is applied, /news keeps showing the built-in list in src/lib/news.ts and hides its
-- Edit button. The seed below is that same list.
--
-- feed_url NULL means the site has no usable RSS or Atom feed: it is listed as a link only.

CREATE TABLE IF NOT EXISTS news_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    url TEXT NOT NULL CHECK (url ~ '^https?://'),
    feed_url TEXT CHECK (feed_url ~ '^https?://'),
    category TEXT NOT NULL CHECK (category IN ('healthcare', 'ai', 'data', 'voice')),
    created_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS news_sources_name_idx ON news_sources (lower(name));

DROP TRIGGER IF EXISTS news_sources_updated_at ON news_sources;
CREATE TRIGGER news_sources_updated_at
    BEFORE UPDATE ON news_sources
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE news_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON news_sources FROM anon, authenticated;

-- Seed once: skipped when the table already has rows, so re-running never undoes an edit.
INSERT INTO news_sources (name, url, feed_url, category)
SELECT seed.name, seed.url, seed.feed_url, seed.category
FROM (VALUES
    ('KFF Health News Morning Briefing', 'https://kffhealthnews.org/morning-breakout/', 'https://kffhealthnews.org/morning-breakout/feed/', 'healthcare'),
    ('CMS Newsroom', 'https://www.cms.gov/newsroom', 'https://www.cms.gov/newsroom/rss-feeds', 'healthcare'),
    ('Federal Register: CMS rules', 'https://www.federalregister.gov/agencies/centers-for-medicare-medicaid-services', 'https://www.federalregister.gov/api/v1/documents.rss?conditions%5Bagencies%5D%5B%5D=centers-for-medicare-medicaid-services&conditions%5Btype%5D%5B%5D=RULE&conditions%5Btype%5D%5B%5D=PRORULE', 'healthcare'),
    ('HealthIT.gov', 'https://healthit.gov/blog/', 'https://healthit.gov/blog/feed/', 'healthcare'),
    ('Health API Guy', 'https://healthapiguy.substack.com/', 'https://healthapiguy.substack.com/feed', 'healthcare'),
    ('Drug Channels', 'https://www.drugchannels.net/', 'https://feeds.feedblitz.com/drugchannels', 'healthcare'),
    ('HFMA', 'https://www.hfma.org/', 'https://www.hfma.org/feed/', 'healthcare'),
    ('Healthcare Dive', 'https://www.healthcaredive.com/', 'https://www.healthcaredive.com/feeds/news/', 'healthcare'),
    ('Fierce Healthcare', 'https://www.fiercehealthcare.com/', 'https://www.fiercehealthcare.com/rss/xml', 'healthcare'),
    ('HIStalk', 'https://histalk2.com/', 'https://histalk2.com/feed/', 'healthcare'),
    ('Becker''s Payer', 'https://www.beckerspayer.com/', 'https://www.beckerspayer.com/feed/', 'healthcare'),
    ('KFF', 'https://www.kff.org/', 'https://www.kff.org/feed/', 'healthcare'),
    ('STAT', 'https://www.statnews.com/', 'https://www.statnews.com/feed/', 'healthcare'),
    ('Epic Research', 'https://www.epicresearch.org/', 'https://www.epicresearch.org/feed/', 'healthcare'),
    ('Simon Willison', 'https://simonwillison.net/', 'https://simonwillison.net/atom/everything/', 'ai'),
    ('TLDR AI', 'https://tldr.tech/ai', 'https://tldr.tech/api/rss/ai', 'ai'),
    ('Latent Space', 'https://www.latent.space/', 'https://latent.space/feed', 'ai'),
    ('Model Context Protocol blog', 'https://blog.modelcontextprotocol.io/', 'https://blog.modelcontextprotocol.io/index.xml', 'ai'),
    ('OpenAI News', 'https://openai.com/news/', 'https://openai.com/news/rss.xml', 'ai'),
    ('AWS Machine Learning Blog', 'https://aws.amazon.com/blogs/machine-learning/', 'https://aws.amazon.com/blogs/machine-learning/feed/', 'ai'),
    ('The Pragmatic Engineer', 'https://newsletter.pragmaticengineer.com/', 'https://newsletter.pragmaticengineer.com/feed', 'ai'),
    ('Claude Code releases', 'https://github.com/anthropics/claude-code/releases', 'https://github.com/anthropics/claude-code/releases.atom', 'ai'),
    ('Data Engineering Weekly', 'https://www.dataengineeringweekly.com/', 'https://www.dataengineeringweekly.com/feed', 'data'),
    ('Seattle Data Guy', 'https://seattledataguy.substack.com/', 'https://seattledataguy.substack.com/feed', 'data'),
    ('Joe Reis', 'https://joereis.substack.com/', 'https://joereis.substack.com/feed', 'data'),
    ('Benn Stancil', 'https://benn.substack.com/', 'https://benn.substack.com/feed', 'data'),
    ('Data Engineering Podcast', 'https://www.dataengineeringpodcast.com/', 'https://serve.podhome.fm/rss/1c0357c0-6aba-5766-a2d5-2090d8dab6bc', 'data'),
    ('AWS What''s New', 'https://aws.amazon.com/new/', 'https://aws.amazon.com/about-aws/whats-new/recent/feed/', 'data'),
    ('AWS Big Data Blog', 'https://aws.amazon.com/blogs/big-data/', 'https://aws.amazon.com/blogs/big-data/feed/', 'data'),
    ('Databricks blog', 'https://www.databricks.com/blog', 'https://www.databricks.com/feed', 'data'),
    ('dbt Developer Blog', 'https://docs.getdbt.com/blog', 'https://docs.getdbt.com/blog/rss.xml', 'data'),
    ('Monte Carlo blog', 'https://www.montecarlodata.com/blog/', 'https://montecarlo.ai/feed', 'data'),
    ('Cloudflare blog', 'https://blog.cloudflare.com/', 'https://blog.cloudflare.com/rss/', 'data'),
    ('Supabase blog', 'https://supabase.com/blog', 'https://supabase.com/rss.xml', 'data'),
    ('ElevenLabs blog', 'https://elevenlabs.io/blog', 'https://elevenlabs.io/blog/rss.xml', 'voice'),
    ('Telnyx release notes', 'https://telnyx.com/release-notes', 'https://telnyx.com/rss.xml', 'voice'),
    ('Expedite', 'https://www.expedite.news/', 'https://www.expedite.news/feed', 'voice'),
    ('Restaurant Dive', 'https://www.restaurantdive.com/', 'https://www.restaurantdive.com/feeds/news/', 'voice'),
    ('Nation''s Restaurant News', 'https://www.nrn.com/', 'https://www.nrn.com/rss.xml', 'voice'),
    ('MLN Connects (CMS weekly email)', 'https://www.cms.gov/training-education/medicare-learning-network/newsletter', NULL, 'healthcare'),
    ('Out-Of-Pocket', 'https://www.outofpocket.health/', NULL, 'healthcare'),
    ('HHS privacy and security email lists', 'https://www.hhs.gov/hipaa/for-professionals/list-serve/index.html', NULL, 'healthcare'),
    ('Healthcare IT News', 'https://www.healthcareitnews.com/', NULL, 'healthcare'),
    ('Anthropic News', 'https://www.anthropic.com/news', NULL, 'ai'),
    ('Anthropic Engineering', 'https://www.anthropic.com/engineering', NULL, 'ai'),
    ('Last Week in AWS (weekly email)', 'https://www.lastweekinaws.com/newsletter/', NULL, 'data'),
    ('Vapi release notes', 'https://docs.vapi.ai/whats-new', NULL, 'voice'),
    ('Voice AI & Voice Agents primer', 'https://voiceaiandvoiceagents.com/', NULL, 'voice')
) AS seed(name, url, feed_url, category)
WHERE NOT EXISTS (SELECT 1 FROM news_sources);

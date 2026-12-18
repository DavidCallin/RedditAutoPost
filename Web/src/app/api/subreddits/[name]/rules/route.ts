import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername } from '@/lib/automation/browser-registry';
import { compteTracking } from '@/lib/automation/tracking-account';

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { name } = await params;
  const subredditName = name.replace(/^r\//, '').trim();

  // Même compte que le tracking (choisi sur la page Tracking)
  const compte = await compteTracking(session.user.id);
  if (!compte.ok) return NextResponse.json({ error: compte.error }, { status: compte.status });
  const account = compte.account;

  let browser = null;
  let shouldClose = false;
  const existing = findBrowserByUsername(account.username);

  try {
    if (existing) {
      browser = existing.browser;
    } else {
      browser = await launchBrowser(account.username);
      shouldClose = true;
    }

    const page = await browser.newPage();
    await page.goto('https://old.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await new Promise(r => setTimeout(r, 1500));

    // Infos du subreddit
    const about = await page.evaluate(async (sub) => {
      try {
        const r = await fetch(`/r/${sub}/about.json`, { credentials: 'include' });
        if (r.status !== 200) return null;
        const data = await r.json();
        const d = data?.data;
        if (!d) return null;
        return {
          name: d.display_name,
          subscribers: d.subscribers ?? 0,
          submissionType: d.submission_type ?? 'any',
          isNsfw: d.over18 ?? false,
          publicDescription: (d.public_description || '').slice(0, 300),
          allowedPostTypes: {
            text: d.submission_type !== 'link',
            link: d.submission_type !== 'self',
          },
        };
      } catch { return null; }
    }, subredditName);

    // Règles de publication
    const requirements = await page.evaluate(async (sub) => {
      try {
        const r = await fetch(`/api/v1/${sub}/post_requirements.json`, { credentials: 'include' });
        if (r.status !== 200) return null;
        return await r.json();
      } catch { return null; }
    }, subredditName);

    // Règles affichées du subreddit
    const rules = await page.evaluate(async (sub) => {
      try {
        const r = await fetch(`/r/${sub}/about/rules.json`, { credentials: 'include' });
        if (r.status !== 200) return null;
        const data = await r.json();
        return (data?.rules || []).map((rule: any) => ({
          title: rule.short_name,
          description: (rule.description || '').slice(0, 500),
          kind: rule.kind,
        }));
      } catch { return null; }
    }, subredditName);

    await page.close();

    const result: any = {
      subreddit: about,
      postRequirements: null,
      rules: rules || [],
    };

    if (requirements) {
      result.postRequirements = {
        flairRequired: !!requirements.is_flair_required,
        titleMinLength: requirements.title_text_min_length || 0,
        titleMaxLength: requirements.title_text_max_length || 300,
        titleRequiredStrings: requirements.title_required_strings || [],
        titleBlacklistedStrings: requirements.title_blacklisted_strings || [],
        titleRegexes: requirements.title_regexes || [],
        bodyRequired: requirements.body_restriction_policy === 'required',
        bodyMinLength: requirements.body_text_min_length || 0,
        bodyMaxLength: requirements.body_text_max_length || 0,
        linkRequired: requirements.link_restriction_policy === 'required',
        domainWhitelist: requirements.domain_whitelist || [],
        domainBlacklist: requirements.domain_blacklist || [],
      };
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  } finally {
    if (shouldClose && browser) await browser.close();
  }
}

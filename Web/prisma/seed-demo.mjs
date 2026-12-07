import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Insertion des données de démo...');

  // ─── Utilisateur ───
  const passwordHash = await bcrypt.hash('admin123', 12);
  const user = await prisma.user.upsert({
    where: { email: 'super@admin.com' },
    update: {},
    create: { name: 'admin', email: 'super@admin.com', passwordHash, role: 'superadmin' },
  });
  console.log(`Utilisateur: ${user.name} (${user.role})`);

  // ─── Comptes Reddit ───
  const accounts = [];
  const accountData = [
    { username: 'Ill-Bumblebee-2373', status: 'connected', lastConnected: new Date() },
    { username: 'MarketingBot_FR', status: 'connected', lastConnected: new Date(Date.now() - 3600000) },
    { username: 'ContentPoster42', status: 'disconnected', lastConnected: null },
  ];
  for (const a of accountData) {
    const acc = await prisma.redditAccount.upsert({
      where: { username_userId: { username: a.username, userId: user.id } },
      update: { status: a.status, lastConnected: a.lastConnected },
      create: { username: a.username, status: a.status, lastConnected: a.lastConnected, userId: user.id, profilePath: `/home/geekon/.config/reddit-assistant/profiles/${a.username}` },
    });
    accounts.push(acc);
  }
  console.log(`${accounts.length} comptes Reddit créés`);

  // ─── Subreddits ───
  const subNames = [
    'webdev', 'javascript', 'reactjs', 'nextjs', 'programming',
    'learnprogramming', 'SideProject', 'startups', 'Entrepreneur',
    'marketing', 'digital_marketing', 'SEO', 'SaaS', 'IndieHackers',
    'ProductHunt', 'selfhosted', 'node', 'typescript', 'tailwindcss',
  ];
  const subs = [];
  for (const name of subNames) {
    const sub = await prisma.subreddit.upsert({
      where: { name },
      update: {},
      create: { name, subscribers: Math.floor(Math.random() * 500000) + 10000, postType: 'any', accessibility: 'public' },
    });
    subs.push(sub);
  }
  console.log(`${subs.length} subreddits créés`);

  // ─── Campagnes ───
  const now = new Date();
  const hour = 3600000;
  const day = 86400000;

  const campaigns = [];
  const campaignData = [
    { name: 'Lancement produit SaaS', description: 'Promotion du lancement de notre outil de gestion de projet', status: 'completed', title: 'We just launched our project management tool - free for indie devs!', content: 'Hey everyone! After 6 months of development, we just launched ProjectFlow. It is a simple and fast project management tool designed for small teams and indie developers. We would love to get your feedback!', keywords: 'saas, project management, productivity', accountIdx: 0, createdAt: new Date(now.getTime() - 3 * day) },
    { name: 'Article blog SEO', description: 'Partage de notre article sur les meilleures pratiques SEO 2027', status: 'completed_with_errors', title: '10 SEO mistakes that are killing your traffic in 2027', content: 'I compiled a list of the most common SEO mistakes I see on websites. After auditing over 200 sites this year, these patterns keep coming up. Here are my findings and how to fix them.', keywords: 'seo, marketing, blogging', accountIdx: 1, createdAt: new Date(now.getTime() - 2 * day) },
    { name: 'Feedback nouvelle feature', description: 'Demander du feedback sur notre nouvelle fonctionnalité de collaboration', status: 'failed', title: 'Looking for feedback on our real-time collaboration feature', content: 'We just shipped real-time collaboration in our tool and want honest feedback from developers who work in teams.', keywords: 'collaboration, development tools', accountIdx: 0, createdAt: new Date(now.getTime() - day) },
    { name: 'Tutorial React hooks', description: 'Partage de notre tutorial sur les hooks React avancés', status: 'draft', title: 'Advanced React hooks patterns you should know in 2027', content: 'I wrote a comprehensive guide on advanced React hooks patterns that go beyond the basics. Covering useReducer patterns, custom hooks composition, and performance optimization.', keywords: 'react, javascript, frontend', accountIdx: 0, createdAt: new Date(now.getTime() - 2 * hour) },
    { name: 'Promo Black Friday', description: 'Campagne promotionnelle pour le Black Friday', status: 'scheduled', title: 'Black Friday: 50% off our developer tools suite', content: '', url: 'https://example.com/blackfriday', keywords: 'deals, blackfriday, tools', accountIdx: 1, scheduledAt: new Date(now.getTime() + 2 * day), createdAt: new Date(now.getTime() - 5 * hour) },
  ];

  for (const c of campaignData) {
    const campaign = await prisma.campaign.create({
      data: {
        name: c.name,
        description: c.description,
        status: c.status,
        title: c.title,
        content: c.content,
        url: c.url || '',
        keywords: c.keywords,
        targetCount: 5,
        mode: c.scheduledAt ? 'automatic' : 'manual',
        scheduledAt: c.scheduledAt || null,
        accountId: accounts[c.accountIdx].id,
        userId: user.id,
        createdAt: c.createdAt,
      },
    });
    campaigns.push(campaign);
  }
  console.log(`${campaigns.length} campagnes créées`);

  // ─── CampaignSubreddits ───
  const campaignSubs = [
    { cIdx: 0, subIdxs: [0, 1, 2, 7, 13] },
    { cIdx: 1, subIdxs: [9, 10, 11, 7, 8] },
    { cIdx: 2, subIdxs: [0, 1, 4, 5] },
    { cIdx: 3, subIdxs: [1, 2, 3, 4, 17] },
    { cIdx: 4, subIdxs: [7, 8, 9, 13, 14] },
  ];
  for (const cs of campaignSubs) {
    for (const si of cs.subIdxs) {
      await prisma.campaignSubreddit.create({
        data: { campaignId: campaigns[cs.cIdx].id, subredditId: subs[si].id, selected: true, validated: cs.cIdx < 3 },
      });
    }
  }
  console.log('Liens campagne-subreddit créés');

  // ─── Posts ───
  for (const c of campaigns) {
    await prisma.post.create({
      data: { name: c.name, title: c.title, content: c.content, url: c.url || '', type: c.url ? 'link' : 'text', userId: user.id, campaignId: c.id, isDraft: c.status === 'draft' },
    });
  }
  console.log('Posts créés');

  // ─── Publications (campagne 1 : completed) ───
  const c1Subs = [subs[0], subs[1], subs[2], subs[7], subs[13]];
  for (let i = 0; i < c1Subs.length; i++) {
    const post = await prisma.post.findFirst({ where: { campaignId: campaigns[0].id } });
    await prisma.publication.create({
      data: {
        campaignId: campaigns[0].id,
        postId: post.id,
        subredditId: c1Subs[i].id,
        accountId: accounts[0].id,
        status: 'published',
        publishedUrl: `https://www.reddit.com/r/${c1Subs[i].name}/comments/abc${i}/`,
        operationId: `pub-c1-${c1Subs[i].name}-${Date.now()}`,
        executedAt: new Date(now.getTime() - 3 * day + i * 65000),
      },
    });
  }

  // ─── Publications (campagne 2 : completed_with_errors) ───
  const c2Subs = [subs[9], subs[10], subs[11], subs[7], subs[8]];
  const c2Statuses = ['published', 'published', 'failed', 'published', 'failed'];
  for (let i = 0; i < c2Subs.length; i++) {
    const post = await prisma.post.findFirst({ where: { campaignId: campaigns[1].id } });
    await prisma.publication.create({
      data: {
        campaignId: campaigns[1].id,
        postId: post.id,
        subredditId: c2Subs[i].id,
        accountId: accounts[1].id,
        status: c2Statuses[i],
        publishedUrl: c2Statuses[i] === 'published' ? `https://www.reddit.com/r/${c2Subs[i].name}/comments/def${i}/` : '',
        error: c2Statuses[i] === 'failed' ? 'Publication échouée — vérifiez les règles du subreddit' : '',
        operationId: `pub-c2-${c2Subs[i].name}-${Date.now()}`,
        executedAt: new Date(now.getTime() - 2 * day + i * 65000),
      },
    });
  }

  console.log('Publications créées');

  // ─── Reports ───
  await prisma.report.create({
    data: {
      campaignId: campaigns[0].id,
      totalSearched: 15,
      totalSelected: 5,
      totalSucceeded: 5,
      totalFailed: 0,
      totalSkipped: 0,
      duration: 325,
      createdAt: new Date(now.getTime() - 3 * day + 400000),
    },
  });
  await prisma.report.create({
    data: {
      campaignId: campaigns[1].id,
      totalSearched: 12,
      totalSelected: 5,
      totalSucceeded: 3,
      totalFailed: 2,
      totalSkipped: 0,
      duration: 290,
      createdAt: new Date(now.getTime() - 2 * day + 400000),
    },
  });
  await prisma.report.create({
    data: {
      campaignId: campaigns[2].id,
      totalSearched: 0,
      totalSelected: 0,
      totalSucceeded: 0,
      totalFailed: 0,
      totalSkipped: 0,
      error: 'Error: Chrome introuvable. Configurez le chemin dans Paramètres avancés.',
      createdAt: new Date(now.getTime() - day + 100000),
    },
  });
  console.log('Rapports créés');

  // ─── Execution Logs ───
  const logs = [
    { campaignId: campaigns[0].id, level: 'info', event: 'campaign:start', message: 'Campagne "Lancement produit SaaS" démarrée', createdAt: new Date(now.getTime() - 3 * day) },
    { campaignId: campaigns[0].id, level: 'info', event: 'publication:success', message: 'Publié sur r/webdev', createdAt: new Date(now.getTime() - 3 * day + 65000) },
    { campaignId: campaigns[0].id, level: 'info', event: 'publication:success', message: 'Publié sur r/javascript', createdAt: new Date(now.getTime() - 3 * day + 130000) },
    { campaignId: campaigns[0].id, level: 'info', event: 'publication:success', message: 'Publié sur r/reactjs', createdAt: new Date(now.getTime() - 3 * day + 195000) },
    { campaignId: campaigns[0].id, level: 'info', event: 'publication:success', message: 'Publié sur r/startups', createdAt: new Date(now.getTime() - 3 * day + 260000) },
    { campaignId: campaigns[0].id, level: 'info', event: 'publication:success', message: 'Publié sur r/IndieHackers', createdAt: new Date(now.getTime() - 3 * day + 325000) },
    { campaignId: campaigns[0].id, level: 'info', event: 'campaign:complete', message: 'Campagne terminée — 5/5 publiés', createdAt: new Date(now.getTime() - 3 * day + 350000) },

    { campaignId: campaigns[1].id, level: 'info', event: 'campaign:start', message: 'Campagne "Article blog SEO" démarrée', createdAt: new Date(now.getTime() - 2 * day) },
    { campaignId: campaigns[1].id, level: 'info', event: 'publication:success', message: 'Publié sur r/marketing', createdAt: new Date(now.getTime() - 2 * day + 65000) },
    { campaignId: campaigns[1].id, level: 'info', event: 'publication:success', message: 'Publié sur r/digital_marketing', createdAt: new Date(now.getTime() - 2 * day + 130000) },
    { campaignId: campaigns[1].id, level: 'error', event: 'publication:failed', message: 'Échec sur r/SEO: Publication échouée — vérifiez les règles du subreddit', createdAt: new Date(now.getTime() - 2 * day + 195000) },
    { campaignId: campaigns[1].id, level: 'info', event: 'publication:success', message: 'Publié sur r/startups', createdAt: new Date(now.getTime() - 2 * day + 260000) },
    { campaignId: campaigns[1].id, level: 'error', event: 'publication:failed', message: 'Échec sur r/Entrepreneur: Bouton Publier désactivé (flair obligatoire)', createdAt: new Date(now.getTime() - 2 * day + 325000) },
    { campaignId: campaigns[1].id, level: 'info', event: 'campaign:complete', message: 'Campagne terminée avec erreurs — 3/5 publiés, 2 échoués', createdAt: new Date(now.getTime() - 2 * day + 350000) },

    { campaignId: campaigns[2].id, level: 'info', event: 'campaign:start', message: 'Campagne "Feedback nouvelle feature" démarrée', createdAt: new Date(now.getTime() - day) },
    { campaignId: campaigns[2].id, level: 'error', event: 'campaign:error', message: 'Erreur campagne: Error: Chrome introuvable. Configurez le chemin dans Paramètres avancés.', createdAt: new Date(now.getTime() - day + 5000) },

    { campaignId: null, level: 'info', event: 'publish:success', message: 'Publié sur r/test: https://www.reddit.com/r/test/comments/xyz123/', createdAt: new Date(now.getTime() - 4 * hour) },
    { campaignId: null, level: 'info', event: 'publish:success', message: 'Publié sur r/SideProject: https://www.reddit.com/r/SideProject/comments/abc456/', createdAt: new Date(now.getTime() - 2 * hour) },
  ];

  for (const log of logs) {
    await prisma.executionLog.create({
      data: { ...log, userId: user.id },
    });
  }
  console.log(`${logs.length} logs d'exécution créés`);

  // ─── Settings ───
  const settings = [
    { key: 'chrome.path', value: '/usr/bin/google-chrome' },
    { key: 'chrome.headless', value: 'false' },
    { key: 'chrome.debugPort', value: '' },
    { key: 'automation.delayMin', value: '3000' },
    { key: 'automation.delayMax', value: '8000' },
  ];
  for (const s of settings) {
    await prisma.setting.upsert({ where: { key: s.key }, update: { value: s.value }, create: s });
  }
  console.log('Paramètres configurés');

  console.log('\n✅ Données de démo insérées avec succès !');
  console.log(`   ${accounts.length} comptes Reddit`);
  console.log(`   ${subs.length} subreddits`);
  console.log(`   ${campaigns.length} campagnes`);
  console.log(`   ${logs.length} logs d'exécution`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());

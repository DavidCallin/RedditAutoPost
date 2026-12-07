import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getActiveBrowsers, closeAllBrowsers } from '@/lib/automation/browser-registry';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  return NextResponse.json(getActiveBrowsers());
}

export async function DELETE() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const count = await closeAllBrowsers();
  return NextResponse.json({ message: `${count} navigateur(s) fermé(s)` });
}

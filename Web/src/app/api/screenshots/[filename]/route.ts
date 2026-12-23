import { NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import { SCREENSHOTS_DIR } from '@/lib/paths';


export async function GET(_req: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;

  if (!filename || filename.includes('..') || filename.includes('/')) {
    return NextResponse.json({ error: 'Invalide' }, { status: 400 });
  }

  const filepath = path.join(SCREENSHOTS_DIR, filename);

  if (!fs.existsSync(filepath)) {
    return NextResponse.json({ error: 'Screenshot introuvable' }, { status: 404 });
  }

  const buffer = fs.readFileSync(filepath);
  return new NextResponse(buffer, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}

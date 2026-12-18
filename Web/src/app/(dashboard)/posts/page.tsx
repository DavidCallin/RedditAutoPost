import { getPosts } from '@/lib/actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plus } from 'lucide-react';
import Link from 'next/link';

export default async function PostsPage() {
  const posts = await getPosts();

  return (
    <div className="space-y-6 w-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Publications</h2>
          <p className="text-muted-foreground">{posts.length} post{posts.length !== 1 ? 's' : ''}</p>
        </div>
        <Button asChild>
          <Link href="/publish"><Plus className="h-4 w-4 mr-2" />Nouveau post</Link>
        </Button>
      </div>

      {posts.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Aucun post. Créez votre premier post.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {posts.map((p) => (
            <Card key={p.id}>
              <CardContent className="flex items-center justify-between py-4">
                <div>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-sm text-muted-foreground truncate max-w-md">{p.title || 'Sans titre'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={p.type === 'link' ? 'outline' : 'secondary'}>{p.type}</Badge>
                  {p.nsfw && <Badge variant="destructive">NSFW</Badge>}
                  {p.isDraft && <Badge variant="warning">Brouillon</Badge>}
                  {p.isTemplate && <Badge variant="default">Modèle</Badge>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

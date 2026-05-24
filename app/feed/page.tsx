'use client';

// ── Imports ───────────────────────────────────────────────────────────────────
import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  collection, getDocs,
  doc, setDoc, deleteDoc, updateDoc, increment,
  serverTimestamp,
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, db } from '../../lib/firebase';
import Card from '../../components/Card';
import { BookOpen, Clock, Heart, SlidersHorizontal } from 'lucide-react';
import { tagColor, TAGS } from '../../lib/tags';

// ── Tipos ─────────────────────────────────────────────────────────────────────
interface BlogPost {
  id: string;
  title: string;
  body: string;
  tags: string[];
  authorName: string;
  favoriteCount: number;
  createdAt: { seconds: number } | null;
  // imageUrl opcional: si existe se muestra la foto, si no se usa el gradiente
  imageUrl?: string | null;
}

type SortBy = 'newest' | 'favorites';

// ── Gradientes por etiqueta (fallback cuando no hay imagen) ───────────────────
const TAG_GRADIENTS: Record<string, string> = {
  'Tecnología': 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'Estilo de Vida': 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'Música': 'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)',
  'Fotografía': 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'Viajes': 'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'Gastronomía': 'linear-gradient(135deg, #f7971e 0%, #ffd200 100%)',
  'Literatura': 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'Videojuegos': 'linear-gradient(135deg, #eb3349 0%, #f45c43 100%)',
};

const getGradient = (tags: string[]) =>
  TAG_GRADIENTS[tags[0]] ?? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';

export default function FeedPage() {
  const router = useRouter();

  // ── Estado ────────────────────────────────────────────────────────────────
  const [blogs, setBlogs] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortBy>('newest');

  // ── Efectos ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return unsubscribe;
  }, []);

  useEffect(() => {
    const fetchBlogs = async () => {
      try {
        const snapshot = await getDocs(collection(db, 'blogs'));
        setBlogs(snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: data.title ?? '',
            body: data.body ?? '',
            tags: data.tags ?? [],
            authorName: data.authorName ?? '',
            favoriteCount: data.favoriteCount ?? 0,
            createdAt: data.createdAt ?? null,
            // imageUrl puede no existir en posts antiguos
            imageUrl: data.imageUrl ?? null,
          };
        }));
      } catch (err) {
        console.error(err);
        setError('No se pudieron cargar los blogs.');
      } finally {
        setLoading(false);
      }
    };
    fetchBlogs();
  }, []);

  useEffect(() => {
    if (!user) { setFavorites(new Set()); return; }
    getDocs(collection(db, 'users', user.uid, 'favorites')).then((snap) => {
      setFavorites(new Set(snap.docs.map((d) => d.id)));
    });
  }, [user]);

  // ── Toggle de favoritos ───────────────────────────────────────────────────
  const toggleFavorite = async (blogId: string) => {
    if (!user) return;
    const isFaved = favorites.has(blogId);
    const favRef = doc(db, 'users', user.uid, 'favorites', blogId);
    const blogRef = doc(db, 'blogs', blogId);

    // Actualización optimista
    if (isFaved) {
      setFavorites((prev) => { const s = new Set(prev); s.delete(blogId); return s; });
      setBlogs((prev) => prev.map((b) => b.id === blogId ? { ...b, favoriteCount: Math.max(0, b.favoriteCount - 1) } : b));
    } else {
      setFavorites((prev) => new Set(prev).add(blogId));
      setBlogs((prev) => prev.map((b) => b.id === blogId ? { ...b, favoriteCount: b.favoriteCount + 1 } : b));
    }

    try {
      if (isFaved) {
        await deleteDoc(favRef);
        await updateDoc(blogRef, { favoriteCount: increment(-1) });
      } else {
        await setDoc(favRef, { blogId, addedAt: serverTimestamp() });
        await updateDoc(blogRef, { favoriteCount: increment(1) });
      }
    } catch (err) {
      console.error(err);
      // Revertir si falla
      if (isFaved) {
        setFavorites((prev) => new Set(prev).add(blogId));
        setBlogs((prev) => prev.map((b) => b.id === blogId ? { ...b, favoriteCount: b.favoriteCount + 1 } : b));
      } else {
        setFavorites((prev) => { const s = new Set(prev); s.delete(blogId); return s; });
        setBlogs((prev) => prev.map((b) => b.id === blogId ? { ...b, favoriteCount: Math.max(0, b.favoriteCount - 1) } : b));
      }
    }
  };

  const formatDate = (ts: { seconds: number } | null) => {
    if (!ts) return '';
    return new Date(ts.seconds * 1000).toLocaleDateString('es-MX', {
      year: 'numeric', month: 'long', day: 'numeric',
    });
  };

  // ── Lista filtrada y ordenada ─────────────────────────────────────────────
  const displayed = useMemo(() => {
    let list = selectedTag
      ? blogs.filter((b) => b.tags.includes(selectedTag))
      : blogs;
    if (sortBy === 'newest') {
      list = [...list].sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
    } else {
      list = [...list].sort((a, b) => b.favoriteCount - a.favoriteCount);
    }
    return list;
  }, [blogs, selectedTag, sortBy]);

  return (
    <main className="min-h-screen bg-[var(--background)] py-12 px-4">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-[var(--foreground)] mb-2">Feed</h1>
          <p className="text-[var(--muted-foreground)]">Descubre historias escritas por nuestra comunidad.</p>
        </div>

        {/* ── Filtros ─────────────────────────────────────────────────────── */}
        <div className="mb-8 space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setSelectedTag(null)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                selectedTag === null
                  ? 'bg-[var(--primary)] text-white'
                  : 'bg-[var(--muted)] text-[var(--muted-foreground)] hover:bg-[var(--border)]'
              }`}
            >
              Todos
            </button>
            {TAGS.map((tag) => (
              <button
                key={tag}
                onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  selectedTag === tag
                    ? tagColor(tag) + ' ring-2 ring-offset-1 ring-current'
                    : tagColor(tag) + ' opacity-70 hover:opacity-100'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <SlidersHorizontal size={15} className="text-[var(--muted-foreground)]" />
            <span className="text-sm text-[var(--muted-foreground)]">Ordenar:</span>
            <button
              onClick={() => setSortBy('newest')}
              className={`px-3 py-1 rounded-full text-sm transition-colors ${
                sortBy === 'newest'
                  ? 'bg-[var(--foreground)] text-white'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]'
              }`}
            >
              Más nuevos
            </button>
            <button
              onClick={() => setSortBy('favorites')}
              className={`px-3 py-1 rounded-full text-sm transition-colors ${
                sortBy === 'favorites'
                  ? 'bg-[var(--foreground)] text-white'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]'
              }`}
            >
              Más favoritos
            </button>
          </div>
        </div>

        {loading && (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-[var(--primary)] border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {error && <p className="text-center text-red-500 py-10">{error}</p>}

        {!loading && !error && displayed.length === 0 && (
          <div className="text-center py-20">
            <BookOpen size={48} className="mx-auto mb-4 text-[var(--muted-foreground)]" />
            <p className="text-lg text-[var(--muted-foreground)]">
              {selectedTag ? `No hay blogs sobre "${selectedTag}" aún.` : 'Aún no hay blogs publicados.'}
            </p>
            {!selectedTag && (
              <p className="text-sm text-[var(--muted-foreground)] mt-1">
                ¡Sé el primero en{' '}
                <span
                  className="text-[var(--primary)] underline cursor-pointer"
                  onClick={() => router.push('/publicar')}
                >publicar uno</span>!
              </p>
            )}
          </div>
        )}

        {/* ── Grid de cards ───────────────────────────────────────────────── */}
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {displayed.map((post) => {
            const faved = favorites.has(post.id);
            return (
              <Card
                key={post.id}
                hover
                className="relative h-full flex flex-col cursor-pointer overflow-hidden"
                onClick={() => router.push(`/feed/${post.id}`)}
              >
                {/* ── Portada: imagen de Cloudinary o gradiente de fallback ── */}
                <div className="h-40 w-full relative overflow-hidden">
                  {post.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={post.imageUrl}
                      alt={post.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className="w-full h-full"
                      style={{ background: getGradient(post.tags) }}
                    />
                  )}
                </div>

                {/* ── Contenido ── */}
                <div className="p-5 flex flex-col gap-3 flex-1">
                  <h2 className="text-lg font-bold text-[var(--foreground)] hover:text-[var(--primary)] transition-colors line-clamp-2 pr-8">
                    {post.title}
                  </h2>
                  <p className="text-sm text-[var(--muted-foreground)] line-clamp-3 flex-1">
                    {post.body.slice(0, 200)}{post.body.length > 200 ? '…' : ''}
                  </p>
                  {post.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {post.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${tagColor(tag)}`}>
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)] pt-1 border-t border-[var(--border)]">
                    <Clock size={12} />
                    <span>{formatDate(post.createdAt)}</span>
                    <span className="ml-auto font-medium">{post.authorName}</span>
                  </div>
                </div>

                {/* Botón de favorito */}
                <button
                  onClick={(e) => { e.stopPropagation(); toggleFavorite(post.id); }}
                  title={user ? (faved ? 'Quitar de favoritos' : 'Agregar a favoritos') : 'Inicia sesión para guardar'}
                  className={`absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium transition-colors ${
                    faved
                      ? 'text-red-500 bg-red-50'
                      : 'text-white bg-black/30 hover:bg-red-50 hover:text-red-500'
                  }`}
                >
                  <Heart size={13} fill={faved ? 'currentColor' : 'none'} />
                  {post.favoriteCount > 0 && (
                    <span>{post.favoriteCount}</span>
                  )}
                </button>
              </Card>
            );
          })}
        </div>
      </div>
    </main>
  );
}

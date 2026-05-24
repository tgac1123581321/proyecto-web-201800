'use client';

// ── Imports ───────────────────────────────────────────────────────────────────
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  doc, getDoc, setDoc, deleteDoc, collection, getDocs, addDoc,
  updateDoc, arrayUnion, arrayRemove, orderBy, query, serverTimestamp, increment,
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, db } from '../../../lib/firebase';
import { tagColor } from '../../../lib/tags';
import ConfirmModal from '../../../components/ConfirmModal';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft, Clock, MessageCircle, Send,
  Trash2, EyeOff, Eye, ThumbsUp, ThumbsDown, Heart,
} from 'lucide-react';

// ── Tipos ─────────────────────────────────────────────────────────────────────
interface BlogPost {
  title: string;
  body: string;
  tags: string[];
  authorId: string;
  authorName: string;
  favoriteCount: number;
  createdAt: { seconds: number } | null;
  // imageUrl opcional: imagen de portada subida a Cloudinary
  imageUrl?: string | null;
}

interface Comment {
  id: string;
  content: string;
  authorId: string;
  authorName: string;
  hidden: boolean;
  likedBy: string[];
  dislikedBy: string[];
  createdAt: { seconds: number } | null;
}

interface ConfirmState {
  message: string;
  onConfirm: () => void;
}

// ── Gradientes por etiqueta (fallback cuando no hay imagen de portada) ────────
// Cada etiqueta tiene un gradiente único; se usa cuando imageUrl es null.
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

// Devuelve el gradiente de la primera etiqueta del blog.
// Si la etiqueta no tiene gradiente definido, usa el morado por defecto.
const getGradient = (tags: string[]) =>
  TAG_GRADIENTS[tags[0]] ?? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';

export default function BlogDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  // ── Estado ────────────────────────────────────────────────────────────────
  const [post, setPost] = useState<BlogPost | null>(null);
  const [favoriteCount, setFavoriteCount] = useState(0);
  const [comments, setComments] = useState<Comment[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [loadingPost, setLoadingPost] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingBlog, setDeletingBlog] = useState(false);
  const [actionError, setActionError] = useState('');
  const [commentError, setCommentError] = useState('');
  const [pageError, setPageError] = useState('');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  // ── Efectos ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) { setIsFavorite(false); return; }
    getDoc(doc(db, 'users', user.uid, 'favorites', id)).then((snap) => {
      setIsFavorite(snap.exists());
    });
  }, [user, id]);

  useEffect(() => {
    const fetchPost = async () => {
      try {
        const snap = await getDoc(doc(db, 'blogs', id));
        if (!snap.exists()) { setPageError('Blog no encontrado.'); return; }
        const data = snap.data() as BlogPost;
        setPost(data);
        setFavoriteCount(data.favoriteCount ?? 0);
      } catch (err) {
        console.error(err);
        setPageError('Error al cargar el blog.');
      } finally {
        setLoadingPost(false);
      }
    };

    const fetchComments = async () => {
      try {
        const q = query(collection(db, 'blogs', id, 'comments'), orderBy('createdAt', 'asc'));
        const snap = await getDocs(q);
        setComments(snap.docs.map((d) => {
          const { likedBy = [], dislikedBy = [], hidden = false, ...rest } = d.data() as Omit<Comment, 'id'>;
          return { id: d.id, likedBy, dislikedBy, hidden, ...rest };
        }));
      } catch (err) {
        console.error(err);
      }
    };

    fetchPost();
    fetchComments();
  }, [id]);

  // ── Verificaciones de autoría ─────────────────────────────────────────────
  const isAuthor = !!(user && post && user.uid === post.authorId);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleToggleFavorite = async () => {
    if (!user) return;
    const favRef = doc(db, 'users', user.uid, 'favorites', id);
    const blogRef = doc(db, 'blogs', id);
    try {
      if (isFavorite) {
        await deleteDoc(favRef);
        await updateDoc(blogRef, { favoriteCount: increment(-1) });
        setIsFavorite(false);
        setFavoriteCount((n) => Math.max(0, n - 1));
      } else {
        await setDoc(favRef, { blogId: id, addedAt: serverTimestamp() });
        await updateDoc(blogRef, { favoriteCount: increment(1) });
        setIsFavorite(true);
        setFavoriteCount((n) => n + 1);
      }
    } catch (err) {
      console.error(err);
      setActionError('No se pudo actualizar favoritos.');
    }
  };

  const handleDeleteBlog = () => {
    setConfirm({
      message: '¿Eliminar este blog? Esta acción no se puede deshacer.',
      onConfirm: async () => {
        setDeletingBlog(true);
        try {
          await deleteDoc(doc(db, 'blogs', id));
          router.push('/feed');
        } catch (err) {
          console.error(err);
          setActionError('No se pudo eliminar el blog. Verifica los permisos de Firestore.');
          setDeletingBlog(false);
        }
      },
    });
  };

  const handleDeleteComment = (commentId: string) => {
    setConfirm({
      message: '¿Eliminar este comentario?',
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'blogs', id, 'comments', commentId));
          setComments((prev) => prev.filter((c) => c.id !== commentId));
        } catch (err) {
          console.error(err);
          setActionError('No se pudo eliminar el comentario. Verifica los permisos de Firestore.');
        }
      },
    });
  };

  const handleToggleHidden = async (comment: Comment) => {
    try {
      await updateDoc(doc(db, 'blogs', id, 'comments', comment.id), { hidden: !comment.hidden });
      setComments((prev) =>
        prev.map((c) => (c.id === comment.id ? { ...c, hidden: !c.hidden } : c))
      );
    } catch (err) {
      console.error(err);
      setActionError('No se pudo ocultar el comentario. Verifica los permisos de Firestore.');
    }
  };

  const handleVote = async (comment: Comment, vote: 'like' | 'dislike') => {
    if (!user) return;
    const uid = user.uid;
    const hasLiked = comment.likedBy.includes(uid);
    const hasDisliked = comment.dislikedBy.includes(uid);
    const commentRef = doc(db, 'blogs', id, 'comments', comment.id);

    let updates: Record<string, unknown>;
    if (vote === 'like') {
      updates = hasLiked
        ? { likedBy: arrayRemove(uid) }
        : { likedBy: arrayUnion(uid), dislikedBy: arrayRemove(uid) };
    } else {
      updates = hasDisliked
        ? { dislikedBy: arrayRemove(uid) }
        : { dislikedBy: arrayUnion(uid), likedBy: arrayRemove(uid) };
    }

    try {
      await updateDoc(commentRef, updates);
      setComments((prev) =>
        prev.map((c) => {
          if (c.id !== comment.id) return c;
          if (vote === 'like') {
            return {
              ...c,
              likedBy: hasLiked ? c.likedBy.filter((x) => x !== uid) : [...c.likedBy.filter((x) => x !== uid), uid],
              dislikedBy: c.dislikedBy.filter((x) => x !== uid),
            };
          } else {
            return {
              ...c,
              dislikedBy: hasDisliked ? c.dislikedBy.filter((x) => x !== uid) : [...c.dislikedBy.filter((x) => x !== uid), uid],
              likedBy: c.likedBy.filter((x) => x !== uid),
            };
          }
        })
      );
    } catch (err) {
      console.error(err);
      setActionError('No se pudo registrar el voto. Verifica los permisos de Firestore.');
    }
  };

  const handleComment = async () => {
    if (!newComment.trim()) return;
    setSubmitting(true);
    setCommentError('');
    try {
      const data = {
        content: newComment.trim(),
        authorId: user!.uid,
        authorName: user!.displayName || user!.email || 'Anónimo',
        hidden: false,
        likedBy: [] as string[],
        dislikedBy: [] as string[],
        createdAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'blogs', id, 'comments'), data);
      setComments((prev) => [...prev, { id: ref.id, ...data, createdAt: null }]);
      setNewComment('');
    } catch (err) {
      console.error(err);
      setCommentError('No se pudo publicar el comentario.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (ts: { seconds: number } | null) => {
    if (!ts) return 'Justo ahora';
    return new Date(ts.seconds * 1000).toLocaleDateString('es-MX', {
      year: 'numeric', month: 'long', day: 'numeric',
    });
  };

  const netVotes = (c: Comment) => c.likedBy.length - c.dislikedBy.length;

  const visibleComments = comments
    .filter((c) => !c.hidden)
    .sort((a, b) => {
      const diff = netVotes(b) - netVotes(a);
      return diff !== 0 ? diff : (a.createdAt?.seconds ?? 0) - (b.createdAt?.seconds ?? 0);
    });
  const sortedComments = [...visibleComments, ...comments.filter((c) => c.hidden)];

  // ── Pantallas de carga y error ────────────────────────────────────────────
  if (loadingPost) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[var(--primary)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (pageError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <p className="text-red-500 text-lg">{pageError}</p>
        <Link href="/feed" className="text-[var(--primary)] underline">Volver al Feed</Link>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[var(--background)] py-12 px-4">
      {confirm && (
        <ConfirmModal
          message={confirm.message}
          onConfirm={() => { confirm.onConfirm(); setConfirm(null); }}
          onCancel={() => setConfirm(null)}
        />
      )}

      <div className="max-w-3xl mx-auto">
        <Link
          href="/feed"
          className="inline-flex items-center gap-2 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] mb-8 transition-colors"
        >
          <ArrowLeft size={16} />
          Volver al Feed
        </Link>

        {actionError && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm flex items-center justify-between">
            {actionError}
            <button onClick={() => setActionError('')} className="ml-4 text-red-400 hover:text-red-600">✕</button>
          </div>
        )}

        {/* ── Artículo principal ────────────────────────────────────────── */}
        <article className="bg-white rounded-2xl shadow-md border border-[var(--border)] overflow-hidden mb-8">

          {/* ── Imagen de portada o gradiente ── */}
          <div className="w-full h-56 sm:h-72 relative">
            {post!.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={post!.imageUrl}
                alt={post!.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full"
                style={{ background: getGradient(post!.tags) }}
              />
            )}
          </div>

          <div className="p-8">
            <div className="flex items-start justify-between gap-4 mb-4">
              <h1 className="text-3xl font-bold text-[var(--foreground)]">{post!.title}</h1>
              <div className="flex items-center gap-2 shrink-0">
                {user && (
                  <button
                    onClick={handleToggleFavorite}
                    title={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors ${
                      isFavorite
                        ? 'bg-red-50 border-red-200 text-red-500'
                        : 'border-[var(--border)] text-[var(--muted-foreground)] hover:bg-red-50 hover:border-red-200 hover:text-red-500'
                    }`}
                  >
                    <Heart size={15} fill={isFavorite ? 'currentColor' : 'none'} />
                    <span>{favoriteCount}</span>
                  </button>
                )}
                {isAuthor && (
                  <button
                    onClick={handleDeleteBlog}
                    disabled={deletingBlog}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-red-600 hover:bg-red-50 border border-red-200 text-sm transition-colors disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                    {deletingBlog ? 'Eliminando…' : 'Eliminar'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-sm text-[var(--muted-foreground)] mb-6 pb-6 border-b border-[var(--border)]">
              <span className="font-medium text-[var(--foreground)]">{post!.authorName}</span>
              <span className="flex items-center gap-1">
                <Clock size={14} />
                {formatDate(post!.createdAt)}
              </span>
              {post!.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {post!.tags.map((tag) => (
                    <span key={tag} className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${tagColor(tag)}`}>
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="prose-blog">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{post!.body}</ReactMarkdown>
            </div>
          </div>
        </article>

        {/* ── Sección de comentarios ─────────────────────────────────────── */}
        <section className="bg-white rounded-2xl shadow-md border border-[var(--border)] p-8">
          <h2 className="text-xl font-bold text-[var(--foreground)] mb-6 flex items-center gap-2">
            <MessageCircle size={20} />
            Comentarios ({comments.length})
          </h2>

          {comments.length === 0 && (
            <p className="text-[var(--muted-foreground)] text-sm mb-6">Sé el primero en comentar.</p>
          )}

          <div className="space-y-4 mb-8">
            {sortedComments.map((c) => {
              const userLiked = user ? c.likedBy.includes(user.uid) : false;
              const userDisliked = user ? c.dislikedBy.includes(user.uid) : false;
              return (
                <div
                  key={c.id}
                  className={`p-4 rounded-xl border ${
                    c.hidden ? 'bg-gray-50 border-gray-200 opacity-60' : 'bg-[var(--muted)] border-[var(--border)]'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`font-semibold text-sm ${c.hidden ? 'text-gray-500' : 'text-[var(--foreground)]'}`}>
                      {c.authorName}
                    </span>
                    <span className="text-xs text-[var(--muted-foreground)]">{formatDate(c.createdAt)}</span>
                    {c.hidden && (
                      <span className="ml-auto text-xs text-gray-400 italic">Oculto por el autor</span>
                    )}
                  </div>

                  <p className={`text-sm ${c.hidden ? 'text-gray-400' : 'text-[var(--foreground)]'}`}>
                    {c.content}
                  </p>

                  <div className="flex items-center gap-3 mt-3">
                    <button
                      onClick={() => handleVote(c, 'like')}
                      disabled={!user}
                      title={!user ? 'Inicia sesión para votar' : ''}
                      className={`inline-flex items-center gap-1 text-xs rounded-full px-2 py-1 transition-colors ${
                        userLiked ? 'bg-green-100 text-green-600' : 'text-[var(--muted-foreground)] hover:text-green-600 hover:bg-green-50'
                      } disabled:opacity-40 disabled:cursor-not-allowed`}
                    >
                      <ThumbsUp size={12} />
                      {c.likedBy.length}
                    </button>
                    <button
                      onClick={() => handleVote(c, 'dislike')}
                      disabled={!user}
                      title={!user ? 'Inicia sesión para votar' : ''}
                      className={`inline-flex items-center gap-1 text-xs rounded-full px-2 py-1 transition-colors ${
                        userDisliked ? 'bg-red-100 text-red-500' : 'text-[var(--muted-foreground)] hover:text-red-500 hover:bg-red-50'
                      } disabled:opacity-40 disabled:cursor-not-allowed`}
                    >
                      <ThumbsDown size={12} />
                      {c.dislikedBy.length}
                    </button>

                    <div className="ml-auto flex gap-3">
                      {isAuthor && (
                        <button
                          onClick={() => handleToggleHidden(c)}
                          className="inline-flex items-center gap-1 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
                        >
                          {c.hidden ? <Eye size={12} /> : <EyeOff size={12} />}
                          {c.hidden ? 'Mostrar' : 'Ocultar'}
                        </button>
                      )}
                      {user && user.uid === c.authorId && (
                        <button
                          onClick={() => handleDeleteComment(c.id)}
                          className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-600 transition-colors"
                        >
                          <Trash2 size={12} />
                          Eliminar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {user ? (
            <div className="flex flex-col gap-3">
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Escribe un comentario..."
                rows={3}
                className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--muted)] text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
              {commentError && <p className="text-red-500 text-xs">{commentError}</p>}
              <button
                onClick={handleComment}
                disabled={submitting || !newComment.trim()}
                className="self-end inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--primary)] text-white text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                <Send size={14} />
                {submitting ? 'Publicando...' : 'Comentar'}
              </button>
            </div>
          ) : (
            <p className="text-sm text-[var(--muted-foreground)]">
              <Link href="/login" className="text-[var(--primary)] underline">Inicia sesión</Link> para votar y comentar.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

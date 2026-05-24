'use client';

// ── Imports ───────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useRouter } from 'next/navigation';
// addDoc agrega un nuevo documento a una colección en Firestore.
// serverTimestamp() genera la marca de tiempo del servidor (más confiable que Date.now()).
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
// User es el tipo de TypeScript que representa a un usuario de Firebase Auth.
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, db } from '../../lib/firebase';
import { PenLine, Code, Heart, Music, Camera, Plane, Utensils, Book, Gamepad2, ImagePlus, X } from 'lucide-react';

// ── Cloudinary config ─────────────────────────────────────────────────────────
const CLOUDINARY_CLOUD_NAME = 'dxexv31gd';
const CLOUDINARY_UPLOAD_PRESET = 'FOTOS-BLOG';

// ── Etiquetas disponibles ─────────────────────────────────────────────────────
// Cada etiqueta tiene nombre, ícono, colores inactivo y activo (cuando está seleccionada).
const PREDEFINED_TAGS = [
  { name: 'Tecnología', icon: Code, color: 'bg-blue-100 text-blue-600 border-blue-200', activeColor: 'bg-blue-500 text-white border-blue-500' },
  { name: 'Estilo de Vida', icon: Heart, color: 'bg-pink-100 text-pink-600 border-pink-200', activeColor: 'bg-pink-500 text-white border-pink-500' },
  { name: 'Música', icon: Music, color: 'bg-purple-100 text-purple-600 border-purple-200', activeColor: 'bg-purple-500 text-white border-purple-500' },
  { name: 'Fotografía', icon: Camera, color: 'bg-amber-100 text-amber-600 border-amber-200', activeColor: 'bg-amber-500 text-white border-amber-500' },
  { name: 'Viajes', icon: Plane, color: 'bg-cyan-100 text-cyan-600 border-cyan-200', activeColor: 'bg-cyan-500 text-white border-cyan-500' },
  { name: 'Gastronomía', icon: Utensils, color: 'bg-orange-100 text-orange-600 border-orange-200', activeColor: 'bg-orange-500 text-white border-orange-500' },
  { name: 'Literatura', icon: Book, color: 'bg-emerald-100 text-emerald-600 border-emerald-200', activeColor: 'bg-emerald-500 text-white border-emerald-500' },
  { name: 'Videojuegos', icon: Gamepad2, color: 'bg-red-100 text-red-600 border-red-200', activeColor: 'bg-red-500 text-white border-red-500' },
];

export default function PublicarPage() {
  const router = useRouter();

  // ── Estado de autenticación ───────────────────────────────────────────────
  // user guarda el objeto del usuario logueado (null si no hay sesión).
  const [user, setUser] = useState<User | null>(null);
  // authLoading evita renderizar el formulario antes de saber si hay sesión.
  const [authLoading, setAuthLoading] = useState(true);

  // ── Estado del formulario ─────────────────────────────────────────────────
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [customTagInput, setCustomTagInput] = useState('');

  // ── Estado de imagen ──────────────────────────────────────────────────────
  // imageFile: archivo seleccionado por el usuario antes de subir
  const [imageFile, setImageFile] = useState<File | null>(null);
  // imagePreview: URL local para mostrar la vista previa antes de subir
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  // imageUrl: URL de Cloudinary después de subir exitosamente
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  // imageUploading: controla el spinner mientras se sube la imagen
  const [imageUploading, setImageUploading] = useState(false);
  // ref para abrir el input file al hacer click en el botón
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Auth guard ────────────────────────────────────────────────────────────
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
      // Si no hay usuario autenticado, redirigir al login automáticamente.
      // router.replace no agrega la página actual al historial, así no puede volver con "atrás".
      if (!u) router.replace('/login');
    });
    return unsubscribe;
  }, [router]);

  // ── Handler: selección de imagen ──────────────────────────────────────────
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validar que sea una imagen y no pese más de 5MB
    if (!file.type.startsWith('image/')) {
      setError('Por favor selecciona un archivo de imagen válido.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('La imagen no debe pesar más de 5MB.');
      return;
    }

    setImageFile(file);
    setImageUrl(null); // resetear URL anterior si cambia la imagen
    // createObjectURL genera una URL temporal para mostrar la vista previa localmente
    setImagePreview(URL.createObjectURL(file));
    setError('');
  };

  // ── Handler: subir imagen a Cloudinary ───────────────────────────────────
  const uploadImageToCloudinary = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      { method: 'POST', body: formData }
    );

    if (!res.ok) throw new Error('Error al subir la imagen a Cloudinary');
    const data = await res.json();
    // secure_url es la URL HTTPS de la imagen ya subida en Cloudinary
    return data.secure_url as string;
  };

  // ── Handler: quitar imagen seleccionada ──────────────────────────────────
  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview(null);
    setImageUrl(null);
    // Resetear el input file para que pueda seleccionar el mismo archivo de nuevo
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ── Handlers de etiquetas ─────────────────────────────────────────────────
  // Agrega o quita una etiqueta del array según si ya estaba seleccionada.
  const toggleTag = (name: string) => {
    setTags((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]
    );
  };

  const addCustomTag = () => {
    const trimmed = customTagInput.trim();
    if (!trimmed || tags.includes(trimmed)) return;
    setTags((prev) => [...prev, trimmed]);
    setCustomTagInput('');
  };

  const removeCustomTag = (name: string) => {
    setTags((prev) => prev.filter((t) => t !== name));
  };

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    // e.preventDefault() evita que el formulario recargue la página al enviarlo.
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setError('El título y el cuerpo son obligatorios.');
      return;
    }
    setSubmitting(true);
    setError('');

    try {
      let finalImageUrl: string | null = imageUrl;

      // Si hay una imagen seleccionada pero aún no se subió, subirla ahora
      if (imageFile && !imageUrl) {
        setImageUploading(true);
        finalImageUrl = await uploadImageToCloudinary(imageFile);
        setImageUrl(finalImageUrl);
        setImageUploading(false);
      }

      // addDoc crea un nuevo documento en la colección 'blogs' con los datos del formulario.
      await addDoc(collection(db, 'blogs'), {
        title: title.trim(),
        body: body.trim(),
        tags,
        // imageUrl se guarda como string o null; BlogFeed lo usará para mostrar imagen o gradiente
        imageUrl: finalImageUrl ?? null,
        authorId: user!.uid,       // uid es el identificador único del usuario en Firebase
        authorName: user!.displayName || user!.email || 'Anónimo',
        createdAt: serverTimestamp(), // guarda la fecha exacta del servidor, no del cliente
      });

      router.push('/feed'); // Navegar al feed después de publicar exitosamente
    } catch (err) {
      console.error(err);
      setError('No se pudo publicar el blog. Intenta de nuevo.');
      setImageUploading(false);
      setSubmitting(false);
    }
  };

  // ── Pantallas de carga y guard ────────────────────────────────────────────
  // Mostrar spinner mientras se verifica la sesión
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[var(--primary)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // null en React significa "no renderizar nada"; el useEffect ya redirigió al login
  if (!user) return null;

  return (
    <main className="min-h-screen bg-[var(--background)] py-12 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="mb-8 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[var(--primary)] to-[var(--secondary)] flex items-center justify-center">
            <PenLine size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-[var(--foreground)]">Publicar Blog</h1>
            <p className="text-sm text-[var(--muted-foreground)]">Comparte tu historia con la comunidad.</p>
          </div>
        </div>

        {/* onSubmit llama a handleSubmit cuando el usuario presiona el botón de envío */}
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-md border border-[var(--border)] p-8 flex flex-col gap-6">

          {/* ── Título ── */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-[var(--foreground)]">Título</label>
            {/* onChange actualiza el estado 'title' cada vez que el usuario escribe */}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Dale un título a tu blog..."
              className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--muted)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              required
            />
          </div>

          {/* ── Imagen de portada ── */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-[var(--foreground)]">
              Imagen de portada
              <span className="ml-2 font-normal text-[var(--muted-foreground)]">(opcional)</span>
            </label>

            {/* Vista previa si hay imagen seleccionada */}
            {imagePreview ? (
              <div className="relative w-full h-48 rounded-xl overflow-hidden border border-[var(--border)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreview}
                  alt="Vista previa"
                  className="w-full h-full object-cover"
                />
                {/* Botón para quitar la imagen */}
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors"
                  aria-label="Quitar imagen"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              /* Zona de clic para seleccionar imagen */
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-36 rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--muted)] flex flex-col items-center justify-center gap-2 text-[var(--muted-foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors"
              >
                <ImagePlus size={28} />
                <span className="text-sm font-medium">Haz click para subir una imagen</span>
                <span className="text-xs">PNG, JPG, WEBP · Máx 5MB</span>
              </button>
            )}

            {/* Input file oculto — se activa con el ref */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageChange}
              className="hidden"
            />

            {/* Mensaje informativo si no hay imagen */}
            {!imagePreview && (
              <p className="text-xs text-[var(--muted-foreground)]">
                Si no subes imagen, se mostrará un gradiente según la etiqueta del blog.
              </p>
            )}
          </div>

          {/* ── Cuerpo ── */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-[var(--foreground)]">Cuerpo</label>
              <div className="flex rounded-lg border border-[var(--border)] overflow-hidden text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setPreviewMode(false)}
                  className={`px-3 py-1.5 transition-colors ${
                    !previewMode
                      ? 'bg-[var(--primary)] text-white'
                      : 'bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  Escribir
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode(true)}
                  className={`px-3 py-1.5 transition-colors ${
                    previewMode
                      ? 'bg-[var(--primary)] text-white'
                      : 'bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  Vista previa
                </button>
              </div>
            </div>
            {!previewMode ? (
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Escribe tu historia aquí... (Markdown soportado: **negrita**, *itálica*, ## títulos, - listas)"
                rows={12}
                className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--muted)] text-sm resize-y focus:outline-none focus:ring-2 focus:ring-[var(--primary)] font-mono"
                required
              />
            ) : (
              <div className="w-full min-h-[12rem] px-4 py-3 rounded-xl border border-[var(--border)] bg-white prose-blog overflow-auto">
                {body.trim() ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
                ) : (
                  <p className="text-[var(--muted-foreground)] text-sm italic">Nada que previsualizar todavía.</p>
                )}
              </div>
            )}
          </div>

          {/* ── Etiquetas ── */}
          <div className="flex flex-col gap-3">
            <label className="text-sm font-semibold text-[var(--foreground)]">
              Etiquetas
              <span className="ml-2 font-normal text-[var(--muted-foreground)]">
                ({tags.length} seleccionada{tags.length !== 1 ? 's' : ''})
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              {PREDEFINED_TAGS.map(({ name, icon: Icon, color, activeColor }) => {
                const selected = tags.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleTag(name)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-all ${
                      selected ? activeColor : color
                    }`}
                  >
                    <Icon size={14} />
                    {name}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={customTagInput}
                onChange={(e) => setCustomTagInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomTag(); } }}
                placeholder="Añadir etiqueta personalizada..."
                maxLength={30}
                className="flex-1 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--muted)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
              <button
                type="button"
                onClick={addCustomTag}
                disabled={!customTagInput.trim()}
                className="px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--muted)] text-sm font-medium text-[var(--foreground)] hover:bg-[var(--primary)] hover:text-white hover:border-[var(--primary)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Añadir
              </button>
            </div>
            {tags.filter((t) => !PREDEFINED_TAGS.some((p) => p.name === t)).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {tags
                  .filter((t) => !PREDEFINED_TAGS.some((p) => p.name === t))
                  .map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gray-200 bg-gray-100 text-gray-600 text-sm font-medium"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => removeCustomTag(tag)}
                        className="hover:text-gray-900 transition-colors leading-none"
                        aria-label={`Quitar etiqueta ${tag}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
              </div>
            )}
          </div>

          {/* El mensaje de error solo se muestra cuando la variable 'error' no está vacía */}
          {error && <p className="text-red-500 text-sm">{error}</p>}

          <button
            type="submit"
            // disabled bloquea el botón mientras se está publicando para evitar envíos dobles
            disabled={submitting || imageUploading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--secondary)] text-white font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {imageUploading ? 'Subiendo imagen...' : submitting ? 'Publicando...' : 'Publicar Blog'}
          </button>
        </form>
      </div>
    </main>
  );
}

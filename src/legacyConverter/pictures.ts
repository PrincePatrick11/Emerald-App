/**
 * The pictures of an old installation: every reference 0.1.x wrote — an
 * absolute path of any system, an `asset://` URL of one, a bare stored name, a
 * `data:` URL, or a backup's embedded copy — as a stored name of today, with
 * where its bytes come from. The old files are only read (`PictureIO`).
 */
import { storedImageName } from '../lib/schema';
import type { PictureResolver, PictureSource } from './types';

/** How the resolver reaches the old pictures; the app gives one through Rust, the check one over a folder. */
export interface PictureIO {
  /** Which of these stored names the old `images/` folder holds. */
  present(names: string[]): Promise<Set<string>>;
  /** A file of the old `images/` as a data URL, or `null`. */
  read(name: string): Promise<string | null>;
  /** A backup's pictures, keyed by the old reference exactly as written. */
  embedded: ReadonlyMap<string, string>;
  /** A picture brought down to an icon (≤ 128 px), as a data URL. */
  shrinkIcon(dataUrl: string): Promise<string>;
}

/** The extensions today's stores name pictures with (`src-tauri/src/images.rs`). */
const EXT_OF_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

const DATA_URL_RE = /^data:([a-z0-9.+/-]+)(;[^,]*)?,/i;

/** An emoji as 0.1.x kept icons: short and no path. */
export function isLegacyEmoji(value: string): boolean {
  return value.length > 0 && value.length <= 16 && !value.includes('/') && !value.includes('\\') && !value.startsWith('data:');
}

function bytesOfDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const head = DATA_URL_RE.exec(dataUrl);
  if (!head) return null;
  const mime = head[1].toLowerCase();
  const body = dataUrl.slice(head[0].length);
  try {
    if ((head[2] ?? '').toLowerCase().includes(';base64')) {
      const binary = atob(body.replace(/\s+/g, ''));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return { mime, bytes };
    }
    return { mime, bytes: new TextEncoder().encode(decodeURIComponent(body)) };
  } catch {
    return null;
  }
}

/** A data URL's stored name: the SHA-256 of its bytes and the extension of its type, as `save_image` names files. */
export async function dataUrlName(dataUrl: string): Promise<string | null> {
  const parsed = bytesOfDataUrl(dataUrl);
  const ext = parsed && EXT_OF_MIME[parsed.mime];
  if (!parsed || !ext) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', parsed.bytes as Uint8Array<ArrayBuffer>));
  return `${Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')}.${ext}`;
}

/**
 * A data URL as Rust reads one (`images::decode_data_url`): plain base64 with
 * no line breaks. Old content also holds URL-encoded ones (`data:image/svg+xml,…`)
 * and wrapped base64; those are written anew from the same bytes, so the
 * stored name and the file agree. `null` when it cannot be read.
 */
export function canonicalDataUrl(dataUrl: string): string | null {
  const parsed = bytesOfDataUrl(dataUrl);
  if (!parsed) return null;
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < parsed.bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...parsed.bytes.subarray(i, i + CHUNK));
  }
  return `data:${parsed.mime};base64,${btoa(binary)}`;
}

const ASSET_PREFIXES = [/^asset:\/\/localhost\//i, /^https?:\/\/asset\.localhost\//i, /^file:\/\/\/?/i];

/**
 * The path a reference names: `asset://` and `http://asset.localhost/` URLs
 * (what `convertFileSrc` makes of a path) unwrapped and decoded; a plain path
 * or name as it is. `null` for a foreign URL — that is no picture of the
 * installation.
 */
function pathOf(ref: string): string | null {
  for (const prefix of ASSET_PREFIXES) {
    if (prefix.test(ref)) {
      const rest = ref.replace(prefix, '').split(/[?#]/)[0];
      try {
        return decodeURIComponent(rest);
      } catch {
        return rest;
      }
    }
  }
  if (/^(?:https?|blob|mailto):/i.test(ref)) return null;
  return ref;
}

export function createPictureResolver(io: PictureIO): PictureResolver {
  const images = new Map<string, PictureSource>();
  const icons = new Map<string, string>();
  const missing: string[] = [];
  const missingSeen = new Set<string>();
  const byRef = new Map<string, Promise<string | null>>();
  const iconByRef = new Map<string, Promise<string | null>>();

  // Presence is asked in batches: every name asked before the next turn of the
  // event loop goes into one `present` call.
  const presence = new Map<string, Promise<boolean>>();
  let pending: { name: string; resolve: (v: boolean) => void; reject: (e: unknown) => void }[] = [];
  const flush = () => {
    const batch = pending;
    pending = [];
    io.present(batch.map((p) => p.name)).then(
      (found) => batch.forEach((p) => p.resolve(found.has(p.name))),
      (err) => batch.forEach((p) => p.reject(err)),
    );
  };
  const isPresent = (name: string): Promise<boolean> => {
    let known = presence.get(name);
    if (!known) {
      known = new Promise<boolean>((resolve, reject) => {
        if (pending.length === 0) setTimeout(flush, 0);
        pending.push({ name, resolve, reject });
      });
      presence.set(name, known);
    }
    return known;
  };

  const noteMissing = (ref: string) => {
    if (missingSeen.has(ref)) return;
    missingSeen.add(ref);
    missing.push(ref);
  };

  const fromDataUrl = async (ref: string, dataUrl: string): Promise<string | null> => {
    const name = await dataUrlName(dataUrl);
    const canonical = name && canonicalDataUrl(dataUrl);
    if (!name || !canonical) {
      noteMissing(ref);
      return null;
    }
    if (!images.has(name)) images.set(name, { kind: 'dataUrl', dataUrl: canonical });
    return name;
  };

  // A backup keyed its pictures by the `src` exactly as written in the HTML —
  // `&amp;` and all. The stored name a key ends in finds the picture however
  // the reference was spelled.
  let embeddedByName: Map<string, string> | null = null;
  const embeddedOf = (ref: string): string | undefined => {
    const exact = io.embedded.get(ref);
    if (exact || io.embedded.size === 0) return exact;
    if (!embeddedByName) {
      embeddedByName = new Map();
      for (const [key, dataUrl] of io.embedded) {
        const path = pathOf(key);
        const name = path === null ? null : storedImageName(path.replace(/&amp;/g, '&'));
        if (name && !embeddedByName.has(name)) embeddedByName.set(name, dataUrl);
      }
    }
    const path = pathOf(ref);
    const name = path === null ? null : storedImageName(path);
    return name ? embeddedByName.get(name) : undefined;
  };

  const resolve = async (ref: string): Promise<string | null> => {
    const embedded = embeddedOf(ref);
    if (embedded) return fromDataUrl(ref, embedded);
    if (ref.startsWith('data:')) return fromDataUrl(ref, ref);
    const path = pathOf(ref);
    if (path === null) return null;
    const name = storedImageName(path);
    if (name && await isPresent(name)) {
      if (!images.has(name)) images.set(name, { kind: 'legacyFile', file: name });
      return name;
    }
    noteMissing(ref);
    return null;
  };

  /** The bytes of a reference as a data URL, for an icon. */
  const dataUrlOf = async (ref: string): Promise<string | null> => {
    const embedded = embeddedOf(ref);
    if (embedded) return embedded;
    if (ref.startsWith('data:')) return ref;
    const path = pathOf(ref);
    const name = path === null ? null : storedImageName(path);
    if (!name || !(await isPresent(name))) return null;
    return io.read(name);
  };

  const resolveIcon = async (ref: string): Promise<string | null> => {
    if (isLegacyEmoji(ref)) return ref;
    const source = await dataUrlOf(ref);
    if (!source) {
      noteMissing(ref);
      return null;
    }
    // A file that is there but will not decode (cut short, or a format the
    // WebView cannot read) is a lost icon, not a failed conversion.
    const small = await io.shrinkIcon(source).then(canonicalDataUrl, () => null);
    const name = small && await dataUrlName(small);
    if (!small || !name) {
      noteMissing(ref);
      return null;
    }
    if (!icons.has(name)) icons.set(name, small);
    return name;
  };

  return {
    picture(ref) {
      const key = (ref ?? '').trim();
      if (!key) return Promise.resolve(null);
      let known = byRef.get(key);
      if (!known) {
        known = resolve(key);
        byRef.set(key, known);
      }
      return known;
    },
    icon(ref) {
      const key = (ref ?? '').trim();
      if (!key) return Promise.resolve(null);
      let known = iconByRef.get(key);
      if (!known) {
        known = resolveIcon(key);
        iconByRef.set(key, known);
      }
      return known;
    },
    images,
    icons,
    missing,
  };
}

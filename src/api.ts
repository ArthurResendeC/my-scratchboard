import { getPreferenceValues } from "@raycast/api";

// The fields of the scratchpad's Note (my-scratchpad: src/shared/domain.ts) this extension reads.
export type Note = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  author: string;
  created_at: string;
  updated_at: string;
  /** The body's checkboxes, done of total; derived by the server on every read. */
  progress: { done: number; total: number };
  parent_id: string | null;
  subpages: number;
};

export type NoteInput = { title?: string; body?: string; tags?: string[] };

export class ScratchpadError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const DEFAULT_URL = "https://scratchpad.arthur-resende.com.br";

function baseUrl() {
  return (getPreferenceValues<Preferences>().url?.trim() || DEFAULT_URL).replace(/\/+$/, "");
}

// No X-Pad-Author: the person writes through Raycast, so the server records it as `human`.
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { token } = getPreferenceValues<Preferences>();
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  if (init.body) headers.set("content-type", "application/json");
  if (token?.trim()) headers.set("authorization", `Bearer ${token.trim()}`);

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, { ...init, headers });
  } catch (cause) {
    throw new ScratchpadError("unreachable", `Could not reach ${baseUrl()}: ${String(cause)}`, 0);
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
    throw new ScratchpadError(err?.error ?? "http", err?.message ?? `HTTP ${res.status}`, res.status);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const noteUrl = (id: string) => `${baseUrl()}/notes?note=${encodeURIComponent(id)}`;

export function listNotes(q: string, limit = 100) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (q.trim()) params.set("q", q.trim());
  return request<Note[]>(`/api/notes?${params}`);
}

export const getNote = (id: string) => request<Note>(`/api/notes/${encodeURIComponent(id)}`);

export const createNote = (input: NoteInput) =>
  request<Note>("/api/notes", { method: "POST", body: JSON.stringify(input) });

// If-Match with the version the person saw, so a change made meanwhile elsewhere answers 412.
export const renameNote = (note: Note, title: string) =>
  request<Note>(`/api/notes/${encodeURIComponent(note.id)}`, {
    method: "PATCH",
    headers: { "if-match": note.updated_at },
    body: JSON.stringify({ title }),
  });

export const deleteNote = (note: Note) =>
  request<void>(`/api/notes/${encodeURIComponent(note.id)}`, {
    method: "DELETE",
    headers: { "if-match": note.updated_at },
  });

export const restoreNote = (id: string) =>
  request<Note>(`/api/notes/${encodeURIComponent(id)}/restore`, { method: "POST" });

// The pinned notes, in the order they were pinned.
export const listPins = () => request<Note[]>("/api/pins");

// Both idempotent. Pinning past the server's limit answers 409 pinLimit, whose message says to unpin one first.
export const pinNote = (id: string) => request<void>(`/api/pins/${encodeURIComponent(id)}`, { method: "PUT" });

export const unpinNote = (id: string) => request<void>(`/api/pins/${encodeURIComponent(id)}`, { method: "DELETE" });

export const listTags = () => request<{ tag: string; count: number }[]>("/api/tags");

export function describeError(error: unknown): { title: string; message?: string } {
  if (!(error instanceof ScratchpadError)) return { title: "Something went wrong", message: String(error) };
  if (error.status === 401) return { title: "Invalid or missing token", message: "Check the token in the preferences" };
  if (error.status === 412) return { title: "The note changed since you opened it", message: "Reload and try again" };
  if (error.code === "unreachable") return { title: "Server unavailable", message: error.message };
  return { title: error.message };
}

export const updateNote = (note: Note, patch: NoteInput) =>
  request<Note>(`/api/notes/${encodeURIComponent(note.id)}`, {
    method: "PATCH",
    headers: { "if-match": note.updated_at },
    body: JSON.stringify(patch),
  });

// The notes whose [[from]] links a rename would rewrite; empty when another note still has `from`.
export const previewLinkRename = (id: string, from: string) =>
  request<Note[]>(`/api/notes/${encodeURIComponent(id)}/links/rename?from=${encodeURIComponent(from)}`);

// `note` as it is after the rename: its updated_at guards the rewrite.
export const renameLinks = (note: Note, from: string) =>
  request<Note[]>(`/api/notes/${encodeURIComponent(note.id)}/links/rename`, {
    method: "POST",
    headers: { "if-match": note.updated_at },
    body: JSON.stringify({ from }),
  });

export type View = { id: string; name: string; query: string; layout: string | null };

export const listViews = () => request<View[]>("/api/views");

export const viewUrl = (view: View) => `${baseUrl()}/notes?view=${encodeURIComponent(view.name)}`;

export type Share = { note_id: string; token: string; url: string; created_at: string };

// One link per note: sharing again answers the same one, so this is safe to retry.
export const shareNote = (id: string) =>
  request<{ share: Share }>(`/api/notes/${encodeURIComponent(id)}/share`, { method: "POST" }).then((r) => r.share);

// Succeeds when the note has no link.
export const unshareNote = (id: string) =>
  request<void>(`/api/notes/${encodeURIComponent(id)}/share`, { method: "DELETE" });

// The body as one line of plain text, its lines joined by " · ", for a widget or a subtitle: the API's list has no
// preview of its own.
// Drops fenced blocks, tables, rules and a first heading that repeats the title; keeps the words of links.
export function notePreview(body: string, maxLength = 140, title?: string): string {
  const words: string[] = [];
  let fenced = false;
  for (const raw of body.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || /^\s*\|/.test(raw) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(raw)) continue;
    const line = raw
      .replace(/<!--.*?-->/g, "")
      .replace(/^\s*#{1,6}\s+/, "")
      .replace(/^\s*>\s?/, "")
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
      .replace(/^\[[ xX]\]\s+/, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__|~~|`)(.+?)\1/g, "$2")
      .replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, "$1$2")
      .trim();
    if (!line || (words.length === 0 && title !== undefined && line === title.trim())) continue;
    words.push(line);
    if (words.join(" · ").length >= maxLength) break;
  }
  const text = words.join(" · ").replace(/\s+/g, " ");
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}

import { getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { describeError, listNotes, listPins, Note, notePreview, ScratchpadError } from "../api";

type Source = "recent" | "pinned" | "tag";

// Lowercase and without the #, as the scratchpad keeps tags.
const cleanTag = (tag: string | undefined) => (tag ?? "").trim().replace(/^#+/, "").toLowerCase();

async function loadNotes(source: Source, tag: string, count: number): Promise<Note[]> {
  if (source === "pinned") return (await listPins()).slice(0, count);
  if (source === "tag") return tag ? listNotes(`#${tag}`, count) : [];
  return listNotes("", count);
}

// "now", "5m", "3h", "2d", then the date: a widget row has little room.
function ago(iso: string): string {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function accessories(note: Note): Widget.Accessory[] {
  const { done, total } = note.progress ?? { done: 0, total: 0 };
  return [
    ...(total > 0 ? [{ icon: Icon.CheckList, text: `${done}/${total}`, tooltip: "Checklist" }] : []),
    { text: ago(note.updated_at), tooltip: `Updated ${new Date(note.updated_at).toLocaleString()}` },
  ];
}

// What the card says when it has no notes to show: an error only matters when there is no cached list to fall back on.
function emptyState(source: Source, tag: string, error: unknown): Widget.EmptyState.Props {
  if (error instanceof ScratchpadError && error.status === 401)
    return { title: "Invalid or missing token", subtitle: "Set the token in the extension's preferences" };
  if (error) {
    const { title, message } = describeError(error);
    return { title, subtitle: message };
  }
  if (source === "pinned") return { title: "No pinned notes", subtitle: "Pin a note in the scratchpad to see it here" };
  if (source === "tag" && !tag) return { title: "Choose a tag", subtitle: "Configure Widget to set the tag to show" };
  if (source === "tag") return { title: `No notes tagged #${tag}` };
  return { title: "No notes yet" };
}

export default function Notes() {
  const prefs = getPreferenceValues<Preferences.Widgets.Notes>();
  const source: Source = prefs.source ?? "recent";
  const tag = cleanTag(prefs.tag);
  const count = Number(prefs.count) || 4;

  // A widget can't show a toast during a refresh: errors go to the empty state instead.
  const { data, isLoading, error } = useCachedPromise(loadNotes, [source, tag, count], { onError: () => {} });
  const notes = data ?? [];

  // One note: a status card, whose title and text under it use the card's height, where a row would take one line.
  if (count === 1) {
    const note = notes[0];
    if (!note) return <Widget.Status isLoading={isLoading} {...emptyState(source, tag, error)} />;
    const { done, total } = note.progress ?? { done: 0, total: 0 };
    const meta = [ago(note.updated_at), ...(total > 0 ? [`${done}/${total} done`] : [])].join(" · ");
    const preview = notePreview(note.body, 280, note.title);
    return (
      <Widget.Status
        isLoading={isLoading}
        title={note.title || "Untitled"}
        subtitle={preview ? `${meta} · ${preview}` : meta}
      />
    );
  }

  return (
    <Widget.List layout="rows" isLoading={isLoading}>
      {notes.length === 0 && <Widget.EmptyState {...emptyState(source, tag, error)} />}
      {notes.map((note) => (
        <Widget.List.Item
          key={note.id}
          id={note.id}
          icon={source === "pinned" ? Icon.Pin : Icon.Document}
          title={note.title || "Untitled"}
          subtitle={notePreview(note.body, 140, note.title)}
          accessories={accessories(note)}
        />
      ))}
    </Widget.List>
  );
}

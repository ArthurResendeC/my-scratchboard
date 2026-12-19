import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  deleteNote,
  describeError,
  getNote,
  listNotes,
  listPins,
  Note,
  noteUrl,
  pinNote,
  renameNote,
  restoreNote,
  ScratchpadError,
  shareNote,
  unpinNote,
  unshareNote,
} from "./api";
import { CreateNoteForm } from "./create-note";
import { EditNoteForm, offerLinkUpdate } from "./edit-note";

// `initialSearch` from a saved view: the list opens on its search, still editable.
// `focusNoteId` from the widget's "Open in Raycast": that note comes first, so it's selected, until the search changes.
export function NotesList({
  initialSearch = "",
  navigationTitle,
  focusNoteId,
}: {
  initialSearch?: string;
  navigationTitle?: string;
  focusNoteId?: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const {
    data: listed,
    isLoading,
    error,
    revalidate,
    mutate,
  } = usePromise(listNotes, [search], {
    failureToastOptions: { title: "Could not list notes" },
  });
  const { data: focused, isLoading: isLoadingFocused } = usePromise(
    async (id: string | undefined) => (id ? getNote(id) : undefined),
    [focusNoteId],
    { failureToastOptions: { title: "Could not open the note" } },
  );
  // Deleting it drops it from the top too: it comes from its own fetch, which the delete doesn't touch.
  const [focusDismissed, setFocusDismissed] = useState(false);
  // The listed copy is the fresher one after an edit, since the list is what reloads.
  const top =
    focused && !focusDismissed && search === initialSearch
      ? (listed?.find((n) => n.id === focused.id) ?? focused)
      : undefined;
  const data = top ? [top, ...(listed ?? []).filter((n) => n.id !== top.id)] : listed;

  // The pins are another list: a failure to read them only hides the pin state, so no toast of its own.
  const { data: pins, mutate: mutatePins } = usePromise(listPins, [], { onError: () => {} });
  const pinned = new Set((pins ?? []).map((n) => n.id));

  async function togglePin(note: Note) {
    const pin = !pinned.has(note.id);
    const toast = await showToast({ style: Toast.Style.Animated, title: pin ? "Pinning…" : "Unpinning…" });
    try {
      await mutatePins(pin ? pinNote(note.id) : unpinNote(note.id), {
        optimisticUpdate: (current) =>
          pin ? [...(current ?? []), note] : (current ?? []).filter((n) => n.id !== note.id),
      });
      toast.style = Toast.Style.Success;
      toast.title = pin ? "Note pinned" : "Note unpinned";
    } catch (e) {
      Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
    }
  }

  async function remove(note: Note) {
    const confirmed = await confirmAlert({
      title: `Delete "${note.title || "Untitled"}"?`,
      message: "It stays in Recently deleted for 30 days.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Deleting…" });
    const wasFocused = note.id === focused?.id;
    if (wasFocused) setFocusDismissed(true);
    try {
      await mutate(deleteNote(note), {
        optimisticUpdate: (notes) => (notes ?? []).filter((n) => n.id !== note.id),
      });
      toast.style = Toast.Style.Success;
      toast.title = "Note deleted";
      toast.primaryAction = {
        title: "Undo",
        onAction: async () => {
          await restoreNote(note.id);
          await showToast({ style: Toast.Style.Success, title: "Note restored" });
          revalidate();
        },
      };
    } catch (e) {
      if (wasFocused) setFocusDismissed(false);
      Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
    }
  }

  async function share(note: Note) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating share link…" });
    try {
      const { url } = await shareNote(note.id);
      await Clipboard.copy(url);
      toast.style = Toast.Style.Success;
      toast.title = "Share link copied";
      toast.message = url;
      toast.primaryAction = {
        title: "Stop Sharing",
        onAction: async () => {
          try {
            await unshareNote(note.id);
            await showToast({ style: Toast.Style.Success, title: "Stopped sharing" });
          } catch (e) {
            await showToast({ style: Toast.Style.Failure, ...describeError(e) });
          }
        },
      };
    } catch (e) {
      Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
    }
  }

  const unauthorized = error instanceof ScratchpadError && error.status === 401;

  return (
    <List
      navigationTitle={navigationTitle}
      isLoading={isLoading || isLoadingFocused}
      isShowingDetail={(data?.length ?? 0) > 0}
      filtering={false}
      throttle
      searchText={search}
      searchBarPlaceholder="Search (supports #tag, author:agent, in:page)…"
      onSearchTextChange={setSearch}
    >
      {error && !data?.length ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={describeError(error).title}
          description={describeError(error).message}
          actions={
            <ActionPanel>
              {unauthorized ? null : <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />}
              <Action title="Open Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          title={search ? "No results" : "No notes yet"}
          actions={
            <ActionPanel>
              <Action.Push title="New Note" icon={Icon.Plus} target={<CreateNoteForm onCreated={revalidate} />} />
            </ActionPanel>
          }
        />
      )}
      {data?.map((note) => (
        <List.Item
          key={note.id}
          title={note.title || "Untitled"}
          icon={note.subpages > 0 ? Icon.Folder : Icon.Document}
          accessories={pinned.has(note.id) ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : undefined}
          detail={
            <List.Item.Detail
              markdown={note.body || "_(empty)_"}
              metadata={
                <List.Item.Detail.Metadata>
                  {note.tags.length > 0 && (
                    <List.Item.Detail.Metadata.TagList title="Tags">
                      {note.tags.map((tag: string) => (
                        <List.Item.Detail.Metadata.TagList.Item key={tag} text={tag} />
                      ))}
                    </List.Item.Detail.Metadata.TagList>
                  )}
                  <List.Item.Detail.Metadata.Label title="Author" text={note.author} />
                  <List.Item.Detail.Metadata.Label title="Updated" text={new Date(note.updated_at).toLocaleString()} />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action.OpenInBrowser title="Open in Browser" url={noteUrl(note.id)} />
                <Action.Push
                  title="Edit"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<EditNoteForm note={note} onSaved={revalidate} />}
                />
                <Action.CopyToClipboard title="Copy Body" content={note.body} />
                <Action.CopyToClipboard
                  title="Copy Link"
                  content={noteUrl(note.id)}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action
                  title="Copy Share Link"
                  icon={Icon.Globe}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "l" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "l" },
                  }}
                  onAction={() => share(note)}
                />
                <ActionPanel.Submenu
                  title="Copy ID or Title"
                  icon={Icon.Clipboard}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "i" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "i" },
                  }}
                >
                  <Action.CopyToClipboard title="Copy ID" content={note.id} />
                  <Action.CopyToClipboard title="Copy Title" content={note.title || "Untitled"} />
                </ActionPanel.Submenu>
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title={pinned.has(note.id) ? "Unpin" : "Pin"}
                  icon={pinned.has(note.id) ? Icon.PinDisabled : Icon.Pin}
                  shortcut={Keyboard.Shortcut.Common.Pin}
                  onAction={() => togglePin(note)}
                />
                <Action.Push
                  title="Rename"
                  icon={Icon.Text}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "e" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "e" },
                  }}
                  target={<RenameForm note={note} onRenamed={revalidate} />}
                />
                <Action.Push
                  title="New Note"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={<CreateNoteForm onCreated={revalidate} />}
                />
                <Action
                  title="Delete"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(note)}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title="Reload"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function RenameForm({ note, onRenamed }: { note: Note; onRenamed: () => void }) {
  const { pop } = useNavigation();

  async function submit({ title }: { title: string }) {
    if (title.trim() === note.title) return pop();
    const toast = await showToast({ style: Toast.Style.Animated, title: "Renaming…" });
    try {
      const renamed = await renameNote(note, title.trim());
      toast.style = Toast.Style.Success;
      toast.title = "Note renamed";
      await offerLinkUpdate(renamed, note.title);
      onRenamed();
      pop();
    } catch (e) {
      Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
    }
  }

  return (
    <Form
      navigationTitle="Rename Note"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Title" defaultValue={note.title} autoFocus />
    </Form>
  );
}

// The widget launches this with `{ noteId }` to open one note here instead of in the browser.
export default function Command({ launchContext }: LaunchProps<{ launchContext: { noteId?: string } }>) {
  return <NotesList focusNoteId={launchContext?.noteId} />;
}

import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { deleteNote, describeError, listNotes, Note, noteUrl, renameNote, restoreNote, ScratchpadError } from "./api";
import { CreateNoteForm } from "./criar-nota";
import { EditNoteForm, offerLinkUpdate } from "./editar-nota";

// `initialSearch` from a saved view: the list opens on its search, still editable.
export function NotesList({
  initialSearch = "",
  navigationTitle,
}: {
  initialSearch?: string;
  navigationTitle?: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const { data, isLoading, error, revalidate, mutate } = usePromise(listNotes, [search], {
    failureToastOptions: { title: "Não consegui listar as notas" },
  });

  async function remove(note: Note) {
    const confirmed = await confirmAlert({
      title: `Apagar "${note.title || "Sem título"}"?`,
      message: "Ela fica em Recently deleted por 30 dias.",
      primaryAction: { title: "Apagar", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Apagando…" });
    try {
      await mutate(deleteNote(note), {
        optimisticUpdate: (notes) => (notes ?? []).filter((n) => n.id !== note.id),
      });
      toast.style = Toast.Style.Success;
      toast.title = "Nota apagada";
      toast.primaryAction = {
        title: "Desfazer",
        onAction: async () => {
          await restoreNote(note.id);
          await showToast({ style: Toast.Style.Success, title: "Nota restaurada" });
          revalidate();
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
      isLoading={isLoading}
      isShowingDetail={(data?.length ?? 0) > 0}
      filtering={false}
      throttle
      searchText={search}
      searchBarPlaceholder="Buscar (aceita #tag, author:agent, in:página)…"
      onSearchTextChange={setSearch}
    >
      {error && !data?.length ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={describeError(error).title}
          description={describeError(error).message}
          actions={
            <ActionPanel>
              {unauthorized ? null : <Action title="Tentar De Novo" icon={Icon.ArrowClockwise} onAction={revalidate} />}
              <Action title="Abrir Preferências" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          title={search ? "Nada encontrado" : "Nenhuma nota ainda"}
          actions={
            <ActionPanel>
              <Action.Push title="Nova Nota" icon={Icon.Plus} target={<CreateNoteForm onCreated={revalidate} />} />
            </ActionPanel>
          }
        />
      )}
      {data?.map((note) => (
        <List.Item
          key={note.id}
          title={note.title || "Sem título"}
          icon={note.subpages > 0 ? Icon.Folder : Icon.Document}
          detail={
            <List.Item.Detail
              markdown={note.body || "_(vazia)_"}
              metadata={
                <List.Item.Detail.Metadata>
                  {note.tags.length > 0 && (
                    <List.Item.Detail.Metadata.TagList title="Tags">
                      {note.tags.map((tag: string) => (
                        <List.Item.Detail.Metadata.TagList.Item key={tag} text={tag} />
                      ))}
                    </List.Item.Detail.Metadata.TagList>
                  )}
                  <List.Item.Detail.Metadata.Label title="Autor" text={note.author} />
                  <List.Item.Detail.Metadata.Label
                    title="Atualizada"
                    text={new Date(note.updated_at).toLocaleString()}
                  />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action.OpenInBrowser title="Abrir No Navegador" url={noteUrl(note.id)} />
                <Action.Push
                  title="Editar"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<EditNoteForm note={note} onSaved={revalidate} />}
                />
                <Action.CopyToClipboard title="Copiar Corpo" content={note.body} />
                <Action.CopyToClipboard
                  title="Copiar Link"
                  content={noteUrl(note.id)}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action.Push
                  title="Renomear"
                  icon={Icon.Text}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "e" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "e" },
                  }}
                  target={<RenameForm note={note} onRenamed={revalidate} />}
                />
                <Action.Push
                  title="Nova Nota"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={<CreateNoteForm onCreated={revalidate} />}
                />
                <Action
                  title="Apagar"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(note)}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title="Recarregar"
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
    const toast = await showToast({ style: Toast.Style.Animated, title: "Renomeando…" });
    try {
      const renamed = await renameNote(note, title.trim());
      toast.style = Toast.Style.Success;
      toast.title = "Nota renomeada";
      await offerLinkUpdate(renamed, note.title);
      onRenamed();
      pop();
    } catch (e) {
      Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
    }
  }

  return (
    <Form
      navigationTitle="Renomear nota"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Renomear" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Título" defaultValue={note.title} autoFocus />
    </Form>
  );
}

export default function Command() {
  return <NotesList />;
}

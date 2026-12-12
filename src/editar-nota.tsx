import { Action, ActionPanel, Alert, confirmAlert, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { describeError, listTags, Note, previewLinkRename, renameLinks, updateNote } from "./api";

// What the PWA asks after a rename: the [[old title]] links elsewhere follow only if the person says so.
export async function offerLinkUpdate(renamed: Note, from: string) {
  if (!from.trim() || from === renamed.title) return;
  const affected = await previewLinkRename(renamed.id, from).catch(() => []);
  if (affected.length === 0) return;
  const titles = affected
    .slice(0, 5)
    .map((n) => `• ${n.title || "Sem título"}`)
    .join("\n");
  const more = affected.length > 5 ? `\n…e mais ${affected.length - 5}` : "";
  const confirmed = await confirmAlert({
    title: `Atualizar ${affected.length} ${affected.length === 1 ? "link" : "links"}?`,
    message: `Estas notas apontam para [[${from}]]:\n${titles}${more}`,
    primaryAction: { title: "Atualizar Links" },
    dismissAction: { title: "Deixar Como Está", style: Alert.ActionStyle.Cancel },
  });
  if (!confirmed) return;
  try {
    const changed = await renameLinks(renamed, from);
    await showToast({ style: Toast.Style.Success, title: `${changed.length} links atualizados` });
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, ...describeError(error) });
  }
}

type Values = { title: string; body: string; tags: string[] };

export function EditNoteForm({ note, onSaved }: { note: Note; onSaved: () => void }) {
  const { pop } = useNavigation();
  const { data: tags = [] } = usePromise(listTags, []);
  // Keep the note's own tags pickable even before the list arrives.
  const choices = [...new Set([...note.tags, ...tags.map((t) => t.tag)])];

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { title: note.title, body: note.body, tags: note.tags },
    async onSubmit(values) {
      if (!values.title.trim() && !values.body.trim()) {
        await showToast({ style: Toast.Style.Failure, title: "Escreva um título ou um corpo" });
        return false;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Salvando…" });
      try {
        const saved = await updateNote(note, { title: values.title.trim(), body: values.body, tags: values.tags });
        toast.style = Toast.Style.Success;
        toast.title = "Nota salva";
        await offerLinkUpdate(saved, note.title);
        onSaved();
        pop();
      } catch (error) {
        Object.assign(toast, { style: Toast.Style.Failure, ...describeError(error) });
        return false;
      }
    },
  });

  return (
    <Form
      navigationTitle="Editar nota"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Salvar" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Título" {...itemProps.title} />
      <Form.TextArea title="Corpo" enableMarkdown {...itemProps.body} />
      <Form.TagPicker title="Tags" {...itemProps.tags}>
        {choices.map((tag) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}

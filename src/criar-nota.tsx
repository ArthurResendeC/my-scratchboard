import { Action, ActionPanel, Form, open, popToRoot, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { createNote, describeError, listTags, Note, noteUrl } from "./api";

type Values = { title: string; body: string; tags: string[] };

// `onCreated` when pushed from the list: it goes back there instead of closing Raycast.
export function CreateNoteForm({ onCreated }: { onCreated?: (note: Note) => void }) {
  const { pop } = useNavigation();
  const { data: tags = [] } = usePromise(listTags, [], { failureToastOptions: { title: "Não carreguei as tags" } });

  const { handleSubmit, itemProps } = useForm<Values>({
    async onSubmit(values) {
      // The server refuses a note with neither (emptyNote); say so before asking it.
      if (!values.title.trim() && !values.body.trim()) {
        await showToast({ style: Toast.Style.Failure, title: "Escreva um título ou um corpo" });
        return false;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Criando nota…" });
      try {
        const note = await createNote({ title: values.title.trim(), body: values.body, tags: values.tags });
        toast.style = Toast.Style.Success;
        toast.title = "Nota criada";
        toast.primaryAction = { title: "Abrir no navegador", onAction: () => open(noteUrl(note.id)) };
        if (onCreated) {
          onCreated(note);
          pop();
        } else {
          await popToRoot();
        }
      } catch (error) {
        Object.assign(toast, { style: Toast.Style.Failure, ...describeError(error) });
      }
    },
    initialValues: { title: "", body: "", tags: [] },
  });

  return (
    <Form
      navigationTitle="Nova nota"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Criar Nota" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Título" placeholder="Título da nota" {...itemProps.title} />
      <Form.TextArea title="Corpo" placeholder="Markdown" enableMarkdown {...itemProps.body} />
      <Form.TagPicker title="Tags" {...itemProps.tags}>
        {tags.map(({ tag }) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}

export default function Command() {
  return <CreateNoteForm />;
}

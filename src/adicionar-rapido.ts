import { LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { createNote, describeError } from "./api";

// Raycast arguments are a single line: the whole text becomes the title, as a quick capture.
export default async function Command(props: LaunchProps<{ arguments: Arguments.AdicionarRapido }>) {
  const texto = props.arguments.texto.trim();
  try {
    const note = await createNote({ title: texto });
    await showHUD(`Nota criada: ${note.title}`);
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, ...describeError(error) });
  }
}

import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { describeError, listViews, viewUrl } from "./api";
import { NotesList } from "./buscar-notas";

export default function Command() {
  const { data, isLoading, error } = usePromise(listViews, [], {
    failureToastOptions: { title: "Não consegui listar as buscas salvas" },
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filtrar buscas salvas…">
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.MagnifyingGlass}
        title={error ? describeError(error).title : "Nenhuma busca salva"}
        description={error ? describeError(error).message : "Salve uma busca no app para ela aparecer aqui"}
      />
      {data?.map((view) => (
        <List.Item
          key={view.id}
          title={view.name}
          subtitle={view.query}
          icon={view.layout === "board" ? Icon.AppWindowGrid3x3 : Icon.List}
          actions={
            <ActionPanel>
              <Action.Push
                title="Ver Notas"
                icon={Icon.List}
                target={<NotesList initialSearch={view.query} navigationTitle={view.name} />}
              />
              <Action.OpenInBrowser title="Abrir No Navegador" url={viewUrl(view)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

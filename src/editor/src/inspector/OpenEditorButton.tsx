// The inspector header's "Open editor": every kind with an element editor has it, in the same place. An entity's opens
// on its Attributes tab.
import type { ElementSummary } from "@/api/types";
import { Button } from "@/components/ui/button";
import { useEditorNavigation } from "@/app/navigation";
import { useServices } from "@/app/context";
import { activeTab, setView } from "@/editors/tabs";
import { useEditor } from "@/state/store";

export function OpenEditorButton({ summary }: { summary: ElementSummary }) {
  const { store } = useServices();
  const { openEditor } = useEditorNavigation();
  // The editor of this element is already open as a tab of its own (pinned): the button has nothing to do. A preview tab that
  // follows the selection is not.
  const showing = useEditor(store, (s) => {
    const tab = activeTab(s.editors);
    return tab?.id === summary.id && tab.pinned && !tab.follow;
  });
  if (showing) return null;
  return (
    <Button
      size="sm"
      variant="link"
      className="h-6 shrink-0 px-0"
      data-testid="inspector-open-editor"
      onClick={() => {
        if (summary.kind === "entity") store.getState().updateEditors((e) => setView(e, "entity", "attributes"));
        openEditor(summary, true);
      }}
    >
      Open editor
    </Button>
  );
}

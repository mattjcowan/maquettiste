// The attribute grid's many-row actions in the component: select a range, paste three rows from a spreadsheet, reorder with
// Alt+Down, duplicate, delete several; each action is one committed change (one save, one undo step).
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AttributeDoc, EntityDoc, ModelJson } from "@/api/types";
import { AttributeGrid } from "@/inspector/AttributeGrid";

const START: AttributeDoc[] = [
  { id: "a1", name: "id", type: "uuid" },
  { id: "a2", name: "number", type: "string" },
  { id: "a3", name: "total", type: "decimal" },
  { id: "a4", name: "notes", type: "string" },
];

let commits = 0;
let last: EntityDoc | null = null;

function Harness() {
  const [entity, setEntity] = useState({ name: "Invoice", attributes: START } as unknown as EntityDoc);
  last = entity;
  return (
    <AttributeGrid
      label="Attributes of Invoice"
      attributes={entity.attributes ?? []}
      keyIds={entity.key?.attributes ?? []}
      typeOptions={[]}
      onChange={(update, commit) => {
        if (commit) commits++;
        setEntity((prev) => {
          const next = structuredClone(prev);
          update(next as unknown as ModelJson);
          return next;
        });
      }}
    />
  );
}

const names = () => (last?.attributes ?? []).map((a) => a.name);
const cell = (row: number, col: number) => screen.getByTestId("attribute-grid").querySelector<HTMLElement>(`[data-cell="${row}:${col}"]`)!;
const selectedRows = () => [...screen.getByTestId("attribute-grid").querySelectorAll("tr[data-selected]")].length;

async function start() {
  commits = 0;
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(cell(0, 1));
  return user;
}

describe("AttributeGrid, many rows", () => {
  it("selects a range with Shift+click and Shift+arrows, adds with Ctrl+click, clears with Escape", async () => {
    const user = await start();
    await user.keyboard("{Shift>}{ArrowDown}{ArrowDown}{/Shift}");
    expect(selectedRows()).toBe(3);
    await user.keyboard("{Escape}");
    expect(selectedRows()).toBe(0);
    await user.click(cell(0, 1));
    await user.keyboard("{Shift>}");
    await user.click(cell(2, 1));
    await user.keyboard("{/Shift}");
    expect(selectedRows()).toBe(3);
    await user.keyboard("{Control>}");
    await user.click(cell(3, 1));
    await user.keyboard("{/Control}");
    expect(selectedRows()).toBe(4);
    expect(commits).toBe(0);
  });

  it("pastes three rows from a spreadsheet as one change, over existing rows and as new ones", async () => {
    const user = await start();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    await user.paste("Name\tType\tReq\nalpha\tint32\tyes\nbeta\tdecimal\tmaybe\ngamma\tbool\tno\n");
    expect(commits).toBe(1);
    expect(names()).toEqual(["id", "number", "alpha", "beta", "gamma"]);
    expect(last?.attributes?.[2]).toMatchObject({ type: "int32", required: true });
    // "maybe" is not yes or no: that cell was left out, the row's other cells were written.
    expect(last?.attributes?.[3]).toMatchObject({ name: "beta", type: "decimal" });
    expect(last?.attributes?.[3].required).toBeUndefined();
    expect(last?.attributes?.[4]).toMatchObject({ type: "bool" });
  });

  it("moves the selected rows with Alt+Down as one change", async () => {
    const user = await start();
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(commits).toBe(1);
    expect(names()).toEqual(["total", "id", "number", "notes"]);
  });

  it("duplicates the selected rows below them with unique names, as one change", async () => {
    const user = await start();
    await user.keyboard("{ArrowDown}{Shift>}{ArrowDown}{/Shift}");
    await user.keyboard("{Control>}d{/Control}");
    expect(commits).toBe(1);
    expect(names()).toEqual(["id", "number", "total", "number2", "total2", "notes"]);
    expect(new Set((last?.attributes ?? []).map((a) => a.id)).size).toBe(6);
  });

  it("deletes the selected rows with Ctrl+Delete as one change", async () => {
    const user = await start();
    await user.keyboard("{Shift>}{ArrowDown}{ArrowDown}{/Shift}");
    await user.keyboard("{Control>}{Delete}{/Control}");
    expect(commits).toBe(1);
    expect(names()).toEqual(["notes"]);
  });

  it("flips a yes/no column on every selected row with Space, as one change", async () => {
    const user = await start();
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    // The Req column (key, name, type, length, precision, scale, req).
    await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}");
    commits = 0;
    await user.keyboard(" ");
    expect(commits).toBe(1);
    expect((last?.attributes ?? []).map((a) => a.required === true)).toEqual([true, true, false, false]);
  });
});

describe("AttributeGrid, review fixes", () => {
  it("Ctrl+click on a type cell selects the row instead of going to the type", async () => {
    commits = 0;
    const user = userEvent.setup();
    let went = 0;
    render(
      <AttributeGrid
        label="Attributes of Invoice"
        attributes={START}
        typeOptions={[]}
        definition={{
          onKey: () => false,
          onClick: () => {
            went++;
            return true;
          },
        }}
        onChange={() => undefined}
      />,
    );
    await user.click(cell(0, 1));
    await user.keyboard("{Control>}");
    await user.click(cell(2, 2));
    await user.keyboard("{/Control}");
    expect(went).toBe(0);
    expect(selectedRows()).toBe(2);
  });

  it("leaves the selection alone when a paste edits nothing", async () => {
    const user = userEvent.setup();
    render(<AttributeGrid label="Attributes of Invoice" attributes={START} typeOptions={[]} onChange={() => undefined} />);
    await user.click(cell(0, 1));
    await user.paste("a\nb\nc");
    expect(selectedRows()).toBe(0);
  });

  it("copies on Ctrl+C but not on Ctrl+Shift+C", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<Harness />);
    await user.click(cell(0, 1));
    await user.keyboard("{Control>}{Shift>}c{/Shift}{/Control}");
    expect(writeText).not.toHaveBeenCalled();
    await user.keyboard("{Control>}c{/Control}");
    expect(writeText).toHaveBeenCalledTimes(1);
    expect((writeText.mock.calls[0] as unknown as string[])[0].split("\n")[0]).toContain("Name");
  });

  it("copies an empty cell for a description kept in a file", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(
      <AttributeGrid
        label="Attributes of Invoice"
        attributes={[{ id: "a1", name: "notes", type: "string", description: { file: "n.md" } } as AttributeDoc]}
        typeOptions={[]}
        onChange={() => undefined}
      />,
    );
    await user.click(cell(0, 1));
    await user.keyboard("{Control>}c{/Control}");
    expect((writeText.mock.calls[0] as unknown as string[])[0]).not.toContain("(in n.md)");
  });
});
